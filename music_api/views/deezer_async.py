"""
Асинхронные функции для публичного Deezer API (без ключа).

Единственный источник чартов/поиска/статистики (популярность/fans).
Deezer почти всегда отвечает HTTP 200 — об ошибках сигнализирует вложенный
объект ``{"error": {...}}`` в теле ответа, поэтому каждую распарсенную
загрузку проверяем через ``_raise_for_deezer_error``.
"""

import asyncio

from django.core.cache import cache

from .services_async import _build_http_client, _safe_cache_key, logger

DEEZER_API_BASE = "https://api.deezer.com"

DEFAULT_COVER = "/static/images/default.svg"

# Кэш фанатов/альбомов артиста — 72 часа (обложки можно кэшировать долго).
DEEZER_ARTIST_FANS_TTL = 60 * 60 * 72
DEEZER_ALBUMS_TTL = 60 * 60 * 72

# Параллельность дозапросов к /artist/{id} (quota Deezer ~50 req/5s).
DEEZER_ARTIST_SEMAPHORE = 5

# Пауза между пачками дозапросов к /search/artist (quota Deezer ~50 req/5s).
DEEZER_PROFILE_CHUNK = 10
DEEZER_PROFILE_PAUSE = 0.6

# Короткий TTL для неполного результата при QuotaException (не кэшируем надолго).
DEEZER_QUOTA_RESULT_TTL = 60 * 2

# Соответствие тегов жанров UI (Utils.GENRES) ID жанров Deezer (топ-уровень
# /genre). Deezer-жанры задаются числами; имена в ответе локализованы, поэтому
# маппинг захардкожен. Теги без точного соответствия дают None — вызывающий
# код падает на глобальный чарт (/chart/0).
DEEZER_GENRE_BY_TAG = {
    "rock": 152,
    "punk": 152,
    "grunge": 152,
    "pop": 132,
    "k-pop": 132,
    "hyperpop": 132,
    "hip-hop": 116,
    "rap": 116,
    "trap": 116,
    "phonk": 116,
    "r&b": 165,
    "electronic": 106,
    "house": 106,
    "dubstep": 106,
    "edm": 106,
    "lo-fi": 106,
    "jazz": 129,
    "soul": 169,
    "funk": 169,
    "blues": 153,
    "metal": 464,
    "classical": 98,
    "folk": 466,
    "alternative": 85,
    "indie": 85,
    "reggae": 144,
}


def _deezer_genre_id_for_tag(tag):
    """Возвращает ID жанра Deezer для строкового тега или 0 (глобальный чарт)."""
    if not tag:
        return 0
    return DEEZER_GENRE_BY_TAG.get(str(tag).strip().lower())


def _raise_for_deezer_error(payload, context=""):
    if not isinstance(payload, dict) or not payload.get("error"):
        return
    err = payload["error"] or {}
    raise RuntimeError(
        "Deezer API error type=%s code=%s message=%s context=%s"
        % (
            err.get("type", "?"),
            err.get("code", "?"),
            err.get("message", "?"),
            context,
        )
    )


def _deezer_cover(album):
    if not isinstance(album, dict):
        return ""
    return (
        str(album.get("cover_xl") or "").strip()
        or str(album.get("cover_big") or "").strip()
        or str(album.get("cover_medium") or "").strip()
    )


def _deezer_artist_name(track):
    artist_field = track.get("artist") or {}
    if isinstance(artist_field, dict):
        return str(artist_field.get("name") or "").strip()
    return str(artist_field or "").strip()


def _map_deezer_track(track):
    """Преобразует объект трека Deezer в публичное API-представление."""
    return {
        "name": str((track.get("title_short") or track.get("title") or "")).strip(),
        "artist": _deezer_artist_name(track),
        "popularity": int(track.get("rank") or 0),
        "url": str(track.get("preview") or ""),
        "image_url": _deezer_cover(track.get("album")) or DEFAULT_COVER,
        "mbid": "",
        "deezer_track_id": track.get("id") or "",
    }


async def _search_deezer_tracks_async(query, limit=75):
    try:
        async with _build_http_client() as http_client:
            r = await http_client.get(
                f"{DEEZER_API_BASE}/search/track",
                params={"q": query, "limit": limit},
            )
            r.raise_for_status()
            payload = r.json()
        _raise_for_deezer_error(payload, "search/track")
        return [
            _map_deezer_track(track)
            for track in payload.get("data") or []
            if isinstance(track, dict)
        ]
    except Exception as e:
        logger.warning("Deezer track search error for query='%s': %s", query, e)
        return []


async def _get_deezer_tracks_chart_async(genre_id=0, limit=30):
    try:
        url = f"{DEEZER_API_BASE}/chart/{int(genre_id or 0)}/tracks"
        async with _build_http_client() as http_client:
            r = await http_client.get(url, params={"limit": limit})
            r.raise_for_status()
            payload = r.json()
        _raise_for_deezer_error(payload, "chart tracks")
        tracks = [
            _map_deezer_track(track)
            for track in payload.get("data") or []
            if isinstance(track, dict)
        ]
        tracks.sort(key=lambda track: track["popularity"], reverse=True)
        return tracks
    except Exception as e:
        logger.warning("Deezer tracks chart error: %s", e)
        return []


async def _get_deezer_artists_chart_async(genre_id=0, limit=30):
    """Артисты чарта.

    Важно: в объектах артистов из /chart/{id}/artists поля ``nb_fan`` нет,
    поэтому фанаты дозапрашиваются отдельным batch'ем через /artist/{id}
    (см. ``_get_deezer_artist_fans_batch_async``).
    """
    try:
        url = f"{DEEZER_API_BASE}/chart/{int(genre_id or 0)}/artists"
        async with _build_http_client() as http_client:
            r = await http_client.get(url, params={"limit": limit})
            r.raise_for_status()
            payload = r.json()
        _raise_for_deezer_error(payload, "chart artists")

        artists = []
        for artist in payload.get("data") or []:
            if not isinstance(artist, dict):
                continue
            name = str(artist.get("name") or "").strip()
            if not name:
                continue
            artists.append(
                {
                    "name": name,
                    "deezer_id": artist.get("id") or "",
                    "picture_xl": str(artist.get("picture_xl") or "").strip(),
                    "url": str(artist.get("link") or "").strip(),
                }
            )
        return artists[:limit]
    except Exception as e:
        logger.warning("Deezer artists chart error: %s", e)
        return []


async def _get_deezer_artist_fans_batch_async(artists, limit=75):
    """Дозапрос /artist/{id} для ``nb_fan`` артистов чарта.

    Кэш 72 часа, параллельность ограничена семафором. Возвращает
    ``{name: {"fans": int, "picture_xl": str}}``; при ошибке fans=0.
    """
    results = {}
    if not artists:
        return results

    unique = []
    seen = set()
    for raw in artists[:limit]:
        if not isinstance(raw, dict):
            continue
        name = str(raw.get("name") or "").strip()
        deezer_id = str(raw.get("deezer_id") or "").strip()
        if not name or not deezer_id or deezer_id in seen:
            continue
        seen.add(deezer_id)
        unique.append({"name": name, "deezer_id": deezer_id})

    deezer_sem = asyncio.Semaphore(DEEZER_ARTIST_SEMAPHORE)

    async def fetch_fans(artist):
        name = artist["name"]
        deezer_id = artist["deezer_id"]
        cache_key = _safe_cache_key("deezer_artist_fans", deezer_id)
        cached = cache.get(cache_key)
        if isinstance(cached, dict):
            return name, cached

        info = {"fans": 0, "picture_xl": ""}
        try:
            async with deezer_sem:
                r = await http_client.get(f"{DEEZER_API_BASE}/artist/{deezer_id}")
                r.raise_for_status()
                payload = r.json()
            _raise_for_deezer_error(payload, f"artist/{deezer_id}")
            info = {
                "fans": int(payload.get("nb_fan") or 0),
                "picture_xl": str(payload.get("picture_xl") or "").strip(),
            }
        except Exception as e:
            logger.warning("Deezer artist fans error for '%s': %s", name, e)

        cache.set(cache_key, info, timeout=DEEZER_ARTIST_FANS_TTL)
        return name, info

    async with _build_http_client() as http_client:
        tasks = [fetch_fans(artist) for artist in unique]
        completed_results = await asyncio.gather(*tasks, return_exceptions=True)

    for result in completed_results:
        if isinstance(result, Exception):
            logger.error("Deezer artist fans fetch error: %s", result)
            continue
        name, info = result
        results[name] = info

    return results


async def _search_deezer_artists_async(query, limit=75):
    """Поиск артистов. В этом эндпоинте ``nb_fan`` присутствует напрямую."""
    try:
        async with _build_http_client() as http_client:
            r = await http_client.get(
                f"{DEEZER_API_BASE}/search/artist",
                params={"q": query, "limit": limit},
            )
            r.raise_for_status()
            payload = r.json()
        _raise_for_deezer_error(payload, "search/artist")

        results = []
        for artist in payload.get("data") or []:
            if not isinstance(artist, dict):
                continue
            name = str(artist.get("name") or "").strip()
            if not name:
                continue
            results.append(
                {
                    "name": name,
                    "url": str(artist.get("link") or "").strip(),
                    "fans": int(artist.get("nb_fan") or 0),
                    "deezer_id": artist.get("id") or "",
                }
            )
        return results
    except Exception as e:
        logger.warning("Deezer artist search error for query='%s': %s", query, e)
        return []


def _is_deezer_quota_exception(payload):
    """True, если ответ Deezer — QuotaException (quota исчерпана).

    Deezer отдаёт HTTP 200 с вложенным ``{"error": {...}}``; тип
    ``QuotaException`` или код 4 — признак исчерпания квоты.
    """
    if not isinstance(payload, dict):
        return False
    err = payload.get("error") or {}
    if not isinstance(err, dict):
        return False
    err_type = str(err.get("type") or "").strip()
    return err_type == "QuotaException" or err.get("code") == 4


async def _get_deezer_artist_profiles_batch_async(artist_names, limit=75):
    """Дозапрос /search/artist для nb_fan/picture_xl/id по именам.

    В отличие от ``_get_deezer_artist_fans_batch_async``, принимает только имена
    (без deezer_id) и ищет артиста по имени: точное совпадение
    ``candidate.strip().casefold() == name.strip().casefold()``, берётся первый
    совпавший (обрабатывает дубликаты). Совпадения нет / ошибка / Deezer error →
    ``{"fans": 0, "picture_xl": "", "deezer_id": ""}``.

    Семафор + пауза между пачками. При QuotaException возвращает уже полученное
    (для остальных fans=0), без падения. Возвращает ``(results, quota_hit)`` —
    по ``quota_hit`` вызывающий код НЕ кэширует неполный результат надолго.
    Кэш успешных ответов 72 ч, ошибок — короткий TTL.
    """
    results = {}
    if not artist_names:
        return results, False

    unique = []
    seen = set()
    for raw in artist_names[:limit]:
        if not isinstance(raw, dict):
            name = str(raw or "").strip()
        else:
            name = str(raw.get("name") or "").strip()
        if not name:
            continue
        key = name.casefold()
        if key in seen:
            continue
        seen.add(key)
        unique.append(name)

    deezer_sem = asyncio.Semaphore(DEEZER_ARTIST_SEMAPHORE)
    quota_hit = False

    async def fetch_profile(name):
        nonlocal quota_hit
        cache_key = _safe_cache_key("deezer_artist_profile", name.casefold())
        cached = cache.get(cache_key)
        if isinstance(cached, dict):
            return name, cached

        info = {"fans": 0, "picture_xl": "", "deezer_id": ""}
        payload = None
        try:
            async with deezer_sem:
                r = await http_client.get(
                    f"{DEEZER_API_BASE}/search/artist",
                    params={"q": name, "limit": 5},
                )
                payload = r.json()
            if r.status_code in (403, 429) or _is_deezer_quota_exception(payload):
                quota_hit = True
                # Неполный результат: не пишем надолго в кэш.
                cache.set(cache_key, info, timeout=DEEZER_QUOTA_RESULT_TTL)
                return name, info
            r.raise_for_status()
            _raise_for_deezer_error(payload, f"search/artist q={name}")

            for artist in payload.get("data") or []:
                if not isinstance(artist, dict):
                    continue
                candidate = str(artist.get("name") or "").strip()
                if candidate.casefold() != name.casefold():
                    continue
                info = {
                    "fans": int(artist.get("nb_fan") or 0),
                    "picture_xl": str(artist.get("picture_xl") or "").strip(),
                    "deezer_id": artist.get("id") or "",
                }
                break
        except Exception as e:
            logger.warning("Deezer artist profile error for '%s': %s", name, e)

        if quota_hit:
            # Уже упёрлись в квоту — не записываем неполный результат надолго.
            cache.set(cache_key, info, timeout=DEEZER_QUOTA_RESULT_TTL)
        elif info["deezer_id"]:
            cache.set(cache_key, info, timeout=DEEZER_ARTIST_FANS_TTL)
        else:
            # Точного совпадения нет — кэшируем недолго (артист может появиться).
            cache.set(cache_key, info, timeout=60 * 60)
        return name, info

    async with _build_http_client() as http_client:
        for start in range(0, len(unique), DEEZER_PROFILE_CHUNK):
            if quota_hit:
                break
            chunk = unique[start : start + DEEZER_PROFILE_CHUNK]
            tasks = [fetch_profile(name) for name in chunk]
            completed = await asyncio.gather(*tasks, return_exceptions=True)
            for result in completed:
                if isinstance(result, Exception):
                    logger.error("Deezer artist profile fetch error: %s", result)
                    continue
                res_name, res_info = result
                results[res_name] = res_info

            if start + DEEZER_PROFILE_CHUNK < len(unique) and not quota_hit:
                await asyncio.sleep(DEEZER_PROFILE_PAUSE)

    # Quota: добиваем fans=0 для необработанных артистов и сообщаем вызывающему.
    if quota_hit:
        for name in unique:
            if name not in results:
                results[name] = {"fans": 0, "picture_xl": "", "deezer_id": ""}

    return results, quota_hit


async def _get_deezer_albums_batch_async(artists, limit=75):
    """Топ-3 альбомов артиста из /artist/{id}/albums.

    В отличие от чартов, у альбомов Deezer есть ``fans`` — возвращаем его
    как поле ``fans`` релиза. Кэш 72 часа, параллельность ограничена.
    """
    results = {}
    if not artists:
        return results

    unique = []
    seen = set()
    for raw in artists[:limit]:
        if not isinstance(raw, dict):
            continue
        name = str(raw.get("name") or "").strip()
        deezer_id = str(raw.get("deezer_id") or "").strip()
        if not name or not deezer_id or deezer_id in seen:
            continue
        seen.add(deezer_id)
        unique.append({"name": name, "deezer_id": deezer_id})

    deezer_sem = asyncio.Semaphore(DEEZER_ARTIST_SEMAPHORE)

    async def fetch_albums(artist):
        name = artist["name"]
        deezer_id = artist["deezer_id"]
        cache_key = _safe_cache_key("deezer_artist_albums", deezer_id)
        cached = cache.get(cache_key)
        if cached is not None:
            return name, cached

        releases = []
        try:
            async with deezer_sem:
                r = await http_client.get(
                    f"{DEEZER_API_BASE}/artist/{deezer_id}/albums",
                    params={"limit": 3},
                )
                r.raise_for_status()
                payload = r.json()
            _raise_for_deezer_error(payload, f"artist/{deezer_id}/albums")
            for album in payload.get("data") or []:
                if not isinstance(album, dict):
                    continue
                title = str(album.get("title") or "").strip()
                if not title:
                    continue
                releases.append(
                    {
                        "title": title,
                        "cover": _deezer_cover(album),
                        "fans": int(album.get("fans") or 0),
                        "deezer_album_id": album.get("id") or "",
                    }
                )
        except Exception as e:
            logger.warning("Deezer albums error for '%s': %s", name, e)

        cache.set(cache_key, releases, timeout=DEEZER_ALBUMS_TTL)
        return name, releases

    async with _build_http_client() as http_client:
        tasks = [fetch_albums(artist) for artist in unique]
        completed_results = await asyncio.gather(*tasks, return_exceptions=True)

    for result in completed_results:
        if isinstance(result, Exception):
            logger.error("Deezer albums fetch error: %s", result)
            continue
        name, releases = result
        results[name] = releases

    return results
