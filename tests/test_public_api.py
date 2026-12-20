import pytest

import music_api.views.artists_async as artists_async
from music_api.views.artists_async import CHART_LIMIT
from music_api.views.tracks_async import TRACKS_LIMIT, YearChartAPIView

pytestmark = [pytest.mark.asyncio, pytest.mark.django_db(transaction=True)]


async def test_track_search_requires_query(async_api_client):
    response = await async_api_client.get("/music_api/search/")

    assert response.status_code == 400
    assert response.json()["error"] == "Query required"


async def test_year_chart_rejects_bad_limit(async_api_client):
    response = await async_api_client.get(
        f"/music_api/year-chart/?limit={TRACKS_LIMIT + 1}"
    )

    assert response.status_code == 400
    assert "Limit must be" in response.json()["error"]


async def test_year_chart_uses_cache_on_second_request(async_api_client, monkeypatch):
    calls = {"count": 0}
    payload = [
        {
            "name": "Numb",
            "artist": "Linkin Park",
            "popularity": 934309,
            "url": "https://example.org/track",
            "image_url": "https://example.org/cover.jpg",
            "mbid": "",
        }
    ]

    async def fake_get_chart(self, genre, limit):
        calls["count"] += 1
        return payload

    monkeypatch.setattr(YearChartAPIView, "_get_chart_data_async", fake_get_chart)

    first = await async_api_client.get("/music_api/year-chart/?limit=5")
    second = await async_api_client.get("/music_api/year-chart/?limit=5")

    assert first.status_code == 200
    assert first.json()["meta"]["cached"] is False
    assert first.json()["meta"]["source"] == "deezer"
    assert second.status_code == 200
    assert second.json()["meta"]["cached"] is True
    assert calls["count"] == 1


async def test_trending_rejects_bad_limit(async_api_client):
    response = await async_api_client.get(
        f"/music_api/trending/?limit={CHART_LIMIT + 1}"
    )

    assert response.status_code == 400
    assert "Limit must be" in response.json()["error"]


async def test_trending_returns_accepted_meta_and_artist_format(
    async_api_client, monkeypatch
):
    async def fake_songs(country, count, genre_id):
        assert genre_id == 7  # electronic
        return [
            {
                "name": "One More Time",
                "artist": "Daft Punk",
                "artist_id": "27",
                "genres": {7},
            },
            {
                "name": "Harder Better Faster",
                "artist": "Daft Punk",
                "artist_id": "27",
                "genres": {7},
            },
        ]

    async def fake_lookup(artist_ids, country="us"):
        return {"27": "Daft Punk"}

    async def fake_profiles(names):
        return (
            {"Daft Punk": {"fans": 5249671, "picture_xl": "", "deezer_id": "27"}},
            False,
        )

    async def fake_albums(artists, limit=75):
        return {
            "Daft Punk": [
                {
                    "title": "Discovery",
                    "cover": "https://img.example/discovery.jpg",
                    "fans": 100,
                    "deezer_album_id": "1",
                }
            ]
        }

    async def fake_theaudiodb(artists):
        return {}

    monkeypatch.setattr(artists_async, "_get_apple_music_songs_async", fake_songs)
    monkeypatch.setattr(
        artists_async, "_get_apple_artist_names_batch_async", fake_lookup
    )
    monkeypatch.setattr(
        artists_async, "_get_deezer_artist_profiles_batch_async", fake_profiles
    )
    monkeypatch.setattr(artists_async, "_get_deezer_albums_batch_async", fake_albums)
    monkeypatch.setattr(
        artists_async, "_get_theaudiodb_artists_batch_async", fake_theaudiodb
    )

    response = await async_api_client.get("/music_api/trending/?genre=electronic")

    assert response.status_code == 200
    data = response.json()
    assert data["meta"]["source"] == "apple"
    assert data["meta"]["apple_genre_id"] == 7
    assert "deezer_genre_id" not in data["meta"]
    assert data["artists"][0]["fans"] == 5249671
    assert data["artists"][0]["name"] == "Daft Punk"
    assert data["artists"][0]["photo_url"] == ""
    assert data["artists"][0]["releases"][0]["title"] == "Discovery"


async def test_trending_returns_empty_reason_for_empty_genre(
    async_api_client, monkeypatch
):
    async def fake_songs(country, count, genre_id):
        assert genre_id == 20  # alternative
        return []

    async def fake_lookup(artist_ids, country="us"):
        return {}

    async def fake_chart(genre_id, limit):
        return []

    monkeypatch.setattr(artists_async, "_get_apple_music_songs_async", fake_songs)
    monkeypatch.setattr(
        artists_async, "_get_apple_artist_names_batch_async", fake_lookup
    )
    monkeypatch.setattr(artists_async, "_get_deezer_artists_chart_async", fake_chart)

    response = await async_api_client.get("/music_api/trending/?genre=alternative")

    assert response.status_code == 200
    data = response.json()
    assert data["artists"] == []
    assert data["meta"]["empty_reason"] == "no_artists_for_genre"
    assert data["meta"]["apple_genre_id"] == 20


async def test_trending_returns_fewer_artists_than_limit(async_api_client, monkeypatch):
    async def fake_songs(country, count, genre_id):
        return [
            {"name": "A Song", "artist": "Artist A", "artist_id": "1", "genres": {14}},
        ]

    async def fake_lookup(artist_ids, country="us"):
        return {"1": "Artist A"}

    async def fake_profiles(names):
        return ({"Artist A": {"fans": 10, "picture_xl": "", "deezer_id": "1"}}, False)

    async def fake_albums(artists, limit=75):
        return {"Artist A": []}

    async def fake_theaudiodb(artists):
        return {}

    monkeypatch.setattr(artists_async, "_get_apple_music_songs_async", fake_songs)
    monkeypatch.setattr(
        artists_async, "_get_apple_artist_names_batch_async", fake_lookup
    )
    monkeypatch.setattr(
        artists_async, "_get_deezer_artist_profiles_batch_async", fake_profiles
    )
    monkeypatch.setattr(artists_async, "_get_deezer_albums_batch_async", fake_albums)
    monkeypatch.setattr(
        artists_async, "_get_theaudiodb_artists_batch_async", fake_theaudiodb
    )

    response = await async_api_client.get("/music_api/trending/?limit=5")

    assert response.status_code == 200
    data = response.json()
    assert len(data["artists"]) == 1
    assert data["meta"]["count"] == 1
    assert data["meta"]["limit"] == 5
    assert data["artists"][0]["name"] == "Artist A"
