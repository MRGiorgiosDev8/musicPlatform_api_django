from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from django.core.cache import cache
import asyncio
import logging
from asgiref.sync import async_to_sync

# Асинхронные сервисные функции
from .services_async import _get_theaudiodb_artists_batch_async
from .apple_trending_async import (
    TRENDING_APPLE_COUNT,
    TRENDING_STOREFRONT,
    _aggregate_apple_artists,
    _apple_genre_id_for_tag,
    _get_apple_artist_names_batch_async,
    _get_apple_music_songs_async,
)
from .deezer_async import (
    _deezer_genre_id_for_tag,
    _get_deezer_albums_batch_async,
    _get_deezer_artists_chart_async,
    _get_deezer_artist_profiles_batch_async,
    _search_deezer_artists_async,
)

DEFAULT_ARTIST_COUNT = 16
CACHE_TIMEOUT = 600  # 10 минут
CACHE_VERSION = "v9"

THEAUDIODB_ARTISTS_BATCH_LIMIT = 40
DEEZER_ALBUMS_BATCH_LIMIT = 75
CHART_LIMIT = 75

logger = logging.getLogger(__name__)


async def _async_get_artists(genre=None, limit=DEFAULT_ARTIST_COUNT):
    """Асинхронное получение трендовых артистов.

    Ранжирование: топ-песни Apple Music RSS (US), группировка по artistId.
    Канонические имена — iTunes Lookup, fans/фото/id — Deezer /search/artist,
    фото-фолбэк — TheAudioDB, релизы — Deezer /artist/{id}/albums.
    """
    cache_key = f"trending_artists_full:{CACHE_VERSION}:{genre or 'all'}:{limit}"
    cached = cache.get(cache_key)
    if cached:
        return cached, True

    try:
        apple_genre_id = _apple_genre_id_for_tag(genre)
        tracks = await _get_apple_music_songs_async(
            country=TRENDING_STOREFRONT,
            count=TRENDING_APPLE_COUNT,
            genre_id=apple_genre_id,
        )
        aggregated = _aggregate_apple_artists(tracks, limit)[:limit]

        if not aggregated:
            # Apple RSS может быть недоступен, тогда используем Deezer как
            # резервный источник, чтобы блок не исчезал целиком.
            fallback = await _get_deezer_artists_chart_async(
                _deezer_genre_id_for_tag(genre) or 0, limit
            )
            if fallback:
                data = {
                    "artists": [
                        {
                            "name": item["name"],
                            "photo_url": item.get("picture_xl") or "",
                            "fans": 0,
                            "deezer_id": item.get("deezer_id") or "",
                            "releases": [],
                        }
                        for item in fallback
                    ],
                    "source": "deezer",
                }
                cache.set(cache_key, data, timeout=120)
                return data, False

            data = {"artists": []}
            if apple_genre_id is not None:
                data["empty_reason"] = "no_artists_for_genre"
            cache.set(cache_key, data, timeout=CACHE_TIMEOUT)
            return data, False

        artist_ids = [art["artist_id"] for art in aggregated]
        names_lookup = await _get_apple_artist_names_batch_async(
            artist_ids, country=TRENDING_STOREFRONT
        )
        names = [
            names_lookup.get(art["artist_id"]) or art["name"] for art in aggregated
        ]

        profiles_result, theaudiodb_photos = await asyncio.gather(
            _get_deezer_artist_profiles_batch_async(names),
            _get_theaudiodb_artists_batch_async(
                [{"name": n} for n in names[:THEAUDIODB_ARTISTS_BATCH_LIMIT]]
            ),
            return_exceptions=True,
        )

        quota_hit = False
        if isinstance(profiles_result, Exception):
            logger.error(f"Deezer profiles batch fail: {profiles_result}")
            profiles = {}
        else:
            profiles, quota_hit = profiles_result

        if isinstance(theaudiodb_photos, Exception):
            logger.error(f"TheAudioDB batch fail: {theaudiodb_photos}")
            theaudiodb_photos = {}

        albums_input = [
            {"name": name, "deezer_id": profiles.get(name, {}).get("deezer_id", "")}
            for name in names
        ]
        albums_data = await _get_deezer_albums_batch_async(
            albums_input, limit=DEEZER_ALBUMS_BATCH_LIMIT
        )
        if isinstance(albums_data, Exception):
            logger.error(f"Deezer albums batch fail: {albums_data}")
            albums_data = {}

        enriched_artists = []
        for name in names:
            profile = profiles.get(name, {}) or {}
            photo = profile.get("picture_xl") or theaudiodb_photos.get(name) or ""
            enriched_artists.append(
                {
                    "name": name,
                    "photo_url": photo,
                    "fans": profile.get("fans", 0),
                    "deezer_id": profile.get("deezer_id") or "",
                    "releases": albums_data.get(name, []),
                }
            )

        data = {"artists": enriched_artists}
        # Порядок — по рангу чарта (уже отсортирован в _aggregate_apple_artists).
        # При QuotaException не кэшируем неполный результат надолго.
        timeout = CACHE_TIMEOUT if not quota_hit else 120
        cache.set(cache_key, data, timeout=timeout)
        return data, False

    except Exception as e:
        logger.error(f"Critical error in _async_get_artists: {str(e)}", exc_info=True)
        return {"artists": []}, False


class TrendingArtistsAPIView(APIView):
    """API для получения топа артистов"""

    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, UserRateThrottle]

    def get(self, request):
        genre = request.query_params.get("genre")
        limit_str = request.query_params.get("limit", str(DEFAULT_ARTIST_COUNT))

        try:
            limit = int(limit_str)
            if limit <= 0 or limit > CHART_LIMIT:
                raise ValueError()
        except ValueError:
            return Response({"error": f"Limit must be 1-{CHART_LIMIT}"}, status=400)

        try:
            data, cached_flag = async_to_sync(_async_get_artists)(genre, limit)

            artists = data.get("artists", [])
            meta = {
                "genre": genre or "all",
                "source": "apple",
                "apple_genre_id": _apple_genre_id_for_tag(genre),
                "count": len(artists),
                "limit": limit,
                "cached": cached_flag,
            }
            empty_reason = data.get("empty_reason")
            if empty_reason:
                meta["empty_reason"] = empty_reason

            response_data = {"artists": artists, "meta": meta}
            if data.get("source"):
                response_data["meta"]["source"] = data["source"]
            return Response(response_data, status=status.HTTP_200_OK)

        except Exception as e:
            logger.error(f"TrendingArtistsAPIView error: {str(e)}", exc_info=True)
            return Response(
                {
                    "error": "Internal server error",
                    "details": "Failed to fetch artist charts",
                    "artists": [],
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ArtistSearchAPIView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, UserRateThrottle]

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if not query:
            return Response({"error": "Query required", "results": []}, status=400)

        normalized_query = " ".join(query.split()).lower()
        locale = (request.META.get("HTTP_ACCEPT_LANGUAGE") or "").split(",")[
            0
        ].strip().lower() or "default"
        cache_key = f"artist_search:v2:{normalized_query}:{locale}"

        cached = cache.get(cache_key)
        if isinstance(cached, list):
            return Response({"results": cached, "meta": {"cached": True}}, status=200)

        try:
            raw = async_to_sync(_search_deezer_artists_async)(query, limit=CHART_LIMIT)
            results = []
            for artist in raw or []:
                name = str(artist.get("name") or "").strip()
                if not name:
                    continue
                results.append(
                    {
                        "name": name,
                        "url": artist.get("url") or "",
                        "fans": int(artist.get("fans") or 0),
                        "deezer_id": artist.get("deezer_id") or "",
                    }
                )
            cache.set(cache_key, results, timeout=CACHE_TIMEOUT)
            return Response({"results": results, "meta": {"cached": False}}, status=200)
        except Exception as e:
            logger.error("ArtistSearchAPIView error: %s", str(e), exc_info=True)
            return Response(
                {"error": "Internal server error", "results": []}, status=500
            )
