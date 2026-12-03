"""
Асинхронные функции для блока «Топ артисты» на основе Apple Music RSS (US).

Ранжирование идёт по топ-песням Apple Music RSS (storefront ``us``),
артисты группируются по ``artistId`` из фида, канонические имена артистов
уточняются через iTunes Lookup (несколько ID в одном запросе). Строковый
``_main_artist`` используется только как запасной вариант, если Lookup не
ответил. Российских артистов отдельно не исключаем — storefront ``us``
задаёт рынок, дополнительных фильтров по жанру/коду нет.
"""

from django.core.cache import cache

from .services_async import _build_http_client, _safe_cache_key, logger

TRENDING_STOREFRONT = "us"
TRENDING_APPLE_COUNT = (
    100  # максимум RSS, чтобы после группировки хватало на limit ≤ 75
)

ITUNES_LOOKUP_CHUNK = 50  # iTunes Lookup принимает до 200 ID через запятую
ITUNES_LOOKUP_TTL = 60 * 60 * 24 * 30  # канонические имена стабильны

ITUNES_LOOKUP_URL = "https://itunes.apple.com/lookup"
APPLE_RSS_URL = (
    "https://rss.marketingtools.apple.com/api/v2/{country}/music/"
    "most-played/{count}/songs.json"
)

# Соответствие тегов жанров UI (Utils.GENRES) ID жанров Apple Music (US).
# У Apple нет отдельного top-level жанра для части тегов — берём ближайший
# «зонтичный» жанр (Metal/Punk/Grunge → Rock/Alternative, K-Pop → Pop,
# House/Dubstep → Dance/Electronic и т.д.). Неизвестный тег → None (без фильтра).
APPLE_GENRE_BY_TAG = {
    "pop": 14,
    "k-pop": 14,
    "rock": 21,
    "metal": 21,
    "punk": 20,
    "grunge": 20,
    "alternative": 20,
    "indie": 20,
    "hip-hop": 18,
    "rap": 18,
    "trap": 18,
    "phonk": 18,
    "electronic": 7,
    "dubstep": 7,
    "lo-fi": 7,
    "hyperpop": 7,
    "house": 17,
    "edm": 17,
    "r&b": 15,
    "soul": 15,
    "funk": 15,
    "jazz": 11,
    "blues": 2,
    "classical": 5,
    "country": 6,
    "folk": 1289,
}


def _apple_genre_id_for_tag(tag):
    """Возвращает ID жанра Apple для строкового тега или None (без фильтра)."""
    if not tag:
        return None
    return APPLE_GENRE_BY_TAG.get(str(tag).strip().lower())


def _main_artist(value):
    """Основной артист из строки — ТОЛЬКО запасной вариант (lookup не ответил).

    НЕ режет имя по "," и "&": такие имена, как "Tyler, The Creator",
    "Earth, Wind & Fire" или "Simon & Garfunkel", остаются целиком.
    """
    artist = str(value or "").strip()
    if not artist:
        return ""
    return artist


def _aggregate_apple_artists(tracks, count):
    """Группирует треки чарта по ``artist_id`` (не по строковому разбору).

    Ранг группы = лучшая (минимальная) позиция трека в чарте; при равенстве
    позиций выше группа с большим числом треков. Срезает до ``count``.

    Возвращает ``[{artist_id, name, best_position, track_count}, ...]``,
    отсортированный по рангу (уже без сортировки по fans).
    """
    groups = {}
    order = []
    for position, track in enumerate(tracks):
        if not isinstance(track, dict):
            continue
        artist_id = str(track.get("artist_id") or "").strip()
        if not artist_id:
            continue
        group = groups.get(artist_id)
        if group is None:
            group = {
                "artist_id": artist_id,
                "name": _main_artist(track.get("artist")),
                "best_position": position,
                "track_count": 0,
            }
            groups[artist_id] = group
            order.append(group)
        if position < group["best_position"]:
            group["best_position"] = position
        group["track_count"] += 1

    ranked = sorted(
        order, key=lambda item: (item["best_position"], -item["track_count"])
    )
    return ranked[:count]


async def _get_apple_music_songs_async(
    country=TRENDING_STOREFRONT, count=TRENDING_APPLE_COUNT, genre_id=None
):
    """Топ-песни Apple Music RSS.

    Возвращает ``[{name, artist, artist_id, genres: set[int]}]``.
    При ``genre_id`` фильтрует треки, у которых genreId есть в поле ``genres``
    (в фиде v2 это поле присутствует; URL-фильтров по жанру у RSS нет).
    """
    try:
        country = str(country or TRENDING_STOREFRONT).lower()
        count = max(1, min(int(count), 100))
        url = APPLE_RSS_URL.format(country=country, count=count)
        async with _build_http_client() as http_client:
            r = await http_client.get(url)
            r.raise_for_status()
            payload = r.json() or {}
        results = (payload.get("feed") or {}).get("results") or []
        if not isinstance(results, list):
            return []

        tracks = []
        for item in results:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or "").strip()
            artist = str(item.get("artistName") or "").strip()
            artist_id = str(item.get("artistId") or "").strip()
            if not name or not artist or not artist_id:
                continue
            genres = set()
            for genre in item.get("genres") or []:
                if isinstance(genre, dict):
                    genre_id_raw = genre.get("genreId")
                else:
                    genre_id_raw = genre
                try:
                    genres.add(int(genre_id_raw))
                except (TypeError, ValueError):
                    continue
            if genre_id is not None and genre_id not in genres:
                continue
            tracks.append(
                {
                    "name": name,
                    "artist": artist,
                    "artist_id": artist_id,
                    "genres": genres,
                }
            )
        return tracks
    except Exception as e:
        logger.warning("Apple Music RSS trending error: %s", str(e), exc_info=True)
        return []


async def _get_apple_artist_names_batch_async(artist_ids, country=TRENDING_STOREFRONT):
    """Канонические имена артистов через iTunes Lookup по списку artistId.

    iTunes Lookup поддерживает несколько ID в одном запросе
    (``?id=id1,id2,...``) — проверено на живом API. Делим на пачки по
    ``ITUNES_LOOKUP_CHUNK``. Возвращает ``{artist_id: canonical_name}``;
    ненайденные/ошибочные ID просто отсутствуют в результате.
    """
    results = {}
    unique_ids = []
    seen = set()
    for raw_id in artist_ids or []:
        artist_id = str(raw_id or "").strip()
        if not artist_id or artist_id in seen:
            continue
        seen.add(artist_id)
        unique_ids.append(artist_id)
    if not unique_ids:
        return results

    for start in range(0, len(unique_ids), ITUNES_LOOKUP_CHUNK):
        chunk = unique_ids[start : start + ITUNES_LOOKUP_CHUNK]
        ids_param = ",".join(chunk)
        cache_key = _safe_cache_key("apple_artist_names", country, ids_param)
        cached = cache.get(cache_key)
        if isinstance(cached, dict):
            results.update(cached)
            continue
        try:
            async with _build_http_client() as http_client:
                r = await http_client.get(
                    ITUNES_LOOKUP_URL,
                    params={"id": ids_param, "country": country},
                )
                r.raise_for_status()
                payload = r.json() or {}
            chunk_names = {}
            for item in payload.get("results") or []:
                if not isinstance(item, dict):
                    continue
                item_id = str(item.get("artistId") or "").strip()
                item_name = str(item.get("artistName") or "").strip()
                if item_id in seen and item_name:
                    chunk_names[item_id] = item_name
            cache.set(cache_key, chunk_names, timeout=ITUNES_LOOKUP_TTL)
            results.update(chunk_names)
        except Exception as e:
            logger.warning("iTunes artist name lookup error: %s", e)

    return results
