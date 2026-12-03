from __future__ import annotations

from typing import Any

import httpx
from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse
from django.views.decorators.http import require_GET

DEEZER_HEALTH_CACHE_KEY = "health:deezer:status"
DEEZER_HEALTH_TTL_SECONDS = 60 * 5


def _check_postgres() -> tuple[bool, str]:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return True, "ok"
    except Exception as exc:
        return False, str(exc)


def _check_redis_cache() -> tuple[bool, str]:
    try:
        cache.set("health:ready", "ok", timeout=15)
        value = cache.get("health:ready")
        if value != "ok":
            return False, "cache round-trip mismatch"
        return True, "ok"
    except Exception as exc:
        return False, str(exc)


def _check_deezer() -> tuple[bool, str]:
    cached_status = cache.get(DEEZER_HEALTH_CACHE_KEY)
    if isinstance(cached_status, dict):
        ok = bool(cached_status.get("ok", False))
        detail = str(cached_status.get("detail", "unknown"))
        return ok, f"{detail} (cached)"

    try:
        response = httpx.get(
            "https://api.deezer.com/chart/0/artists",
            params={"limit": 1},
            timeout=httpx.Timeout(3.0, connect=1.5),
        )
        if response.status_code == 200:
            payload = response.json() or {}
            if payload.get("error"):
                result = (
                    False,
                    f"deezer error {payload['error'].get('code', '?')}",
                )
            else:
                result = (True, "ok")
        else:
            result = (False, f"status {response.status_code}")
    except Exception as exc:
        result = (False, str(exc))

    cache.set(
        DEEZER_HEALTH_CACHE_KEY,
        {"ok": result[0], "detail": result[1]},
        timeout=DEEZER_HEALTH_TTL_SECONDS,
    )
    return result


@require_GET
def live_health_view(request) -> JsonResponse:
    return JsonResponse({"status": "ok", "service": "rubysound", "check": "live"})


@require_GET
def ready_health_view(request) -> JsonResponse:
    postgres_ok, postgres_msg = _check_postgres()
    redis_ok, redis_msg = _check_redis_cache()
    deezer_ok, deezer_msg = _check_deezer()

    checks: dict[str, dict[str, Any]] = {
        "postgres": {"ok": postgres_ok, "detail": postgres_msg},
        "redis_cache": {"ok": redis_ok, "detail": redis_msg},
        "deezer_api": {"ok": deezer_ok, "detail": deezer_msg},
    }
    is_ready = postgres_ok and redis_ok

    status_code = 200 if is_ready else 503
    payload = {
        "status": "ok" if is_ready else "degraded",
        "service": "rubysound",
        "check": "ready",
        "critical_checks": ["postgres", "redis_cache"],
        "checks": checks,
    }
    return JsonResponse(payload, status=status_code)
