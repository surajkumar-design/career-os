import os

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

if __package__:
    from .matching import MatchReport, MatchRequest, analyze_match
    from .resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
else:
    from matching import MatchReport, MatchRequest, analyze_match
    from resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume


app = FastAPI(title="Career OS API")
origins = os.getenv(
    "CAREER_OS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health():
    return {"status": True, "message": "API Working"}


@app.post("/api/matches/analyze", response_model=MatchReport)
def analyze(request: MatchRequest) -> MatchReport:
    resume = request.resume_text.strip()
    description = request.job_description.strip()
    if len(resume) < 20 or len(description) < 20:
        raise HTTPException(status_code=422, detail="Both texts need at least 20 nonblank characters.")
    return analyze_match(resume, description)


@app.post("/api/resumes/extract")
def extract_resume_text(file: UploadFile = File(...)):
    try:
        data = file.file.read(MAX_FILE_BYTES + 1)
        return {"text": extract_resume(file.filename or "", data)}
    except ResumeExtractionError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    finally:
        file.file.close()
