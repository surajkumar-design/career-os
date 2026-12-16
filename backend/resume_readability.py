"""Practical text checks for resume readability."""

import re

from pydantic import BaseModel, Field


class ReadabilityRequest(BaseModel):
    resume_text: str = Field(min_length=20, max_length=60000)


class ReadabilityFinding(BaseModel):
    id: str
    title: str
    status: str
    detail: str
    suggestion: str


class ReadabilityReport(BaseModel):
    passed_checks: int
    total_checks: int
    findings: list[ReadabilityFinding]


def _finding(identifier, title, passed, detail, suggestion):
    return ReadabilityFinding(
        id=identifier,
        title=title,
        status="found" if passed else "review",
        detail=detail,
        suggestion=suggestion,
    )


def analyze_readability(resume_text: str) -> ReadabilityReport:
    text = resume_text.strip()
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    headings = {
        re.sub(r"[^a-z ]", "", line.lower()).strip()
        for line in lines
        if len(line) <= 60
    }
    lower = text.lower()

    email_found = bool(re.search(r"\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b", text, re.I))
    phone_found = bool(re.search(r"(?:\+?\d[\d ().-]{7,}\d)", text))
    contact_found = email_found and phone_found
    experience_found = any(term in headings for term in (
        "experience", "work experience", "employment", "professional experience",
    ))
    education_found = any(term in headings for term in ("education", "academic background"))
    skills_found = any(term in headings for term in ("skills", "technical skills", "core skills"))
    bullet_lines = sum(bool(re.match(r"^[•●▪◦*-]\s+", line)) for line in lines)
    bullets_found = bullet_lines >= 2
    number_found = bool(re.search(
        r"\b\d+(?:\.\d+)?\s?(?:%|percent|users|customers|clients|projects|hours|days|weeks|months|years|x|k|m|million|billion)\b",
        lower,
    ))

    findings = [
        _finding(
            "contact", "Contact details", contact_found,
            "Email and phone number detected." if contact_found else "A clearly labeled email and phone number were not both detected.",
            "Add your current email and phone number near the top of the resume.",
        ),
        _finding(
            "experience", "Experience section", experience_found,
            "A standard experience heading was detected." if experience_found else "A standard experience heading was not detected.",
            "Use a heading such as Experience or Work Experience.",
        ),
        _finding(
            "education", "Education section", education_found,
            "An education heading was detected." if education_found else "An education heading was not detected.",
            "Add an Education heading when relevant to your background.",
        ),
        _finding(
            "skills", "Skills section", skills_found,
            "A skills heading was detected." if skills_found else "A skills heading was not detected.",
            "Add a clearly labeled Skills section with relevant tools and abilities.",
        ),
        _finding(
            "bullets", "Scannable bullet points", bullets_found,
            f"{bullet_lines} bullet-style lines detected." if bullets_found else "Fewer than two bullet-style lines were detected.",
            "Use simple bullet points to make responsibilities and results easier to scan.",
        ),
        _finding(
            "impact", "Measurable results", number_found,
            "A number with a common result measure was detected." if number_found else "No clear quantified result was detected.",
            "Where accurate, add numbers that show scope or results, such as team size, time saved, or percentage change.",
        ),
    ]
    return ReadabilityReport(
        passed_checks=sum(item.status == "found" for item in findings),
        total_checks=len(findings),
        findings=findings,
    )
