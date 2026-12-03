import pytest
import respx

from music_api.views.deezer_async import (
    DEEZER_API_BASE,
    DEEZER_PROFILE_CHUNK,
    _get_deezer_artist_profiles_batch_async,
    _is_deezer_quota_exception,
)

pytestmark = pytest.mark.django_db(transaction=True)


def _search_artist_payload(names):
    """Первые N кандидатов для /search/artist."""
    return {
        "data": [
            {
                "id": 1000 + idx,
                "name": name,
                "nb_fan": 5000 - idx,
                "picture_xl": f"https://img.example/{idx}.jpg",
            }
            for idx, name in enumerate(names)
        ]
    }


@pytest.mark.asyncio
async def test_profiles_exact_match_case_insensitive():
    with respx.mock(assert_all_called=True) as mock:
        mock.get(f"{DEEZER_API_BASE}/search/artist").respond(
            200, json=_search_artist_payload(["Post Malone", "POST MALONE"])
        )

        results, quota_hit = await _get_deezer_artist_profiles_batch_async(
            ["post malone"]
        )

    assert quota_hit is False
    assert results["post malone"]["fans"] == 5000
    assert results["post malone"]["deezer_id"] == 1000
    assert results["post malone"]["picture_xl"] == "https://img.example/0.jpg"


@pytest.mark.asyncio
async def test_profiles_keeps_first_exact_match_on_duplicates():
    """Дубликаты имени — берём первого с точным совпадением."""
    payload = {
        "data": [
            {"id": 1001, "name": "Post Malone", "nb_fan": 999},
            {"id": 1002, "name": "Post Malone", "nb_fan": 1},
        ]
    }
    with respx.mock(assert_all_called=True) as mock:
        mock.get(f"{DEEZER_API_BASE}/search/artist").respond(200, json=payload)

        results, _ = await _get_deezer_artist_profiles_batch_async(["Post Malone"])

    assert results["Post Malone"]["deezer_id"] == 1001
    assert results["Post Malone"]["fans"] == 999


@pytest.mark.asyncio
async def test_profiles_no_match_returns_fans_zero():
    payload = {
        "data": [{"id": 1, "name": "Someone Else", "nb_fan": 999, "picture_xl": ""}]
    }
    with respx.mock(assert_all_called=True) as mock:
        mock.get(f"{DEEZER_API_BASE}/search/artist").respond(200, json=payload)

        results, quota_hit = await _get_deezer_artist_profiles_batch_async(
            ["Not Found Artist"]
        )

    assert quota_hit is False
    assert results["Not Found Artist"] == {
        "fans": 0,
        "picture_xl": "",
        "deezer_id": "",
    }


@pytest.mark.asyncio
async def test_profiles_api_error_returns_fans_zero():
    with respx.mock(assert_all_called=True) as mock:
        mock.get(f"{DEEZER_API_BASE}/search/artist").respond(500)

        results, quota_hit = await _get_deezer_artist_profiles_batch_async(["Drake"])

    assert quota_hit is False
    assert results["Drake"]["fans"] == 0
    assert results["Drake"]["deezer_id"] == ""


@pytest.mark.asyncio
async def test_profiles_stops_on_quota():
    """QuotaException → цикл останавливается, fans=0 для остальных, без падения."""
    urls_called = []

    def route_handler(request):
        urls_called.append(request.url.params.get("q"))
        if request.url.params.get("q") == "Artist A":
            return respx.MockResponse(200, json=_search_artist_payload(["Artist A"]))
        return respx.MockResponse(
            200,
            json={
                "error": {
                    "type": "QuotaException",
                    "code": 4,
                    "message": "Quota limit exceeded",
                }
            },
        )

    with respx.mock() as mock:
        mock.get(f"{DEEZER_API_BASE}/search/artist").mock(side_effect=route_handler)

        names = [f"Artist {chr(ord('A') + i)}" for i in range(15)]
        results, quota_hit = await _get_deezer_artist_profiles_batch_async(names)

    assert quota_hit is True
    # Первый артист получен с реальными данными (точное совпадение имени).
    assert results["Artist A"]["fans"] == 5000
    # Остальные — fans=0, не падаем.
    assert all(
        results[name]["fans"] == 0 and results[name]["deezer_id"] == ""
        for name in names[1:]
    )
    # Обработана только первая пачка: после квоты новые запросы не запускаются.
    assert len(urls_called) <= DEEZER_PROFILE_CHUNK


def test_is_deezer_quota_exception():
    assert _is_deezer_quota_exception(
        {"error": {"type": "QuotaException", "code": 4, "message": "Quota"}}
    )
    assert _is_deezer_quota_exception({"error": {"code": 4}})
    assert not _is_deezer_quota_exception(
        {"error": {"type": "DataException", "code": 800}}
    )
    assert not _is_deezer_quota_exception({"data": []})
    assert not _is_deezer_quota_exception(None)
