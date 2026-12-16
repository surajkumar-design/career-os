"""Verify the exact bearer with Supabase Auth before using any claims."""
import base64
import json
import os
import re
import time
from collections import deque
from threading import Lock
from uuid import UUID

import httpx
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer = HTTPBearer(auto_error=False)


async def verified_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> UUID:
    invalid = HTTPException(401, "Sign in again to practice.", headers={"WWW-Authenticate": "Bearer"})
    if not credentials:
        raise invalid
    token = credentials.credentials
    if len(token) > 8192 or not re.fullmatch(r"[\w-]+\.[\w-]+\.[\w-]+", token, re.ASCII):
        raise invalid
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    unavailable = HTTPException(503, "Sign-in verification is unavailable.")
    if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url) or not key:
        raise unavailable
    issuer = url + "/auth/v1"
    # The project's /user endpoint checks the signature, including during key rotation.
    try:
        async with httpx.AsyncClient(timeout=5, follow_redirects=False) as client:
            response = await client.get(
                issuer + "/user", headers={"apikey": key, "Authorization": "Bearer " + token}
            )
    except httpx.HTTPError:
        raise unavailable from None
    if response.status_code in (400, 401, 403):
        raise invalid
    if response.status_code != 200:
        raise unavailable
    try:
        user = response.json()
        claims = json.loads(base64.urlsafe_b64decode(token.split(".")[1] + "==="))
        if (claims["iss"] != issuer or claims["aud"] != "authenticated"
                or claims["role"] != "authenticated" or type(claims["exp"]) is not int
                or claims["exp"] <= time.time() or claims["sub"] != user["id"]
                or user.get("is_anonymous") is not False):
            raise invalid
        return UUID(claims["sub"])
    except (ValueError, TypeError, AttributeError, KeyError, RecursionError):
        raise invalid from None


# One Uvicorn worker. Bound memory and reserve before calling AI, including failed calls.
_attempts = deque()
_lock = Lock()


def reserve_turn(subject: UUID):
    with _lock:
        now = time.monotonic()
        while _attempts and _attempts[0][0] <= now - 86400:
            _attempts.popleft()
        recent = [at for at, uid in _attempts if uid == subject]
        if len(_attempts) >= 120 or len(recent) >= 12 or sum(at > now - 60 for at in recent) >= 6:
            raise HTTPException(429, "Interview practice limit reached. Please try again later.")
        _attempts.append((now, subject))
