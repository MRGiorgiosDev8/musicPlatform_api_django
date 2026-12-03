import pytest

import music_api.views.artists_async as artists_async

pytestmark = pytest.mark.asyncio


async def _install_pipeline_mocks(monkeypatch, tracks, lookup=None, profiles=None):
    """Устанавливает моки нового конвейера Apple RSS → iTunes → Deezer."""

    async def fake_songs(country, count, genre_id):
        return tracks

    async def fake_lookup(artist_ids, country="us"):
        return lookup or {}

    async def fake_profiles(names):
        return (profiles or {}, False)

    async def fake_images(artists):
        return {
            a["name"]: f"https://img.example/{a['name'].lower()}.jpg" for a in artists
        }

    async def fake_albums(artists, limit=75):
        return {}

    monkeypatch.setattr(artists_async, "_get_apple_music_songs_async", fake_songs)
    monkeypatch.setattr(
        artists_async, "_get_apple_artist_names_batch_async", fake_lookup
    )
    monkeypatch.setattr(
        artists_async, "_get_deezer_artist_profiles_batch_async", fake_profiles
    )
    monkeypatch.setattr(
        artists_async, "_get_theaudiodb_artists_batch_async", fake_images
    )
    monkeypatch.setattr(artists_async, "_get_deezer_albums_batch_async", fake_albums)


async def test_async_get_artists_uses_theaudiodb_images(monkeypatch):
    def make_track(name, artist, artist_id, position):
        return {
            "name": name,
            "artist": artist,
            "artist_id": artist_id,
            "genres": {14},
        }

    tracks = [
        make_track("Work", "Rihanna", "1", 0),
        make_track("Hotline Bling", "Drake", "2", 1),
    ]

    await _install_pipeline_mocks(
        monkeypatch,
        tracks,
        lookup={"1": "Rihanna", "2": "Drake"},
        profiles={
            "Rihanna": {"fans": 100, "picture_xl": "", "deezer_id": "1"},
            "Drake": {"fans": 90, "picture_xl": "", "deezer_id": "2"},
        },
    )

    payload, cached = await artists_async._async_get_artists(limit=2)

    assert cached is False
    assert payload["artists"][0]["photo_url"] == "https://img.example/rihanna.jpg"
    assert payload["artists"][1]["photo_url"] == "https://img.example/drake.jpg"
    assert payload["artists"][0]["fans"] == 100
    assert payload["artists"][0]["deezer_id"] == "1"


async def test_async_get_artists_ranks_by_chart_position(monkeypatch):
    """Порядок — по рангу чарта (лучшая позиция), а не сортировка по fans."""
    tracks = [
        # Drake на позиции 1 (и ещё один трек на позиции 3),
        # Rihanna на позиции 0.
        {"name": "T1", "artist": "Rihanna", "artist_id": "1", "genres": {14}},
        {"name": "T2", "artist": "Drake", "artist_id": "2", "genres": {14}},
        {"name": "T3", "artist": "Drake", "artist_id": "2", "genres": {14}},
    ]

    await _install_pipeline_mocks(
        monkeypatch,
        tracks,
        lookup={"1": "Rihanna", "2": "Drake"},
        profiles={
            "Rihanna": {"fans": 10, "picture_xl": "", "deezer_id": "1"},
            "Drake": {"fans": 200, "picture_xl": "", "deezer_id": "2"},
        },
    )

    payload, _ = await artists_async._async_get_artists(limit=2)

    names = [artist["name"] for artist in payload["artists"]]
    assert names == ["Rihanna", "Drake"]
    # При равных позициях больше треков выше — проверяем в unit-тесте
    # _aggregate_apple_artists.


async def test_async_get_artists_falls_back_to_string_name(monkeypatch):
    """Lookup не ответил — используем строковый artist RSS (без разбора , и &)."""
    tracks = [
        {
            "name": "Song",
            "artist": "Tyler, The Creator",
            "artist_id": "42",
            "genres": {18},
        }
    ]

    await _install_pipeline_mocks(
        monkeypatch,
        tracks,
        lookup={},  # lookup не ответил
        profiles={"Tyler, The Creator": {"fans": 5, "picture_xl": "", "deezer_id": ""}},
    )

    payload, _ = await artists_async._async_get_artists(limit=2)

    assert payload["artists"][0]["name"] == "Tyler, The Creator"
    assert payload["artists"][0]["fans"] == 5
    assert payload["artists"][0]["releases"] == []
