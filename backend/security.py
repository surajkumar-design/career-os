"""Authentication and lightweight per-user API safeguards."""

import os
from collections import defaultdict, deque
from threading import Lock
from time import monotonic
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

bearer_scheme = HTTPBearer(auto_error=False)


class AuthenticatedUser(BaseModel):
    id: str


async def require_authenticated_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> AuthenticatedUser:
    """Validate the caller's Supabase access token with Supabase Auth."""
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    publishable_key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not supabase_url or not publishable_key:
        raise HTTPException(status_code=503, detail="API authentication is not configured.")
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=401,
            detail="Sign in to use this API.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get(
                f"{supabase_url}/auth/v1/user",
                headers={
                    "apikey": publishable_key,
                    "Authorization": f"Bearer {credentials.credentials}",
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(status_code=503, detail="Could not verify the sign-in with Supabase.") from error

    if response.status_code in (401, 403):
        raise HTTPException(
            status_code=401,
            detail="Your sign-in has expired. Sign in again and retry.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not response.is_success:
        raise HTTPException(status_code=503, detail="Could not verify the sign-in with Supabase.")

    try:
        user_id = response.json().get("id")
    except (AttributeError, TypeError, ValueError):
        user_id = None
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(status_code=401, detail="The sign-in token is invalid.")
    return AuthenticatedUser(id=user_id)


_INTERVIEW_REQUEST_LIMIT = 12
_INTERVIEW_WINDOW_SECONDS = 10 * 60
_interview_requests: dict[str, deque[float]] = defaultdict(deque)
_interview_requests_lock = Lock()


def enforce_interview_rate_limit(user_id: str) -> None:
    """Limit interview generation to 12 turns per user in a rolling 10 minutes."""
    now = monotonic()
    with _interview_requests_lock:
        for tracked_user, timestamps in list(_interview_requests.items()):
            if not timestamps or now - timestamps[-1] >= _INTERVIEW_WINDOW_SECONDS:
                _interview_requests.pop(tracked_user, None)

        timestamps = _interview_requests[user_id]
        while timestamps and now - timestamps[0] >= _INTERVIEW_WINDOW_SECONDS:
            timestamps.popleft()

        if len(timestamps) >= _INTERVIEW_REQUEST_LIMIT:
            retry_after = max(1, int(_INTERVIEW_WINDOW_SECONDS - (now - timestamps[0])))
            raise HTTPException(
                status_code=429,
                detail="Interview request limit reached. Wait a few minutes before trying again.",
                headers={"Retry-After": str(retry_after)},
            )

        timestamps.append(now)
