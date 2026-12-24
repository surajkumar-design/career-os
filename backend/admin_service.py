"""Server-side Supabase admin API helpers. Never import this module in the frontend."""

import os
from time import monotonic
from typing import Any

import httpx
from fastapi import HTTPException

_controls_cache: tuple[float, dict[str, bool], dict[str, Any]] | None = None


def _config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    if not url or not key:
        raise HTTPException(status_code=503, detail="Admin API is not configured on the server.")
    return url, key


def _headers(key: str, *, prefer: str | None = None) -> dict[str, str]:
    # Supabase publishable/secret API keys are not JWTs; send them as apikey only.
    headers = {"apikey": key}
    if prefer:
        headers["Prefer"] = prefer
    return headers


async def request_admin(method: str, path: str, *, params: dict[str, Any] | None = None,
                        body: Any = None, prefer: str | None = None) -> Any:
    url, key = _config()
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.request(method, f"{url}{path}", headers=_headers(key, prefer=prefer),
                                            params=params, json=body)
    except httpx.RequestError as error:
        raise HTTPException(status_code=503, detail="Supabase admin service is temporarily unavailable.") from error
    if prefer == "count=exact":
        total = response.headers.get("content-range", "").split("/")[-1]
        if response.status_code == 416 and total.isdigit():
            return [], int(total)
        if response.is_success:
            if not total.isdigit():
                raise HTTPException(502, "Database did not return a record count.")
            return response.json(), int(total)
    if not response.is_success:
        detail = "Supabase admin request failed."
        try:
            detail = response.json().get("message") or response.json().get("msg") or detail
        except (ValueError, AttributeError):
            pass
        raise HTTPException(status_code=502, detail=detail)
    if response.status_code == 204 or not response.content:
        return None
    try:
        return response.json()
    except ValueError:
        return None


async def is_admin(user_id: str) -> bool:
    rows = await request_admin("GET", "/rest/v1/admin_users", params={"user_id": f"eq.{user_id}", "select": "user_id", "limit": "1"})
    return bool(rows)


async def account_state(user_id: str) -> str:
    rows = await table_rows("account_restrictions", params={
        "select": "state", "user_id": f"eq.{user_id}", "limit": "1",
    })
    return rows[0]["state"] if rows else "active"


async def log_security_event(user_id: str, event_type: str, feature: str = "",
                             details: dict[str, Any] | None = None) -> None:
    """Record a server-observed event without blocking the user's request if logging fails."""
    try:
        await request_admin("POST", "/rest/v1/security_events", body={
            "user_id": user_id, "event_type": event_type,
            "feature": feature, "details": details or {},
        }, prefer="return=minimal")
    except HTTPException:
        pass


async def audit(actor_id: str, action: str, target_type: str = "", target_id: str = "", details: dict[str, Any] | None = None) -> None:
    await request_admin("POST", "/rest/v1/admin_audit_logs", body={
        "actor_user_id": actor_id, "action": action, "target_type": target_type,
        "target_id": target_id, "details": details or {},
    }, prefer="return=minimal")


async def table_rows(table: str, *, params: dict[str, Any] | None = None) -> Any:
    return await request_admin("GET", f"/rest/v1/{table}", params=params)


async def rpc(name: str) -> Any:
    return await request_admin("POST", f"/rest/v1/rpc/{name}", body={})


async def runtime_controls() -> tuple[dict[str, bool], dict[str, Any]]:
    """Read feature switches briefly cached; fail open when admin storage is not configured."""
    global _controls_cache
    if _controls_cache and monotonic() - _controls_cache[0] < 10:
        return _controls_cache[1], _controls_cache[2]
    if not os.getenv("SUPABASE_SECRET_KEY", "").strip():
        return {}, {}
    try:
        flags = await table_rows("feature_flags", params={"select": "flag_key,enabled"})
        settings = await table_rows("service_settings", params={"select": "setting_key,value"})
    except HTTPException:
        return {}, {}
    flag_values = {row["flag_key"]: bool(row["enabled"]) for row in flags if "flag_key" in row}
    setting_values = {row["setting_key"]: row["value"] for row in settings if "setting_key" in row}
    _controls_cache = (monotonic(), flag_values, setting_values)
    return flag_values, setting_values


def invalidate_runtime_controls() -> None:
    global _controls_cache
    _controls_cache = None
