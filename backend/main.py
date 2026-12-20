import os
import re
from pathlib import Path
from datetime import datetime, timezone
from time import perf_counter
from typing import Literal
from uuid import UUID

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

if __package__:
    from .matching import MatchReport, MatchRequest, analyze_match
    from .interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn
    from .resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from .resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from .security import AuthenticatedUser, enforce_interview_rate_limit, enforce_support_rate_limit, require_authenticated_user, require_admin, require_product_access
    from .admin_service import audit, is_admin, log_security_event, request_admin, rpc, table_rows, runtime_controls, invalidate_runtime_controls
else:
    from matching import MatchReport, MatchRequest, analyze_match
    from interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn
    from resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from security import AuthenticatedUser, enforce_interview_rate_limit, enforce_support_rate_limit, require_authenticated_user, require_admin, require_product_access
    from admin_service import audit, is_admin, log_security_event, request_admin, rpc, table_rows, runtime_controls, invalidate_runtime_controls


load_dotenv(Path(__file__).resolve().with_name(".env"), override=False)

app = FastAPI(title="Career OS API")
origins = os.getenv(
    "CAREER_OS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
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
        raise
    started = perf_counter()
    try:
        response = await generate_interview_turn(request)
    except HTTPException:
        await _log_ai_usage(user.id, "mock_interviews", "error", round((perf_counter() - started) * 1000))
        raise
    await _log_ai_usage(user.id, "mock_interviews", "success", round((perf_counter() - started) * 1000))
    return response


async def _log_ai_usage(user_id: str, feature: str, status: str, duration_ms: int) -> None:
    try:
        await request_admin("POST", "/rest/v1/ai_usage_events", body={
            "user_id": user_id, "feature": feature, "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            "status": status, "duration_ms": max(0, duration_ms),
        }, prefer="return=minimal")
    except HTTPException:
        pass


class SupportUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved", "closed"] | None = None
    priority: Literal["low", "normal", "high", "urgent"] | None = None
    admin_notes: str | None = Field(default=None, max_length=5000)


class SupportCreate(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    category: Literal["account_access", "appeal", "general"]
    subject: str = Field(min_length=5, max_length=160)
    message: str = Field(min_length=20, max_length=4000)
    website: str = Field(default="", max_length=200)


class RestrictionUpdate(BaseModel):
    state: Literal["active", "locked", "banned"]
    reason: str = Field(min_length=10, max_length=1000)
    evidence_note: str = Field(default="", max_length=3000)
    evidence_type: Literal["security_event", "ai_usage"] | None = None
    evidence_id: UUID | None = None


class EnabledUpdate(BaseModel):
    enabled: bool


class ServiceSettingUpdate(BaseModel):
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
    await request_admin("POST", "/rest/v1/support_requests", body={
        "contact_email": email,
        "category": body.category,
        "subject": subject,
        "message": message,
    }, prefer="return=minimal")
    return {"ok": True}


@app.get("/api/admin/me")
async def admin_me(user: AuthenticatedUser = Depends(require_admin)):
    return {"is_admin": True, "user_id": user.id}


@app.get("/api/admin/overview")
async def admin_overview(_admin: AuthenticatedUser = Depends(require_admin)):
    result = await rpc("admin_overview_counts")
    return result if isinstance(result, dict) else {}


@app.get("/api/admin/users")
async def admin_users(page: int = 1, per_page: int = 25, search: str = "",
                      _admin: AuthenticatedUser = Depends(require_admin)):
    page, per_page = max(page, 1), min(max(per_page, 1), 100)
    result = await request_admin("GET", "/auth/v1/admin/users", params={"page": page, "per_page": per_page})
    users = result.get("users", []) if isinstance(result, dict) else []
    if search.strip():
        term = search.strip().casefold()
        users = [item for item in users if term in str(item.get("email", "")).casefold() or term in str(item.get("id", "")).casefold()]
    user_ids = [item["id"] for item in users if item.get("id")]
    restrictions = await table_rows("account_restrictions", params={
        "select": "user_id,state", "user_id": f"in.({','.join(user_ids)})",
    }) if user_ids else []
    states = {row["user_id"]: row["state"] for row in restrictions}
    return {"users": [{"id": u.get("id"), "email": u.get("email"), "created_at": u.get("created_at"),
                       "last_sign_in_at": u.get("last_sign_in_at"), "banned_until": u.get("banned_until"),
                       "email_confirmed_at": u.get("email_confirmed_at"),
                       "state": states.get(u.get("id"), "banned" if _auth_ban_active(u) else "active")} for u in users], "page": page, "per_page": per_page}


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
    if body.evidence_type or body.evidence_id:
        if not body.evidence_type or not body.evidence_id:
            raise HTTPException(status_code=422, detail="Choose a complete evidence record.")
        table = {"security_event": "security_events", "ai_usage": "ai_usage_events"}[body.evidence_type]
        evidence = await table_rows(table, params={"select": "id,user_id", "id": f"eq.{body.evidence_id}", "limit": "1"})
        linked = evidence and evidence[0].get("user_id") == user_id
        if not linked:
            raise HTTPException(status_code=422, detail="That evidence record does not belong to this account.")
    action = ("unban" if previous_state == "banned" else "unlock") if body.state == "active" else ("ban" if body.state == "banned" else "lock")
    await request_admin("PUT", f"/auth/v1/admin/users/{user_id}", body={
        "ban_duration": "none" if body.state == "active" else "876000h",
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
        await request_admin("PUT", f"/auth/v1/admin/users/{user_id}", body={
            "ban_duration": "none" if previous_state == "active" else "876000h",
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
            "reason": body.reason.strip(), "evidence_type": body.evidence_type,
            "evidence_id": str(body.evidence_id) if body.evidence_id else None,
        })
    except HTTPException:
        # The dedicated account history above is the required decision record.
        pass
    return {"ok": True, "state": body.state}


@app.get("/api/admin/support-requests")
async def admin_support_requests(status: str | None = None, _admin: AuthenticatedUser = Depends(require_admin)):
    params = {"select": "*", "order": "created_at.desc", "limit": "200"}
    if status in {"open", "in_progress", "resolved", "closed"}:
        params["status"] = f"eq.{status}"
    return await table_rows("support_requests", params=params)


@app.patch("/api/admin/support-requests/{request_id}")
async def admin_update_support(request_id: str, body: SupportUpdate, admin: AuthenticatedUser = Depends(require_admin)):
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Provide a status, priority, or admin note to update.")
    changes["updated_at"] = datetime.now(timezone.utc).isoformat()
    result = await request_admin("PATCH", "/rest/v1/support_requests", params={"id": f"eq.{request_id}"}, body=changes, prefer="return=representation")
    await audit(admin.id, "support_request_updated", "support_request", request_id, {k: v for k, v in changes.items() if k not in {"admin_notes", "updated_at"}})
    return result


@app.get("/api/admin/features")
async def admin_features(_admin: AuthenticatedUser = Depends(require_admin)):
    return await table_rows("feature_flags", params={"select": "*", "order": "flag_key.asc"})


@app.patch("/api/admin/features/{flag_key}")
async def admin_set_feature(flag_key: str, body: EnabledUpdate, admin: AuthenticatedUser = Depends(require_admin)):
    result = await request_admin("PATCH", "/rest/v1/feature_flags", params={"flag_key": f"eq.{flag_key}"},
                                 body={"enabled": body.enabled, "updated_by": admin.id, "updated_at": "now()"}, prefer="return=representation")
    if not result:
        raise HTTPException(status_code=404, detail="Feature flag not found.")
    await audit(admin.id, "feature_flag_changed", "feature_flag", flag_key, {"enabled": body.enabled})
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
    updated = []
    for key, value in values.items():
        row = await request_admin("PATCH", "/rest/v1/service_settings", params={"setting_key": f"eq.{key}"},
                                  body={"value": value, "updated_by": admin.id, "updated_at": datetime.now(timezone.utc).isoformat()}, prefer="return=representation")
        if row:
            updated.extend(row)
    await audit(admin.id, "service_settings_changed", "service_settings", "", values)
    invalidate_runtime_controls()
    return updated


@app.get("/api/admin/usage")
async def admin_usage(_admin: AuthenticatedUser = Depends(require_admin)):
    return await table_rows("ai_usage_events", params={"select": "*", "order": "created_at.desc", "limit": "200"})


@app.get("/api/admin/audit")
async def admin_audit(_admin: AuthenticatedUser = Depends(require_admin)):
    return await table_rows("admin_audit_logs", params={"select": "*", "order": "created_at.desc", "limit": "200"})
