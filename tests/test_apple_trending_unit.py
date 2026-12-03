import pytest
import respx

from music_api.views.apple_trending_async import (
    _aggregate_apple_artists,
    _apple_genre_id_for_tag,
    _get_apple_artist_names_batch_async,
    _get_apple_music_songs_async,
    _main_artist,
)

pytestmark = pytest.mark.django_db(transaction=True)


# --- _main_artist: не режем по "," и "&" ---


def test_main_artist_keeps_comma_and_ampersand_names():
    assert _main_artist("Tyler, The Creator") == "Tyler, The Creator"
    assert _main_artist("Earth, Wind & Fire") == "Earth, Wind & Fire"
    assert _main_artist("Simon & Garfunkel") == "Simon & Garfunkel"


def test_main_artist_handles_plain_and_empty():
    assert _main_artist("Post Malone") == "Post Malone"
    assert _main_artist("   ") == ""
    assert _main_artist(None) == ""


# --- _aggregate_apple_artists: группировка по artistId ---


def _track(name, artist, artist_id):
    return {"name": name, "artist": artist, "artist_id": artist_id, "genres": {14}}


def test_aggregate_groups_by_artist_id_not_string():
    tracks = [
        _track("T1", "KAROL G, Judeline & rusowsky", "1001"),
        _track("T2", "KAROL G, Judeline & rusowsky", "1001"),
        _track("T3", "Tyler, The Creator", "1002"),
    ]
    artists = _aggregate_apple_artists(tracks, count=10)

    assert [a["artist_id"] for a in artists] == ["1001", "1002"]
    assert artists[0]["track_count"] == 2
    # Имя группы — строка трека (запасной вариант), не разрезана.
    assert artists[0]["name"] == "KAROL G, Judeline & rusowsky"
    assert artists[1]["name"] == "Tyler, The Creator"


def test_aggregate_ranks_by_best_position_then_track_count():
    tracks = [
        _track("A1", "Artist A", "a"),
        _track("B1", "Artist B", "b"),
        _track("B2", "Artist B", "b"),
        _track("A2", "Artist A", "a"),
        _track("B3", "Artist B", "b"),
    ]
    # Позиции: A → 0, B → 1. У A лучшая позиция (0) → A выше.
    artists = _aggregate_apple_artists(tracks, count=10)
    assert [a["artist_id"] for a in artists] == ["a", "b"]
    assert artists[0]["best_position"] == 0
    assert artists[1]["best_position"] == 1
    assert artists[1]["track_count"] == 3


def test_aggregate_limits_and_skips_missing_artist_id():
    tracks = [
        _track("T1", "Artist A", "a"),
        {"name": "T2", "artist": "No ID", "artist_id": "", "genres": {14}},
        _track("T3", "Artist B", "b"),
    ]
    artists = _aggregate_apple_artists(tracks, count=1)
    assert [a["artist_id"] for a in artists] == ["a"]


# --- _apple_genre_id_for_tag ---


def test_apple_genre_mapping():
    assert _apple_genre_id_for_tag("rock") == 21
    assert _apple_genre_id_for_tag("electronic") == 7
    assert _apple_genre_id_for_tag("house") == 17
    assert _apple_genre_id_for_tag("k-pop") == 14
    assert _apple_genre_id_for_tag("hip-hop") == 18
    assert _apple_genre_id_for_tag("metal") == 21
    assert _apple_genre_id_for_tag("") is None
    assert _apple_genre_id_for_tag("unknown-tag") is None


# --- _get_apple_music_songs_async: genre-фильтр по полю genres ---


@pytest.mark.asyncio
async def test_get_apple_songs_filters_by_genre_id():
    payload = {
        "feed": {
            "results": [
                {
                    "name": "Jingle Bell Rock",
                    "artistName": "Bobby Helms",
                    "artistId": "1579400",
                    "genres": [{"genreId": "8", "name": "Holiday"}],
                },
                {
                    "name": "Janice STFU",
                    "artistName": "Drake",
                    "artistId": "271256",
                    "genres": [
                        {"genreId": "18", "name": "Hip-Hop/Rap"},
                        {"genreId": "34", "name": "Music"},
                    ],
                },
            ]
        }
    }
    with respx.mock(assert_all_called=True) as mock:
        mock.get(
            url__regex=(
                r".*rss\.marketingtools\.apple\.com/api/v2/us/music/"
                r"most-played/2/songs\.json"
            )
        ).respond(200, json=payload)

        all_tracks = await _get_apple_music_songs_async(count=2)
        hiphop = await _get_apple_music_songs_async(count=2, genre_id=18)

    assert len(all_tracks) == 2
    assert len(hiphop) == 1
    assert hiphop[0]["artist_id"] == "271256"
    assert hiphop[0]["artist"] == "Drake"


@pytest.mark.asyncio
async def test_artist_names_lookup_sends_multiple_ids_in_one_request():
    artist_ids = ["909253", "271256"]

    with respx.mock(assert_all_called=True) as mock:
        route = mock.get("https://itunes.apple.com/lookup").respond(
            200,
            json={
                "resultCount": 2,
                "results": [
                    {
                        "wrapperType": "artist",
                        "artistId": 909253,
                        "artistName": "Jack Johnson",
                    },
                    {
                        "wrapperType": "artist",
                        "artistId": 271256,
                        "artistName": "Drake",
                    },
                ],
            },
        )

        names = await _get_apple_artist_names_batch_async(artist_ids)

    assert route.called
    assert len(route.calls) == 1
    # Оба ID в одном запросе (?id=909253,271256 или 271256,909253)
    id_param = route.calls[0].request.url.params.get("id")
    assert sorted(id_param.split(",")) == ["271256", "909253"]
    assert names == {"909253": "Jack Johnson", "271256": "Drake"}


@pytest.mark.asyncio
async def test_artist_names_lookup_missing_ids_are_omitted():
    with respx.mock(assert_all_called=True) as mock:
        mock.get("https://itunes.apple.com/lookup").respond(
            200, json={"resultCount": 0, "results": []}
        )
        names = await _get_apple_artist_names_batch_async(["999999999"])

    assert names == {}


@pytest.mark.asyncio
async def test_artist_names_lookup_error_returns_empty():
    with respx.mock(assert_all_called=True) as mock:
        mock.get("https://itunes.apple.com/lookup").respond(500)
        names = await _get_apple_artist_names_batch_async(["909253"])

    assert names == {}
