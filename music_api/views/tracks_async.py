from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework.pagination import PageNumberPagination
from django.core.cache import cache
import asyncio
import logging
from asgiref.sync import async_to_sync

# Асинхронные сервисные функции
from .services_async import (
    _get_apple_music_chart_async,
    _get_itunes_batch_async,
    _get_deezer_batch_async,
)
from .deezer_async import (
    _deezer_genre_id_for_tag,
    _get_deezer_tracks_chart_async,
    _search_deezer_tracks_async,
)

DEFAULT_TRACK_COUNT = 15
CACHE_TIMEOUT = 600  # 10 минут

ITUNES_BATCH_LIMIT = 25
DEEZER_BATCH_LIMIT = 40
TRACKS_LIMIT = 75

logger = logging.getLogger(__name__)


def _normalize_artist_for_display(value):
    artist = str(value or "").strip()
    if not artist:
        return ""

    lowered = artist.lower()
    if "{{" in artist or "}}" in artist:
        return "Unknown artist"
    if "track.artist" in lowered and "unknown artist" in lowered:
        return "Unknown artist"

    return artist


class TrackPagination(PageNumberPagination):
    page_size = 14
    page_size_query_param = "page_size"
    max_page_size = 30


async def _enrich_tracks_list_async(tracks_list):
    """Обогащение сохранённых треков (избранное): обложки/превью/популярность.

    Используется PlaylistMeAPIView для треков вида {name, artist, mbid?}.
    Чарты и поиск берут данные напрямую из Deezer (обложки/превью уже
    приходят в ответе) и этот шаг пропускают.
    """
    if not tracks_list:
        return []

    tracks_for_batch = []
    for tr in tracks_list:
        if not isinstance(tr, dict):
            continue

        name = tr.get("name")
        artist_field = tr.get("artist")
        if not name or artist_field is None:
            continue

        artist_name = (
            artist_field.get("name") if isinstance(artist_field, dict) else artist_field
        )
        artist_name = _normalize_artist_for_display(artist_name)
        if not artist_name:
            continue

        item = {"name": name, "artist": artist_name}
        mbid_val = tr.get("mbid")
        if mbid_val and str(mbid_val).strip():
            item["mbid"] = str(mbid_val).strip()
        tracks_for_batch.append(item)

    itunes_batch = tracks_for_batch[:ITUNES_BATCH_LIMIT]
    deezer_batch = tracks_for_batch[:DEEZER_BATCH_LIMIT]

    # Запускаем batch запросы параллельно с правильными ограничениями
    itunes_task = _get_itunes_batch_async(itunes_batch)
    deezer_task = _get_deezer_batch_async(deezer_batch)

    itunes_data, deezer_data = await asyncio.gather(
        itunes_task, deezer_task, return_exceptions=True
    )
    itunes_data = itunes_data if not isinstance(itunes_data, Exception) else {}
    deezer_data = deezer_data if not isinstance(deezer_data, Exception) else {}

    # Собираем финальные данные
    enriched = []
    for tr in tracks_list:
        if not isinstance(tr, dict):
            continue

        name = tr.get("name")
        artist_field = tr.get("artist")
        if not name or artist_field is None:
            continue

        artist = (
            artist_field.get("name") if isinstance(artist_field, dict) else artist_field
        )
        artist = _normalize_artist_for_display(artist)
        if not artist:
            continue
        track_key = (name, artist)

        it_res = itunes_data.get(track_key, {})
        dz_res = deezer_data.get(track_key, {})

        cover = it_res.get("cover") or dz_res.get("cover")
        preview = it_res.get("preview") or dz_res.get("preview")

        enriched.append(
            {
                "name": name,
                "artist": artist,
                "popularity": dz_res.get("popularity", 0) or 0,
                "url": preview or "",
                "image_url": cover or "/static/images/default.svg",
                "mbid": tr.get("mbid", ""),
                "deezer_track_id": dz_res.get("deezer_track_id", ""),
            }
        )
    return enriched


class YearChartAPIView(APIView):
    """API для получения чарта треков (Deezer)"""

    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, UserRateThrottle]

    async def _get_chart_data_async(self, genre, limit):
        """Асинхронное получение данных чарта"""
        try:
            genre_id = _deezer_genre_id_for_tag(genre)
            raw = await _get_deezer_tracks_chart_async(genre_id, limit)

            if not raw:
                return []

            # Сортируем по популярности (rank Deezer), по убыванию
            raw.sort(key=lambda track: track["popularity"], reverse=True)
            return raw

        except Exception as e:
            logger.error(f"Chart data fetch error: {e}", exc_info=True)
            return []

    def get(self, request):
        genre = request.query_params.get("genre")
        limit_str = request.query_params.get("limit", str(DEFAULT_TRACK_COUNT))

        try:
            limit = int(limit_str)
            if limit <= 0 or limit > TRACKS_LIMIT:
                raise ValueError()
        except ValueError:
            return Response({"error": f"Limit must be 1-{TRACKS_LIMIT}"}, status=400)

        cache_key = f"tracks_chart:v2:{genre or 'all'}:{limit}"
        cached = cache.get(cache_key)
        if cached:
            return Response(
                {
                    "tracks": cached,
                    "meta": {
                        "source": "deezer",
                        "deezer_genre_id": _deezer_genre_id_for_tag(genre),
                        "cached": True,
                    },
                },
                status=200,
            )

        try:
            enriched = async_to_sync(self._get_chart_data_async)(genre, limit)

            if enriched:
                cache.set(cache_key, enriched, timeout=CACHE_TIMEOUT)
                return Response(
                    {
                        "tracks": enriched,
                        "meta": {
                            "source": "deezer",
                            "deezer_genre_id": _deezer_genre_id_for_tag(genre),
                            "cached": False,
                        },
                    },
                    status=200,
                )
            else:
                return Response(
                    {
                        "tracks": [],
                        "meta": {
                            "source": "deezer",
                            "deezer_genre_id": _deezer_genre_id_for_tag(genre),
                            "cached": False,
                            "error": "No data available",
                        },
                    },
                    status=200,
                )

        except Exception as e:
            logger.error(f"Chart API error: {e}", exc_info=True)
            return Response({"error": "Server error", "tracks": []}, status=500)


class TrackSearchAPIView(APIView):
    """API для поиска треков с пагинацией перед обогащением"""

    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, UserRateThrottle]
    pagination_class = TrackPagination

    async def _search_and_enrich_async(self, query, page):
        """Deezer search уже возвращает обложки и превью — только валидируем."""
        try:
            return [
                tr
                for tr in (page or [])
                if isinstance(tr, dict) and tr.get("name") and tr.get("artist")
            ]
        except Exception as e:
            logger.error(f"Search enrich error: {e}", exc_info=True)
            return []

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if not query:
            return Response({"error": "Query required"}, status=400)

        try:
            normalized_query = " ".join(query.split()).lower()
            locale = (request.META.get("HTTP_ACCEPT_LANGUAGE") or "").split(",")[
                0
            ].strip().lower() or "default"
            cache_key_raw = f"search_raw:v2:{normalized_query}:{TRACKS_LIMIT}:{locale}"
            tracks_raw = cache.get(cache_key_raw)
            if not tracks_raw:
                tracks_raw = async_to_sync(_search_deezer_tracks_async)(
                    query, limit=TRACKS_LIMIT
                )

                cache.set(cache_key_raw, tracks_raw, timeout=CACHE_TIMEOUT)

            if not tracks_raw:
                return Response({"results": []}, status=200)

            paginator = self.pagination_class()
            page = paginator.paginate_queryset(tracks_raw, request)

            page_number = request.query_params.get(paginator.page_query_param, "1")
            cache_key_enriched = (
                "search_enriched:v2:"
                f"{normalized_query}:{locale}:{page_number}:{paginator.page_size}"
            )
            cached_enriched = cache.get(cache_key_enriched)
            if cached_enriched is not None:
                return paginator.get_paginated_response(cached_enriched)

            enriched_page = async_to_sync(self._search_and_enrich_async)(query, page)
            cache.set(cache_key_enriched, enriched_page, timeout=CACHE_TIMEOUT)

            return paginator.get_paginated_response(enriched_page)

        except Exception as e:
            logger.error(f"Search error: {e}", exc_info=True)
            return Response(
                {"error": "Internal server error", "results": []}, status=500
            )

    def paginate_queryset(self, queryset):
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, self.request)
        return paginator.get_paginated_response(page)


class DeezerChartAPIView(APIView):
    """API для получения чарта треков (Apple Music RSS).

    Название класса историческое; источник — Apple Music RSS. У Apple-чарта
    нет rank, поэтому ``popularity`` считается от позиции в чарте и в UI
    не показывается (используется только для сортировки).
    """

    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, UserRateThrottle]

    def get(self, request):
        country = request.query_params.get("country", "us").strip().lower()
        count_str = request.query_params.get("count", "50")
        chart_type = request.query_params.get("type", "songs").strip().lower()
        genre = request.query_params.get("genre")

        try:
            count = int(count_str)
            if count < 1 or count > 100:
                raise ValueError()
        except ValueError:
            return Response({"error": "Count must be 1-100"}, status=400)

        try:
            cache_key = (
                f"apple_chart:v3:{country}:{count}:{chart_type}:{genre or 'all'}"
            )
            cached = cache.get(cache_key)
            if cached:
                return Response(
                    {"tracks": cached, "meta": {"source": "apple", "cached": True}},
                    status=200,
                )

            tracks_raw = async_to_sync(_get_apple_music_chart_async)(
                country, count, chart_type
            )
            if not tracks_raw:
                # Apple RSS иногда недоступен по DNS/сети. Не отдаём пустой
                # чарт, если тот же набор данных можно получить из Deezer.
                fallback = async_to_sync(_get_deezer_tracks_chart_async)(
                    _deezer_genre_id_for_tag(genre), count
                )
                if fallback:
                    cache.set(cache_key, fallback, timeout=CACHE_TIMEOUT)
                    return Response(
                        {
                            "tracks": fallback,
                            "meta": {
                                "source": "deezer",
                                "fallback": "apple_unavailable",
                                "cached": False,
                            },
                        },
                        status=200,
                    )
                return Response(
                    {
                        "tracks": [],
                        "meta": {
                            "source": "apple",
                            "fallback": "deezer_unavailable",
                        },
                    },
                    status=200,
                )

            itunes_limit = min(count, 50)
            itunes_data = async_to_sync(_get_itunes_batch_async)(
                tracks_raw[:itunes_limit], limit=itunes_limit
            )
            itunes_data = itunes_data if not isinstance(itunes_data, Exception) else {}

            enriched = []
            for index, tr in enumerate(tracks_raw):
                track_key = (tr.get("name"), tr.get("artist"))
                it_res = itunes_data.get(track_key, {})
                cover = (
                    it_res.get("cover")
                    or tr.get("image_url")
                    or "/static/images/default.svg"
                )
                preview = it_res.get("preview") or ""
                enriched.append(
                    {
                        "name": tr.get("name") or "",
                        "artist": tr.get("artist") or "",
                        "popularity": max(count - index, 0),
                        "url": preview,
                        "image_url": cover,
                        "mbid": "",
                        "deezer_track_id": "",
                    }
                )

            cache.set(cache_key, enriched, timeout=CACHE_TIMEOUT)
            return Response(
                {"tracks": enriched, "meta": {"source": "apple", "cached": False}},
                status=200,
            )

        except Exception as e:
            logger.error("AppleChartAPIView error: %s", str(e), exc_info=True)
            return Response(
                {"error": "Internal server error", "tracks": []}, status=500
            )
