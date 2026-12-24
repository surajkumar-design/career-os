import asyncio
import anyio
import os
import re
import base64
import hashlib
import hmac
import json
import secrets
from pathlib import Path
from datetime import datetime, timedelta, timezone
from time import perf_counter
from typing import Literal
from uuid import UUID

from dotenv import load_dotenv
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, Request, WebSocket, WebSocketDisconnect
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator

if __package__:
    from . import reminders, calendar_sync
    from .matching import MatchReport, MatchRequest, analyze_match
    from .interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn, prepare_interview
    from .resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from .resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from .security import AuthenticatedUser, enforce_interview_rate_limit, enforce_support_rate_limit, require_authenticated_user, require_admin, require_product_access
    from .admin_service import account_state, audit, is_admin, log_security_event, request_admin, rpc, table_rows, runtime_controls, invalidate_runtime_controls
else:
    import reminders, calendar_sync
    from matching import MatchReport, MatchRequest, analyze_match
    from interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn, prepare_interview
    from resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from security import AuthenticatedUser, enforce_interview_rate_limit, enforce_support_rate_limit, require_authenticated_user, require_admin, require_product_access
    from admin_service import account_state, audit, is_admin, log_security_event, request_admin, rpc, table_rows, runtime_controls, invalidate_runtime_controls


load_dotenv(Path(__file__).resolve().with_name(".env"), override=False)

@asynccontextmanager
async def lifespan(app):
    workers = [asyncio.create_task(reminders.run()), asyncio.create_task(calendar_sync.run())]
    try:
        yield
    finally:
        for worker in workers:
            worker.cancel()
        await asyncio.gather(*workers, return_exceptions=True)


app = FastAPI(title="Career OS API", lifespan=lifespan)
app.include_router(calendar_sync.router)
origins = os.getenv(
    "CAREER_OS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Ticket-Token"],
)


@app.get("/health")
def health():
    return {"status": True, "message": "API Working"}


@app.post("/api/matches/analyze", response_model=MatchReport)
def analyze(
    request: MatchRequest,
    _user: AuthenticatedUser = Depends(require_product_access("resume_match")),
) -> MatchReport:
    resume = request.resume_text.strip()
    description = request.job_description.strip()
    if len(resume) < 20 or len(description) < 20:
        raise HTTPException(status_code=422, detail="Both texts need at least 20 nonblank characters.")
    return analyze_match(resume, description)


@app.post("/api/resumes/extract")
async def extract_resume_text(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_product_access("resume_uploads")),
):
    try:
        data = file.file.read(MAX_FILE_BYTES + 1)
        return {"text": extract_resume(file.filename or "", data)}
    except ResumeExtractionError as error:
        # An invalid file is only a review signal, never proof of malicious intent.
        await log_security_event(user.id, "upload_rejected", "resume_uploads", {"reason": str(error)})
        raise HTTPException(status_code=422, detail=str(error)) from error
    finally:
        file.file.close()


@app.post("/api/resumes/readability", response_model=ReadabilityReport)
def resume_readability(
    request: ReadabilityRequest,
    _user: AuthenticatedUser = Depends(require_product_access("resume_readability")),
) -> ReadabilityReport:
    return analyze_readability(request.resume_text)


@app.post("/api/interviews/turn", response_model=InterviewTurnResponse)
async def interview_turn(
    request: InterviewTurnRequest,
    user: AuthenticatedUser = Depends(require_product_access("mock_interviews")),
) -> InterviewTurnResponse:
    _, settings = await runtime_controls()
    limit = settings.get("interview_requests_per_10_minutes", 12)
    try:
        enforce_interview_rate_limit(user.id, limit if isinstance(limit, int) else 12)
    except HTTPException as error:
        if error.status_code == 429:
            await log_security_event(user.id, "rate_limit_reached", "mock_interviews")
            await _auto_lock_repeated_limit_abuse(user.id)
        raise
    key, body = prepare_interview(request)
    # Conservative estimate: serialized UTF-8 bytes plus framing allowance.
    reservation = await request_admin("POST", "/rest/v1/rpc/reserve_interview", body={
        "account": user.id, "model_name": body["model"], "is_start": request.question_number == 0,
        "input_bound": len(json.dumps(body, ensure_ascii=False).encode()) + 512,
        "output_bound": body["max_output_tokens"],
    })
    if not isinstance(reservation, dict) or not reservation.get("id"):
        reason = reservation.get("limit") if isinstance(reservation, dict) else None
        messages = {
            "starts": "Daily interview start limit reached.",
            "requests": "Daily interview request limit reached.",
            "budget": "Insufficient daily AI budget for this request.",
        }
        if reason in messages:
            raise HTTPException(429, messages[reason] + " Limits reset at midnight UTC.")
        raise HTTPException(503, "Unable to check interview limits.")
    started = perf_counter()
    usage = {"model": body["model"], "input_tokens": 0, "output_tokens": 0, "status": "error"}
    try:
        response = await generate_interview_turn(request, usage, key, body)
        usage["status"] = "success"
        return response
    finally:
        usage["duration_ms"] = round((perf_counter() - started) * 1000)
        try:
            await request_admin("PATCH", "/rest/v1/ai_usage_events",
                                params={"id": f"eq.{reservation['id']}"}, body=usage, prefer="return=minimal")
        except HTTPException:
            # Keep the reservation if settlement is unavailable.
            import logging
            logging.exception("Interview settlement failed for %s", reservation["id"])


async def _auto_lock_repeated_limit_abuse(user_id: str) -> None:
    """Pause an account after repeated server-observed limit denials, with email recovery available."""
    try:
        since = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
        events = await table_rows("security_events", params={
            "select": "id", "user_id": f"eq.{user_id}", "event_type": "eq.rate_limit_reached",
            "created_at": f"gte.{since}", "limit": "10",
        })
        if len(events) < 10 or await is_admin(user_id):
            return
        reason = "Automatically paused after 10 interview rate-limit denials within 10 minutes."
        inserted = await request_admin("POST", "/rest/v1/account_restrictions", body={
            "user_id": user_id, "state": "locked", "reason": reason,
        }, prefer="resolution=ignore-duplicates,return=representation")
        if inserted:
            await request_admin("POST", "/rest/v1/account_action_history", body={
                "user_id": user_id, "action": "lock", "reason": reason,
                "evidence_type": "security_event", "evidence_id": events[-1]["id"],
                "evidence_note": "Threshold reached from server-observed rate-limit denials; review for false positives.",
            }, prefer="return=minimal")
    except HTTPException:
        # A logging outage must not turn a rate-limit response into a server error.
        pass


class SupportUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved", "closed"] | None = None
    priority: Literal["low", "normal", "high", "urgent"] | None = None
    admin_notes: str | None = Field(default=None, max_length=5000)


class SupportCreate(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    category: Literal["account_access", "compromised_account", "appeal", "general"]
    subject: str = Field(min_length=5, max_length=160)
    message: str = Field(min_length=20, max_length=4000)
    website: str = Field(default="", max_length=200)


class RestrictionUpdate(BaseModel):
    state: Literal["active", "locked", "banned"]
    reason: str = Field(min_length=10, max_length=1000)
    evidence_note: str = Field(default="", max_length=3000)
    evidence_type: Literal["security_event", "ai_usage"] | None = None
    evidence_id: UUID | None = None
    immediate_ban: bool = False


class WarningCreate(BaseModel):
    reason: str = Field(min_length=10, max_length=1000)
    evidence_note: str = Field(min_length=10, max_length=3000)
    evidence_type: Literal["security_event", "ai_usage"]
    evidence_id: UUID


class TicketMessage(BaseModel):
    token: str = Field(min_length=32, max_length=128)
    message: str = Field(min_length=1, max_length=4000)


class AdminTicketMessage(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class SelfLock(BaseModel):
    reason: str = Field(min_length=10, max_length=1000)


class RecoveryRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)


class RecoveryComplete(BaseModel):
    challenge_id: UUID


class EnabledUpdate(BaseModel):
    enabled: bool


class AIControls(BaseModel):
    starts: int = Field(ge=1, le=10000)
    requests: int = Field(ge=1, le=100000)
    input_rate: float = Field(ge=0, le=100000)
    output_rate: float = Field(ge=0, le=100000)
    budget: float = Field(ge=0, le=1000000)

    @model_validator(mode="after")
    def validate_rates(self):
        if (self.budget or self.input_rate or self.output_rate) and not (self.input_rate and self.output_rate):
            raise ValueError("Set both token rates before enabling cost tracking.")
        return self


class ServiceSettingUpdate(BaseModel):
    ai_controls: AIControls | None = None
    maintenance_mode: bool | None = None
    interview_requests_per_10_minutes: int | None = Field(default=None, ge=1, le=120)


def _auth_ban_active(user: dict) -> bool:
    try:
        until = datetime.fromisoformat(str(user.get("banned_until") or "").replace("Z", "+00:00"))
        return until > datetime.now(timezone.utc)
    except (TypeError, ValueError):
        return False


@app.get("/api/features/status")
async def feature_status():
    flags, settings = await runtime_controls()
    return {"features": flags, "maintenance": settings.get("maintenance_mode") is True}


@app.post("/api/support-requests", status_code=201)
async def create_support_request(body: SupportCreate):
    # This intake remains available when an account cannot sign in.
    if body.website:
        return {"ok": True}
    email = body.email.strip().lower()
    subject = body.subject.strip()
    message = body.message.strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if len(subject) < 5 or len(message) < 20:
        raise HTTPException(status_code=422, detail="Add a subject and describe the issue in at least 20 characters.")
    enforce_support_rate_limit(email)
    token = secrets.token_urlsafe(32)
    rows = await request_admin("POST", "/rest/v1/support_requests", body={
        "contact_email": email,
        "category": body.category,
        "subject": subject,
        "message": message,
        "priority": "urgent" if body.category == "compromised_account" else "normal",
        "access_token_hash": hashlib.sha256(token.encode()).hexdigest(),
    }, prefer="return=representation")
    ticket = rows[0] if rows else None
    if not ticket:
        raise HTTPException(status_code=502, detail="Could not create a support ticket.")
    await request_admin("POST", "/rest/v1/support_messages", body={
        "request_id": ticket["id"], "sender": "user", "message": message,
    }, prefer="return=minimal")
    _support_changed(ticket["id"])
    return {"ok": True, "id": ticket["id"], "token": token}


def _ticket_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def _ticket(request_id: UUID, token: str) -> dict:
    rows = await table_rows("support_requests", params={"select": "*", "id": f"eq.{request_id}", "limit": "1"})
    ticket = rows[0] if rows else None
    if not ticket or not ticket.get("access_token_hash") or not hmac.compare_digest(ticket["access_token_hash"], _ticket_hash(token)):
        raise HTTPException(status_code=404, detail="Ticket not found. Check the private link you saved.")
    return ticket


# Signals carry no message content. Clients read fresh data through the authorized REST routes.
_listeners: dict[str, set[asyncio.Event]] = {}
_typing: dict[tuple[str, bool], set[WebSocket]] = {}
_watchers: dict[tuple[str, bool], set[asyncio.Event]] = {}
_receipt_streams: dict[tuple[str, bool], set[asyncio.Queue]] = {}


def _push_receipt(ticket, to_admin, ids, status):
    payload = json.dumps({"status": status, "ids": [str(value) for value in ids]})
    for queue in _receipt_streams.get((ticket, to_admin), ()):
        if queue.full():
            queue.get_nowait()
        queue.put_nowait(payload)


def _support_changed(ticket_id: str, *, public: bool = True):
    for room in ("admin", ticket_id) if public else ("admin",):
        for event in _listeners.get(room, ()):
            event.set()


@app.websocket("/api/support/live")
async def support_live(socket: WebSocket):
    if socket.headers.get("origin") not in {origin.strip() for origin in origins.split(",")}:
        await socket.close(code=1008)
        return
    await socket.accept()
    try:
        auth = await asyncio.wait_for(socket.receive_json(), timeout=10)
        if not isinstance(auth, dict) or not isinstance(auth.get("token"), str) or not 1 <= len(auth["token"]) <= 8192:
            raise ValueError
        if auth.get("role") == "admin":
            credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=auth["token"])
            await require_admin(await require_authenticated_user(credentials))
            room = "admin"
            ticket = str(UUID(str(auth["id"]))) if auth.get("id") else None
        else:
            ticket_id = UUID(str(auth.get("id")))
            await _ticket(ticket_id, auth["token"])
            room = str(ticket_id)
            ticket = room
    except WebSocketDisconnect:
        return
    except (TimeoutError, HTTPException, ValueError, KeyError):
        await socket.close(code=1008)
        return

    event = asyncio.Event()
    _listeners.setdefault(room, set()).add(event)
    own = (ticket, room == "admin")
    peer = (ticket, room != "admin")
    presence = asyncio.Event()
    receipts = asyncio.Queue(maxsize=32)
    expiry = None
    if ticket:
        _receipt_streams.setdefault(own, set()).add(receipts)
        _watchers.setdefault(peer, set()).add(presence)
        if peer in _typing:
            presence.set()

    def typing(active):
        nonlocal expiry
        if expiry:
            expiry.cancel()
            expiry = None
        previous = own in _typing
        if active:
            _typing.setdefault(own, set()).add(socket)
            expiry = asyncio.get_running_loop().call_later(3, typing, False)
        elif previous:
            _typing[own].discard(socket)
            if not _typing[own]:
                del _typing[own]
        if previous != (own in _typing):
            for watcher in _watchers.get(own, ()):
                watcher.set()

    async def publish_typing():
        try:
            while True:
                await presence.wait()
                presence.clear()
                await socket.send_text("typing" if peer in _typing else "idle")
        except (WebSocketDisconnect, OSError):
            group.cancel_scope.cancel()

    async def publish_receipts():
        try:
            while True:
                await socket.send_text(await receipts.get())
        except (WebSocketDisconnect, OSError):
            group.cancel_scope.cancel()

    async def publish():
        while True:
            await event.wait()
            event.clear()
            await socket.send_text("changed")

    try:
        await socket.send_text("ready")
        frame = None
        async with anyio.create_task_group() as group:
            async def send_updates():
                try:
                    await publish()
                except (WebSocketDisconnect, OSError):
                    group.cancel_scope.cancel()

            group.start_soon(send_updates)
            if ticket:
                group.start_soon(publish_typing)
                group.start_soon(publish_receipts)
            with anyio.move_on_after(300) as renewal:
                window, count = perf_counter(), 0
                while True:
                    frame = await socket.receive()
                    signal = frame.get("text")
                    if not ticket or not signal or len(signal) > 4096:
                        break
                    now = perf_counter()
                    if now - window >= 10:
                        window, count = now, 0
                    count += 1
                    if count > 50:
                        break
                    if signal in ("typing", "idle"):
                        typing(signal == "typing")
                    else:
                        try:
                            receipt = MessageReceipt.model_validate_json(signal)
                        except ValueError:
                            break
                        # Transient hints only. The authenticated HTTP routes validate
                        # membership before saving receipts or cancelling reminders.
                        _push_receipt(ticket, peer[1], receipt.ids, receipt.status)
            group.cancel_scope.cancel()
        if renewal.cancel_called:
            await socket.close(code=1000)
        elif frame and frame["type"] != "websocket.disconnect":
            await socket.close(code=1008)
    except WebSocketDisconnect:
        pass
    finally:
        if ticket:
            typing(False)
            _receipt_streams[own].discard(receipts)
            if not _receipt_streams[own]:
                del _receipt_streams[own]
            _watchers[peer].discard(presence)
            if not _watchers[peer]:
                del _watchers[peer]
        _listeners[room].discard(event)
        if not _listeners[room]:
            del _listeners[room]


@app.get("/api/support-requests/{request_id}")
async def read_support_ticket(request_id: UUID, request: Request):
    ticket = await _ticket(request_id, request.headers.get("X-Ticket-Token", ""))
    messages = await table_rows("support_messages", params={"select": "id,sender,message,created_at", "request_id": f"eq.{request_id}", "order": "created_at.asc"})
    return {"id": ticket["id"], "category": ticket["category"], "subject": ticket["subject"],
            "status": ticket["status"], "created_at": ticket["created_at"],
            "messages": reminders.with_receipts(str(request_id), messages)}


class MessageReceipt(BaseModel):
    ids: list[UUID] = Field(min_length=1, max_length=80)
    status: Literal["delivered", "seen"]


async def _receipt(request_id: UUID, body: MessageReceipt, sender: str):
    ids = {str(value) for value in body.ids}
    rows = await table_rows("support_messages", params={
        "request_id": f"eq.{request_id}", "id": f"in.({','.join(ids)})",
        "sender": f"eq.{sender}", "select": "id,created_at",
    })
    if {row["id"] for row in rows} != ids:
        raise HTTPException(status_code=404, detail="Message not found.")
    ticket = str(request_id)
    if sender == "admin" and body.status == "seen":
        newest = max(rows, key=lambda row: datetime.fromisoformat(row["created_at"]))
        reminders.record(ticket, newest["created_at"], unread=False)
    if reminders.acknowledge(ticket, ids, body.status):
        _push_receipt(ticket, sender == "admin", ids, body.status)
    return {"ok": True}


@app.post("/api/support-requests/{request_id}/receipts")
async def ticket_receipts(request_id: UUID, body: MessageReceipt, request: Request):
    await _ticket(request_id, request.headers.get("X-Ticket-Token", ""))
    return await _receipt(request_id, body, "admin")


@app.post("/api/admin/support-requests/{request_id}/receipts")
async def admin_receipts(request_id: UUID, body: MessageReceipt, _admin: AuthenticatedUser = Depends(require_admin)):
    return await _receipt(request_id, body, "user")


@app.post("/api/support-requests/{request_id}/read/{message_id}")
async def mark_support_read(request_id: UUID, message_id: UUID, request: Request):
    await _ticket(request_id, request.headers.get("X-Ticket-Token", ""))
    rows = await table_rows("support_messages", params={
        "request_id": f"eq.{request_id}", "id": f"eq.{message_id}",
        "sender": "eq.admin", "select": "created_at", "limit": "1",
    })
    if not rows:
        raise HTTPException(status_code=404, detail="Message not found.")
    reminders.record(str(request_id), rows[0]["created_at"], unread=False)
    if reminders.acknowledge(str(request_id), [str(message_id)], "seen"):
        _support_changed(str(request_id), public=False)
    return {"ok": True}


@app.post("/api/support-requests/{request_id}/messages", status_code=201)
async def reply_to_support_ticket(request_id: UUID, body: TicketMessage):
    ticket = await _ticket(request_id, body.token)
    if ticket["status"] == "closed":
        raise HTTPException(status_code=409, detail="This ticket is closed. Create a new request if you need more help.")
    enforce_support_rate_limit(ticket["contact_email"])
    saved = await request_admin("POST", "/rest/v1/support_messages", body={
        "request_id": str(request_id), "sender": "user", "message": body.message.strip(),
    }, prefer="return=representation")
    reminders.record(str(request_id), saved[0]["created_at"], unread=False)
    await request_admin("PATCH", "/rest/v1/support_requests", params={"id": f"eq.{request_id}"},
                        body={"status": "open", "updated_at": datetime.now(timezone.utc).isoformat()}, prefer="return=minimal")
    _support_changed(str(request_id))
    return {"ok": True}


@app.get("/api/admin/me")
async def admin_me(user: AuthenticatedUser = Depends(require_admin)):
    return {"is_admin": True, "user_id": user.id}


@app.get("/api/admin/overview")
async def admin_overview(_admin: AuthenticatedUser = Depends(require_admin)):
    result = await rpc("admin_overview_counts")
    return result if isinstance(result, dict) else {}


class TableQuery:
    def __init__(self, search: str = "", sort: str = "", descending: bool = False, per_page: int = 0,
                 start_at: datetime | None = None, end_before: datetime | None = None,
                 date_field: str = "created_at", category: str = "", priority: str = "",
                 status: str = "", target_type: str = "", action: str = ""):
        if any(dt and not dt.tzinfo for dt in (start_at, end_before)):
            raise HTTPException(422, "Date filters require a time zone.")
        if start_at and end_before and start_at >= end_before:
            raise HTTPException(422, "End date must be on or after start date.")
        self.start = start_at
        self.end = end_before
        self.date_field = date_field
        self.choices = dict(category=category, priority=priority, status=status, target_type=target_type, action=action)
        self.search = search.strip()[:120]
        self.sort = sort
        self.direction = "desc" if descending else "asc"
        self.size = min(100, max(1, per_page)) if per_page else None

    def filters(self, table):
        fields = {
            "support_requests": ("category", "priority", "status"),
            "admin_audit_rows": ("target_type", "action"),
            "admin_usage_rows": ("status",),
        }
        filters = {key: f"eq.{self.choices[key]}" for key in fields.get(table, ()) if self.choices[key]}
        if table != "admin_daily_usage":
            column = "last_sign_in_at" if table == "users" and self.date_field == "last_sign_in_at" else "created_at"
            bounds = []
            if self.start:
                bounds.append("gte." + self.start.isoformat())
            if self.end:
                bounds.append("lt." + self.end.isoformat())
            if bounds:
                filters[column] = bounds
        return filters

    def order(self, allowed, default, tie="id.asc"):
        column = f"{self.sort}.{self.direction}.nullslast" if self.sort in allowed else default
        return f"{column},{tie}"


async def counted_page(path, params, page, size, body=None):
    page = max(1, page)
    while True:
        rows, total = await request_admin("POST" if body is not None else "GET", "/rest/v1/" + path,
                                          params={**params, "offset": (page-1)*size, "limit": size},
                                          body=body, prefer="count=exact")
        pages = max(1, (total + size - 1) // size)
        if page <= pages or not total:
            return rows, {"page": min(page, pages), "per_page": size, "pages": pages,
                          "total": total, "has_more": page < pages}
        page = pages


async def user_batch(query: TableQuery, page: int, size: int):
    users, pagination = await counted_page("rpc/admin_search_users", {
        **query.filters("users"),
        "order": query.order({"email", "created_at", "last_sign_in_at"}, "created_at.desc"),
    }, page, size, {"search_term": query.search})
    user_ids = [item["id"] for item in users if item.get("id")]
    restrictions = await table_rows("account_restrictions", params={
        "select": "user_id,state", "user_id": f"in.({','.join(user_ids)})",
    }) if user_ids else []
    states = {row["user_id"]: row["state"] for row in restrictions}
    for user in users:
        user["state"] = states.get(user["id"], "banned" if _auth_ban_active(user) else "active")
    return users, pagination


def displayed_state(user):
    if user["state"] == "active" and not user.get("email_confirmed_at"):
        return "unconfirmed"
    return user["state"]


@app.get("/api/admin/users")
async def admin_users(page: int = 1, query: TableQuery = Depends(),
                      state: Literal["", "active", "unconfirmed", "locked", "banned"] = "",
                      _admin: AuthenticatedUser = Depends(require_admin)):
    page, size = max(page, 1), query.size or 25
    if not state:
        users, pagination = await user_batch(query, page, size)
    else:
        # Auth and account restrictions live in separate tables. Match their
        # combined display state before slicing the requested page.
        matches = []
        batch = 1
        while True:
            users, meta = await user_batch(query, batch, 100)
            matches.extend(user for user in users if displayed_state(user) == state)
            if not meta["has_more"]:
                break
            batch += 1
        total = len(matches)
        pages = max(1, (total + size - 1) // size)
        page = min(page, pages)
        users = matches[(page-1)*size:page*size]
        pagination = {"total": total, "page": page, "pages": pages, "per_page": size, "has_more": page < pages}
    fields = ("id", "email", "created_at", "last_sign_in_at", "banned_until", "email_confirmed_at", "state")
    return {"users": [{key: user.get(key) for key in fields} for user in users], **pagination}


@app.get("/api/admin/users/{target_id}/review")
async def admin_user_review(target_id: UUID, _admin: AuthenticatedUser = Depends(require_admin)):
    user_id = str(target_id)
    user = await request_admin("GET", f"/auth/v1/admin/users/{user_id}")
    if isinstance(user, dict) and isinstance(user.get("user"), dict):
        user = user["user"]
    if not isinstance(user, dict) or not user.get("id"):
        raise HTTPException(status_code=404, detail="User not found.")
    restrictions = await table_rows("account_restrictions", params={"select": "*", "user_id": f"eq.{user_id}", "limit": "1"})
    events = await table_rows("security_events", params={"select": "*", "user_id": f"eq.{user_id}", "order": "created_at.desc", "limit": "50"})
    usage = await table_rows("ai_usage_events", params={"select": "*", "user_id": f"eq.{user_id}", "order": "created_at.desc", "limit": "50"})
    history = await table_rows("account_action_history", params={"select": "*", "user_id": f"eq.{user_id}", "order": "created_at.desc", "limit": "50"})
    support = await table_rows("support_requests", params={"select": "*", "user_id": f"eq.{user_id}", "order": "created_at.desc", "limit": "50"})
    if user.get("email"):
        by_email = await table_rows("support_requests", params={"select": "*", "contact_email": f"eq.{user['email'].lower()}", "order": "created_at.desc", "limit": "50"})
        support = list({row["id"]: row for row in support + by_email}.values())
        support.sort(key=lambda row: row["created_at"], reverse=True)
    return {"user": {"id": user_id, "email": user.get("email")},
            "state": restrictions[0]["state"] if restrictions else ("banned" if _auth_ban_active(user) else "active"),
            "restriction": restrictions[0] if restrictions else None,
            "security_events": events, "ai_usage": usage, "support_requests": support,
            "history": history}


@app.patch("/api/admin/users/{target_id}/restriction")
async def admin_set_restriction(target_id: UUID, body: RestrictionUpdate,
                                admin: AuthenticatedUser = Depends(require_admin)):
    user_id = str(target_id)
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="You cannot restrict your own account.")
    if await is_admin(user_id):
        raise HTTPException(status_code=400, detail="Administrator accounts cannot be restricted here.")
    user = await request_admin("GET", f"/auth/v1/admin/users/{user_id}")
    if isinstance(user, dict) and isinstance(user.get("user"), dict):
        user = user["user"]
    if not isinstance(user, dict) or not user.get("id"):
        raise HTTPException(status_code=404, detail="User not found.")
    rows = await table_rows("account_restrictions", params={"select": "state,reason", "user_id": f"eq.{user_id}", "limit": "1"})
    previous_state = rows[0]["state"] if rows else ("banned" if _auth_ban_active(user) else "active")
    if body.state == previous_state:
        raise HTTPException(status_code=409, detail="This account already has that state.")
    if previous_state == "banned" and body.state == "locked":
        raise HTTPException(status_code=409, detail="Unban the account before locking it.")
    if body.state == "banned" and (not body.evidence_type or not body.evidence_id or len(body.evidence_note.strip()) < 10):
        raise HTTPException(status_code=422, detail="A ban requires a linked evidence record and an explanation.")
    if body.state == "banned" and not body.immediate_ban:
        recent = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()
        warnings = await table_rows("account_action_history", params={"select": "id", "user_id": f"eq.{user_id}",
                                                                "action": "eq.warn", "created_at": f"gte.{recent}", "limit": "1"})
        if not warnings:
            raise HTTPException(status_code=422, detail="Warn this account first, or mark the ban as urgent for serious misuse.")
    if body.evidence_type or body.evidence_id:
        if not body.evidence_type or not body.evidence_id:
            raise HTTPException(status_code=422, detail="Choose a complete evidence record.")
        table = {"security_event": "security_events", "ai_usage": "ai_usage_events"}[body.evidence_type]
        evidence = await table_rows(table, params={"select": "id,user_id", "id": f"eq.{body.evidence_id}", "limit": "1"})
        linked = evidence and evidence[0].get("user_id") == user_id
        if not linked:
            raise HTTPException(status_code=422, detail="That evidence record does not belong to this account.")
    action = ("unban" if previous_state == "banned" else "unlock") if body.state == "active" else ("ban" if body.state == "banned" else "lock")
    auth_will_change = body.state == "banned" or previous_state == "banned" or (body.state == "active" and _auth_ban_active(user))
    if auth_will_change:
        await request_admin("PUT", f"/auth/v1/admin/users/{user_id}", body={
            "ban_duration": "876000h" if body.state == "banned" else "none",
        })
    try:
        if body.state == "active":
            await request_admin("DELETE", "/rest/v1/account_restrictions", params={"user_id": f"eq.{user_id}"})
        else:
            await request_admin("POST", "/rest/v1/account_restrictions", body={
                "user_id": user_id, "state": body.state, "reason": body.reason.strip(),
                "updated_by": admin.id, "updated_at": datetime.now(timezone.utc).isoformat(),
            }, prefer="resolution=merge-duplicates,return=minimal")
        await request_admin("POST", "/rest/v1/account_action_history", body={
            "user_id": user_id, "actor_user_id": admin.id, "action": action,
            "reason": body.reason.strip(), "evidence_note": body.evidence_note.strip(),
            "evidence_type": body.evidence_type, "evidence_id": str(body.evidence_id) if body.evidence_id else None,
        }, prefer="return=minimal")
    except HTTPException:
        # Restore Auth and application access if recording the decision failed.
        if auth_will_change:
            await request_admin("PUT", f"/auth/v1/admin/users/{user_id}", body={
                "ban_duration": "876000h" if _auth_ban_active(user) else "none",
            })
        if previous_state == "active":
            await request_admin("DELETE", "/rest/v1/account_restrictions", params={"user_id": f"eq.{user_id}"})
        else:
            await request_admin("POST", "/rest/v1/account_restrictions", body={
                "user_id": user_id, "state": previous_state,
                "reason": rows[0].get("reason", "Restored after failed action") if rows else "Restored after failed action",
                "updated_by": admin.id,
            }, prefer="resolution=merge-duplicates,return=minimal")
        raise
    try:
        await audit(admin.id, f"user_{action}", "user", user_id, {
            "previous": {"state": previous_state}, "state": body.state,
            "reason": body.reason.strip(), "evidence_type": body.evidence_type,
            "evidence_id": str(body.evidence_id) if body.evidence_id else None,
        })
    except HTTPException:
        # The dedicated account history above is the required decision record.
        pass
    return {"ok": True, "state": body.state}


@app.post("/api/admin/users/{target_id}/warning", status_code=201)
async def admin_warn_user(target_id: UUID, body: WarningCreate, admin: AuthenticatedUser = Depends(require_admin)):
    user_id = str(target_id)
    if user_id == admin.id or await is_admin(user_id):
        raise HTTPException(status_code=400, detail="Administrator accounts cannot be warned here.")
    user = await request_admin("GET", f"/auth/v1/admin/users/{user_id}")
    if isinstance(user, dict) and isinstance(user.get("user"), dict):
        user = user["user"]
    if not isinstance(user, dict) or not user.get("id"):
        raise HTTPException(status_code=404, detail="User not found.")
    table = {"security_event": "security_events", "ai_usage": "ai_usage_events"}[body.evidence_type]
    evidence = await table_rows(table, params={"select": "id,user_id", "id": f"eq.{body.evidence_id}", "limit": "1"})
    if not evidence or evidence[0].get("user_id") != user_id:
        raise HTTPException(status_code=422, detail="That evidence record does not belong to this account.")
    await request_admin("POST", "/rest/v1/account_action_history", body={
        "user_id": user_id, "actor_user_id": admin.id, "action": "warn", "reason": body.reason.strip(),
        "evidence_note": body.evidence_note.strip(), "evidence_type": body.evidence_type,
        "evidence_id": str(body.evidence_id),
    }, prefer="return=minimal")
    await audit(admin.id, "user_warn", "user", user_id, {"reason": body.reason.strip(), "evidence_type": body.evidence_type, "evidence_id": str(body.evidence_id)})
    return {"ok": True}


@app.get("/api/account/warnings")
async def my_warnings(user: AuthenticatedUser = Depends(require_authenticated_user)):
    return await table_rows("account_action_history", params={
        "select": "id,reason,created_at", "user_id": f"eq.{user.id}", "action": "eq.warn",
        "order": "created_at.desc", "limit": "10",
    })


@app.post("/api/account/secure", status_code=201)
async def secure_my_account(body: SelfLock, user: AuthenticatedUser = Depends(require_authenticated_user)):
    if await account_state(user.id) != "active":
        raise HTTPException(status_code=409, detail="This account is already restricted.")
    if await is_admin(user.id):
        raise HTTPException(status_code=400, detail="Use the administrator recovery process for this account.")
    await request_admin("POST", "/rest/v1/account_restrictions", body={
        "user_id": user.id, "state": "locked", "reason": "Account holder reported possible compromise: " + body.reason.strip(),
    }, prefer="return=minimal")
    await request_admin("POST", "/rest/v1/account_action_history", body={
        "user_id": user.id, "actor_user_id": user.id, "action": "self_lock", "reason": body.reason.strip(),
    }, prefer="return=minimal")
    await log_security_event(user.id, "account_self_locked", "account")
    return {"ok": True}


def _validated_claims(request: Request) -> dict:
    try:
        token = request.headers["authorization"].split(" ", 1)[1]
        payload = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (KeyError, IndexError, ValueError, TypeError):
        raise HTTPException(status_code=401, detail="A valid session is required.") from None


@app.post("/api/account/recovery-requests", status_code=201)
async def start_account_recovery(body: RecoveryRequest):
    email = body.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    enforce_support_rate_limit(email)
    rows = await request_admin("POST", "/rest/v1/account_recovery_challenges", body={"email": email}, prefer="return=representation")
    return {"challenge_id": rows[0]["id"]}


@app.post("/api/account/recovery-complete")
async def complete_account_recovery(body: RecoveryComplete, request: Request,
                                    user: AuthenticatedUser = Depends(require_authenticated_user)):
    rows = await table_rows("account_recovery_challenges", params={"select": "*", "id": f"eq.{body.challenge_id}", "limit": "1"})
    challenge = rows[0] if rows else None
    if not challenge or challenge.get("used_at") or datetime.fromisoformat(challenge["expires_at"].replace("Z", "+00:00")) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Recovery request expired. Start again.")
    claims = _validated_claims(request)
    if claims.get("sub") != user.id or str(claims.get("email", "")).lower() != challenge["email"]:
        raise HTTPException(status_code=403, detail="Sign in with the email on this account.")
    created = datetime.fromisoformat(challenge["created_at"].replace("Z", "+00:00")).timestamp()
    methods = claims.get("amr") or []
    if not any(item.get("method") in {"magiclink", "otp", "oauth", "oauth_provider/authorization_code"}
               and isinstance(item.get("timestamp"), (int, float)) and item["timestamp"] >= created - 5
               for item in methods if isinstance(item, dict)):
        raise HTTPException(status_code=403, detail="Use a fresh email or Google sign-in before restoring access.")
    if await account_state(user.id) != "locked":
        raise HTTPException(status_code=409, detail="Only locked accounts can use self-service recovery.")
    claimed = await request_admin("PATCH", "/rest/v1/account_recovery_challenges", params={"id": f"eq.{body.challenge_id}", "used_at": "is.null"},
                                  body={"used_at": datetime.now(timezone.utc).isoformat()}, prefer="return=representation")
    if not claimed:
        raise HTTPException(status_code=409, detail="This recovery link has already been used.")
    await request_admin("DELETE", "/rest/v1/account_restrictions", params={"user_id": f"eq.{user.id}", "state": "eq.locked"})
    await request_admin("POST", "/rest/v1/account_action_history", body={
        "user_id": user.id, "actor_user_id": user.id, "action": "self_unlock",
        "reason": "Account holder verified access to the registered email through a fresh sign-in link.",
    }, prefer="return=minimal")
    await log_security_event(user.id, "account_self_unlocked", "account")
    return {"ok": True}


TABLE_FIELDS = {
    "support_requests": ("subject message contact_email category priority status", "created_at"),
    "admin_audit_rows": ("action actor_email target_type target_label", "created_at"),
    "admin_usage_rows": ("user_email feature model status", "duration_ms created_at input_tokens output_tokens estimated_usd reserved_usd"),
    "admin_daily_usage": ("user_email", "requests starts input_tokens output_tokens estimated_usd reserved_usd"),
}


async def admin_page(table: str, page: int, query: TableQuery):
    filters = query.filters(table)
    size = query.size or 15
    text_fields, other_fields = TABLE_FIELDS[table]
    daily = table == "admin_daily_usage"
    order = query.order(text_fields.split() + other_fields.split(),
                        "requests.desc" if daily else "created_at.desc",
                        "user_id.asc" if daily else "id.desc")
    if query.search:
        # Quote each PostgREST value so punctuation remains part of the search.
        value = query.search.replace(chr(92), chr(92)*2).replace('"', chr(92)+'"')
        filters["or"] = "(" + ",".join(f'{key}.ilike."*{value}*"' for key in text_fields.split()) + ")"
    rows, pagination = await counted_page(table, {"select": "*", "order": order, **filters}, page, size)
    return {"rows": rows, **pagination}


@app.get("/api/admin/support-requests")
async def admin_support_requests(page: int = 1, query: TableQuery = Depends(), _admin: AuthenticatedUser = Depends(require_admin)):
    return await admin_page("support_requests", page, query)


@app.patch("/api/admin/support-requests/{request_id}")
async def admin_update_support(request_id: UUID, body: SupportUpdate, admin: AuthenticatedUser = Depends(require_admin)):
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Provide a status, priority, or admin note to update.")
    request_id = str(request_id)
    rows = await table_rows("support_requests", params={
        "select": "priority,status", "id": f"eq.{request_id}", "limit": "1",
    })
    if not rows:
        raise HTTPException(404, "Support ticket not found.")
    details = {key: value for key, value in changes.items() if key in ("status", "priority")}
    previous = {key: rows[0][key] for key in details}
    params = {"id": f"eq.{request_id}", **{key: f"eq.{value}" for key, value in previous.items()}}
    changes["updated_at"] = datetime.now(timezone.utc).isoformat()
    result = await request_admin("PATCH", "/rest/v1/support_requests", params=params,
                                 body=changes, prefer="return=representation")
    if not result:
        raise HTTPException(409, "Ticket changed. Refresh and try again.")
    _support_changed(request_id, public="status" in changes)
    await audit(admin.id, "support_request_updated", "support_request", request_id, {
        **details, "previous": previous, "notes_updated": "admin_notes" in changes,
    })
    return result


@app.get("/api/admin/support-requests/{request_id}/messages")
async def admin_support_messages(request_id: UUID, _admin: AuthenticatedUser = Depends(require_admin)):
    messages = await table_rows("support_messages", params={"select": "id,sender,message,created_at", "request_id": f"eq.{request_id}", "order": "created_at.asc"})
    return reminders.with_receipts(str(request_id), messages)


@app.post("/api/admin/support-requests/{request_id}/messages", status_code=201)
async def admin_reply_support(request_id: UUID, body: AdminTicketMessage,
                              admin: AuthenticatedUser = Depends(require_admin)):
    rows = await table_rows("support_requests", params={"select": "id,status,contact_email", "id": f"eq.{request_id}", "limit": "1"})
    if not rows:
        raise HTTPException(status_code=404, detail="Support ticket not found.")
    if rows[0]["status"] == "closed":
        raise HTTPException(status_code=409, detail="Reopen this ticket before replying.")
    saved = await request_admin("POST", "/rest/v1/support_messages", body={
        "request_id": str(request_id), "sender": "admin", "message": body.message.strip(),
    }, prefer="return=representation")
    if rows[0].get("contact_email"):
        reminders.record(str(request_id), saved[0]["created_at"], unread=True)
    await request_admin("PATCH", "/rest/v1/support_requests", params={"id": f"eq.{request_id}"},
                        body={"status": "in_progress", "updated_at": datetime.now(timezone.utc).isoformat()}, prefer="return=minimal")
    _support_changed(str(request_id))
    await audit(admin.id, "support_reply", "support_request", str(request_id), {
        "previous": {"status": rows[0]["status"]}, "status": "in_progress",
    })
    return {"ok": True}


@app.get("/api/admin/features")
async def admin_features(_admin: AuthenticatedUser = Depends(require_admin)):
    return await table_rows("feature_flags", params={"select": "*", "order": "flag_key.asc"})


@app.patch("/api/admin/features/{flag_key}")
async def admin_set_feature(flag_key: str, body: EnabledUpdate, admin: AuthenticatedUser = Depends(require_admin)):
    flags = await table_rows("feature_flags", params={"select": "enabled", "flag_key": f"eq.{flag_key}"})
    if not flags:
        raise HTTPException(404, "Feature flag not found.")
    result = await request_admin("PATCH", "/rest/v1/feature_flags", params={"flag_key": f"eq.{flag_key}"},
                                 body={"enabled": body.enabled, "updated_by": admin.id, "updated_at": "now()"}, prefer="return=representation")
    if not result:
        raise HTTPException(status_code=404, detail="Feature flag not found.")
    await audit(admin.id, "feature_flag_changed", "feature_flag", flag_key, {"enabled": body.enabled, "previous": {"enabled": flags[0]["enabled"]}})
    invalidate_runtime_controls()
    return result[0]


@app.get("/api/admin/settings")
async def admin_settings(_admin: AuthenticatedUser = Depends(require_admin)):
    return await table_rows("service_settings", params={"select": "*", "order": "setting_key.asc"})


@app.patch("/api/admin/settings")
async def admin_update_settings(body: ServiceSettingUpdate, admin: AuthenticatedUser = Depends(require_admin)):
    values = body.model_dump(exclude_none=True)
    if not values:
        raise HTTPException(status_code=422, detail="Provide a setting to update.")
    settings = await table_rows("service_settings", params={"select": "setting_key,value"})
    previous = {row["setting_key"]: row["value"] for row in settings if row["setting_key"] in values}
    updated = []
    for key, value in values.items():
        row = await request_admin("PATCH", "/rest/v1/service_settings", params={"setting_key": f"eq.{key}"},
                                  body={"value": value, "updated_by": admin.id, "updated_at": datetime.now(timezone.utc).isoformat()}, prefer="return=representation")
        if not row:
            raise HTTPException(503, "Setting missing. Apply the database migrations first.")
        updated.extend(row)
    await audit(admin.id, "service_settings_changed", "service_settings", "", {**values, "previous": previous})
    invalidate_runtime_controls()
    return updated


@app.get("/api/admin/usage")
async def admin_usage(page: int = 1, daily: bool = False, query: TableQuery = Depends(), _admin: AuthenticatedUser = Depends(require_admin)):
    result = (await admin_page("admin_daily_usage", page, query) if daily
              else await admin_page("admin_usage_rows", page, query))
    totals = await table_rows("admin_daily_totals")
    settings = await table_rows("service_settings", params={"setting_key": "eq.ai_controls"})
    return {**result, "daily": daily, "totals": totals[0], "controls": settings[0]["value"]}


@app.get("/api/admin/audit")
async def admin_audit(page: int = 1, query: TableQuery = Depends(), _admin: AuthenticatedUser = Depends(require_admin)):
    result = await admin_page("admin_audit_rows", page, query)
    # Resolve historical references in one query without exposing messages or private notes.
    tickets = [row for row in result["rows"] if row.get("target_type") == "support_request"]
    ids = {row["target_label"] for row in tickets
           if re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", row.get("target_label") or "")}
    if ids:
        rows = await table_rows("support_requests", params={
            "select": "id,subject,contact_email", "id": f"in.({','.join(ids)})",
        })
        by_id = {row["id"]: row for row in rows}
        for entry in tickets:
            entry["ticket"] = by_id.get(entry.get("target_label"))
    return result
