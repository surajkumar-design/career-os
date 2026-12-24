"""Google Calendar import. Calendar resources are only ever requested with GET."""
import asyncio
import base64
import hashlib
import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

if __package__:
    from .admin_service import request_admin, table_rows, account_state, rpc
    from .security import require_product_access
    from .notifications import notify_interview
else:
    from admin_service import request_admin, table_rows, account_state, rpc
    from security import require_product_access
    from notifications import notify_interview

router = APIRouter(prefix="/api/calendar")
access = require_product_access("calendar")
SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly"
EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
TOKEN = "https://oauth2.googleapis.com/token"
FIELDS = "id,etag,status,summary,start,end,location,organizer(displayName),hangoutLink,conferenceData(entryPoints),description"
INTERVIEW = re.compile(
    r"\b(interviews?|recruiter (chat|call|screen)|screening|phone screen|technical round|"
    r"(?:l|level)\s*\d+\s*[-:–—]?\s*technical discussion|coding round|hiring manager|"
    r"onsite round|pair programming)\b", re.I)


def config():
    return {
        "client_id": os.getenv("GOOGLE_CALENDAR_CLIENT_ID", "").strip(),
        "client_secret": os.getenv("GOOGLE_CALENDAR_CLIENT_SECRET", "").strip(),
        "redirect_uri": os.getenv("GOOGLE_CALENDAR_REDIRECT_URI", "http://localhost:5173/calendar/callback"),
    }


def configured():
    return all(config().values())


async def links(user_id):
    return await table_rows("calendar_links", params={
        "user_id": f"eq.{user_id}", "select": "synced_at,reconnect", "limit": 1,
    })


@router.get("/status")
async def status(user=Depends(access)):
    rows = await links(user.id)
    return {"configured": configured(), "connected": bool(rows), **(rows[0] if rows else {})}


@router.post("/authorize")
async def authorize(user=Depends(access)):
    if not configured():
        raise HTTPException(503, "Google Calendar OAuth is not configured.")
    settings = config()
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    state = secrets.token_urlsafe(32)
    params = {
        "client_id": settings["client_id"], "redirect_uri": settings["redirect_uri"],
        "scope": SCOPE, "response_type": "code", "access_type": "offline",
        "prompt": "select_account consent", "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256",
    }
    return {"url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params),
            "state": state, "verifier": verifier}


class Exchange(BaseModel):
    code: str = Field(min_length=1, max_length=4096)
    verifier: str = Field(min_length=43, max_length=128)


async def token(client, **fields):
    credentials = config()
    if not configured():
        raise HTTPException(503, "Google Calendar OAuth is not configured.")
    if "refresh_token" in fields:
        credentials.pop("redirect_uri")
    response = await client.post(TOKEN, data={**credentials, **fields})
    if response.status_code == 400 and response.json().get("error") == "invalid_grant":
        raise HTTPException(409, "Calendar permission expired. Reconnect Google Calendar.")
    if response.status_code != 200:
        raise HTTPException(502, "Could not authorize Google Calendar. Check the OAuth configuration.")
    data = response.json()
    if "scope" in data and set(data["scope"].split()) != {SCOPE}:
        raise HTTPException(403, "Grant only the requested read-only calendar permission.")
    return data


@router.post("/exchange")
async def exchange(body: Exchange, user=Depends(access)):
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            data = await token(client, grant_type="authorization_code", code=body.code, code_verifier=body.verifier)
    except httpx.RequestError:
        raise HTTPException(502, "Google is unavailable. Try connecting again.") from None
    if not data.get("refresh_token") or SCOPE not in data.get("scope", "").split():
        raise HTTPException(409, "Calendar permission was incomplete. Try connecting again.")
    await request_admin("POST", "/rest/v1/rpc/save_calendar_link",
                        body={"account": user.id, "credential": data["refresh_token"]})
    return {"connected": True}


async def credential(user_id):
    return await request_admin("POST", "/rest/v1/rpc/calendar_credential", body={"account": user_id})


@router.post("/disconnect")
async def disconnect(user=Depends(access)):
    secret = await credential(user.id)
    await request_admin("DELETE", "/rest/v1/calendar_links", params={"user_id": f"eq.{user.id}"})
    revoked = not secret
    if secret:
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response = await client.post("https://oauth2.googleapis.com/revoke", data={"token": secret})
                revoked = response.status_code == 200
        except httpx.RequestError:
            pass
    return {"revoked": revoked}


def event_values(event):
    if event.get("status") == "cancelled":
        return {"status": "cancelled"}
    start = event.get("start", {}).get("dateTime")
    end = event.get("end", {}).get("dateTime")
    if not start or not end:
        return None
    entries = (event.get("conferenceData") or {}).get("entryPoints", [])
    link = event.get("hangoutLink") or next((p.get("uri") for p in entries if p.get("entryPointType") == "video"), None)
    where = event.get("location", "")
    if not link:
        match = re.search(r'https://(?:[\w.-]+\.)?(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com)/[^\s<>"\']+',
                          where + " " + (event.get("description") or ""), re.I)
        link = match.group(0) if match else None
    if link and (not link.startswith("https://") or len(link) > 2048):
        link = None
    if link and where == link:
        where = ""
    return {"starts_at": start, "ends_at": end, "meeting_url": link, "location": where[:500]}


def candidate(event, *, include_meetings=False):
    title = event.get("summary") or ""
    interview = INTERVIEW.search(title) or INTERVIEW.search((event.get("description") or "")[:3000])
    values = event_values(event)
    if not values or "status" in values:
        return None
    if not interview:
        if not include_meetings or not values["meeting_url"]:
            return None
        values["other_meeting"] = True
    organizer = (event.get("organizer") or {}).get("displayName", "")
    return {**values, "google_event": event["id"], "google_revision": event.get("etag"),
            "round": title[:180] or "Interview", "interviewer": organizer[:200],
            "mode": "Online" if values["meeting_url"] else "In person" if values["location"] else "Phone"}


async def read_google(client, url, params):
    response = await client.get(url, params=params)
    if response.status_code == 401:
        raise HTTPException(409, "Reconnect Google Calendar to continue.")
    if response.status_code not in (200, 404, 410):
        raise HTTPException(502, "Google Calendar did not return events. Check that Calendar API is enabled.")
    if response.status_code == 410:
        return {"status": "cancelled"}
    return response.json() if response.status_code == 200 else {}


async def upcoming(client, now):
    params = {"timeMin": now.isoformat(), "timeMax": (now + timedelta(days=90)).isoformat(),
              "singleEvents": "true", "orderBy": "startTime", "maxResults": 250,
              "fields": "nextPageToken,items(" + FIELDS + ")"}
    events = {}
    while True:
        page = await read_google(client, EVENTS, params)
        events.update({item["id"]: item for item in page.get("items", [])})
        if not page.get("nextPageToken"):
            return events
        params["pageToken"] = page["nextPageToken"]


async def owned_rows(table, params):
    rows = []
    while True:
        batch = await table_rows(table, params={**params, "order": "google_event.asc", "offset": len(rows), "limit": 500})
        rows.extend(batch)
        if len(batch) < 500:
            return rows


async def synchronize(user_id, discover):
    now = datetime.now(timezone.utc)
    secret = await credential(user_id)
    if not secret:
        raise HTTPException(409, "Connect your Google Calendar first.")
    owner = {"user_id": f"eq.{user_id}"}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            grant = await token(client, grant_type="refresh_token", refresh_token=secret)
            client.headers["Authorization"] = "Bearer " + grant["access_token"]
            events = await upcoming(client, now) if discover else {}
            saved = await owned_rows("scheduled_interviews", {
                **owner, "select": "id,google_event,google_revision,status,ends_at", "google_event": "not.is.null",
            })
            known = {row["google_event"] for row in saved}
            changed = 0
            for row in saved:
                key = row["google_event"]
                if row["status"] != "scheduled" or not re.fullmatch(r"[a-zA-Z0-9_-]+", key):
                    continue
                event = events.get(key)
                if not event:
                    if datetime.fromisoformat(row["ends_at"]) < now - timedelta(days=7):
                        continue
                    event = await read_google(client, EVENTS + "/" + key, {"fields": FIELDS})
                if not event or (event.get("etag") and event["etag"] == row["google_revision"]):
                    continue
                updates = event_values(event)
                if updates:
                    await request_admin("PATCH", "/rest/v1/scheduled_interviews",
                                        params={**owner, "id": "eq." + row["id"], "status": "eq.scheduled",
                                                "google_event": "eq." + key},
                                        body={**updates, "google_revision": event.get("etag")})
                    changed += 1
            if discover:
                ignored = await owned_rows("ignored_invitations", {**owner, "select": "google_event"})
                known.update(row["google_event"] for row in ignored)
            suggestions = [item for key, event in events.items()
                           if key not in known and (item := candidate(event, include_meetings=True))]
    except httpx.RequestError:
        raise HTTPException(502, "Unable to reach Google Calendar. Try again later.") from None
    except HTTPException as exc:
        if exc.status_code == 409:
            await request_admin("PATCH", "/rest/v1/calendar_links", params=owner, body={"reconnect": True})
        raise
    await request_admin("PATCH", "/rest/v1/calendar_links", params=owner,
                        body={"synced_at": now.isoformat(), "reconnect": False})
    return {"suggestions": suggestions, "changed": changed, "synced_at": now.isoformat()}


@router.post("/sync")
async def sync(user=Depends(access)):
    return await synchronize(user.id, True)


async def run():
    log = logging.getLogger(__name__)
    while True:
        await asyncio.sleep(60)
        try:
            if os.getenv("SMTP_HOST"):
                for alert in await rpc("claim_interview_alerts"):
                    await asyncio.to_thread(notify_interview, alert["recipient"], alert["minutes_left"])
            if configured():
                cutoff = datetime.now(timezone.utc) - timedelta(minutes=10)
                rows = await table_rows("calendar_links", params={
                    "select": "user_id", "reconnect": "eq.false",
                    "or": f"(synced_at.is.null,synced_at.lt.{cutoff.isoformat()})", "limit": 50,
                    "order": "synced_at.asc.nullsfirst",
                })
                for row in rows:
                    try:
                        if await account_state(row["user_id"]) == "active":
                            await synchronize(row["user_id"], False)
                    except Exception:
                        log.warning("Calendar refresh deferred")
        except Exception:
            log.warning("Interview reminder worker will retry")
