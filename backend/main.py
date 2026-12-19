import os
from pathlib import Path
from datetime import datetime, timezone
from time import perf_counter
from typing import Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

if __package__:
    from .matching import MatchReport, MatchRequest, analyze_match
    from .interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn
    from .resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from .resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from .security import AuthenticatedUser, enforce_interview_rate_limit, require_authenticated_user, require_admin, require_product_access
    from .admin_service import audit, request_admin, rpc, table_rows, runtime_controls, invalidate_runtime_controls
else:
    from matching import MatchReport, MatchRequest, analyze_match
    from interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn
    from resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from security import AuthenticatedUser, enforce_interview_rate_limit, require_authenticated_user, require_admin, require_product_access
    from admin_service import audit, request_admin, rpc, table_rows, runtime_controls, invalidate_runtime_controls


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
def extract_resume_text(
    file: UploadFile = File(...),
    _user: AuthenticatedUser = Depends(require_product_access("resume_uploads")),
):
    try:
        data = file.file.read(MAX_FILE_BYTES + 1)
        return {"text": extract_resume(file.filename or "", data)}
    except ResumeExtractionError as error:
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
    enforce_interview_rate_limit(user.id, limit if isinstance(limit, int) else 12)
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


class EnabledUpdate(BaseModel):
    enabled: bool


class ServiceSettingUpdate(BaseModel):
    maintenance_mode: bool | None = None
    interview_requests_per_10_minutes: int | None = Field(default=None, ge=1, le=120)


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
    return {"users": [{"id": u.get("id"), "email": u.get("email"), "created_at": u.get("created_at"),
                       "last_sign_in_at": u.get("last_sign_in_at"), "banned_until": u.get("banned_until"),
                       "email_confirmed_at": u.get("email_confirmed_at")} for u in users], "page": page, "per_page": per_page}


@app.patch("/api/admin/users/{target_id}/ban")
async def admin_set_ban(target_id: str, body: EnabledUpdate, admin: AuthenticatedUser = Depends(require_admin)):
    if target_id == admin.id:
        raise HTTPException(status_code=400, detail="You cannot ban your own account.")
    await request_admin("PUT", f"/auth/v1/admin/users/{target_id}", body={"ban_duration": "876000h" if body.enabled else "none"})
    await audit(admin.id, "user_banned" if body.enabled else "user_unbanned", "user", target_id)
    return {"ok": True}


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
