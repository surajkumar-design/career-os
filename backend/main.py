import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

if __package__:
    from .matching import MatchReport, MatchRequest, analyze_match
    from .interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn
    from .resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from .resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from .security import AuthenticatedUser, enforce_interview_rate_limit, require_authenticated_user
else:
    from matching import MatchReport, MatchRequest, analyze_match
    from interviews import InterviewTurnRequest, InterviewTurnResponse, generate_interview_turn
    from resume_readability import ReadabilityReport, ReadabilityRequest, analyze_readability
    from resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
    from security import AuthenticatedUser, enforce_interview_rate_limit, require_authenticated_user


load_dotenv(Path(__file__).resolve().with_name(".env"), override=False)

app = FastAPI(title="Career OS API")
origins = os.getenv(
    "CAREER_OS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.get("/health")
def health():
    return {"status": True, "message": "API Working"}


@app.post("/api/matches/analyze", response_model=MatchReport)
def analyze(
    request: MatchRequest,
    _user: AuthenticatedUser = Depends(require_authenticated_user),
) -> MatchReport:
    resume = request.resume_text.strip()
    description = request.job_description.strip()
    if len(resume) < 20 or len(description) < 20:
        raise HTTPException(status_code=422, detail="Both texts need at least 20 nonblank characters.")
    return analyze_match(resume, description)


@app.post("/api/resumes/extract")
def extract_resume_text(
    file: UploadFile = File(...),
    _user: AuthenticatedUser = Depends(require_authenticated_user),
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
    _user: AuthenticatedUser = Depends(require_authenticated_user),
) -> ReadabilityReport:
    return analyze_readability(request.resume_text)


@app.post("/api/interviews/turn", response_model=InterviewTurnResponse)
async def interview_turn(
    request: InterviewTurnRequest,
    user: AuthenticatedUser = Depends(require_authenticated_user),
) -> InterviewTurnResponse:
    enforce_interview_rate_limit(user.id)
    return await generate_interview_turn(request)
