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
    suggestion: str = ""
    example: str = ""
    line_number: int | None = None
    excerpt: str = ""


class ReadabilityReport(BaseModel):
    passed_checks: int
    total_checks: int
    findings: list[ReadabilityFinding]


def analyze_readability(resume_text: str) -> ReadabilityReport:
    lines = [(i, line.strip()) for i, line in enumerate(resume_text.splitlines(), 1) if line.strip()]
    findings = []

    def check(key, title, passed, success, issue, fix, example, evidence=None):
        number, excerpt = evidence if evidence and not passed else (None, "")
        findings.append(ReadabilityFinding(
            id=key, title=title, status="found" if passed else "review",
            detail=success if passed else issue, suggestion="" if passed else fix,
            example="" if passed else example, line_number=number, excerpt=excerpt[:220],
        ))

    email = re.search(r"\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b", resume_text, re.I)
    phone = any(
        9 <= len(re.sub(r"\D", "", number)) <= 15
        for number in re.findall(r"\+?\d[\d ().-]{7,}\d", resume_text)
    )
    missing = [name for name, present in (("email address", email), ("phone number", phone)) if not present]
    contact = " and ".join(missing)
    check("contact", "Contact details", not missing, "Email and phone number detected.",
          f"Could not identify your {contact}.",
          f"Put your {contact} in plain text under your name. Check for missing characters after PDF extraction.",
          " | ".join(value for value, present in (("name@example.com", email), ("+91 98765 43210", phone)) if not present))

    headings = {re.sub(r"[^a-z ]", "", line.lower()).strip() for _, line in lines if len(line) <= 60}
    sections = [
        ("experience", ("experience", "work experience", "employment", "professional experience"),
         r"work history|employment history|career history|my experience", "above your roles and dates",
         "Work Experience\nSoftware Engineer · Example Company · 2023–2025"),
        ("education", ("education", "academic background"), r"academics|qualifications|educational qualifications",
         "above your degree or relevant training", "Education\nB.Tech in Computer Science · Example University"),
        ("skills", ("skills", "technical skills", "core skills"), r"tech stack|technologies|expertise|toolkit",
         "above the tools and languages you use", "Skills\nPython, SQL, Git"),
    ]
    for key, labels, variants, placement, example in sections:
        name = key.title()
        hint = next((row for row in lines if re.match(
            rf"^(?:{'|'.join(labels)}|{variants})(?:\s*[:|–-]|$)", row[1], re.I)), None)
        check(key, name + " section", bool(headings.intersection(labels)),
              f"A standard {key} heading was detected.",
              f"No standalone {name} heading was recognized.",
              f"Use “{name}” on its own line {placement}, if applicable.", example, hint)

    # PDFs can separate list markers from their text, or omit the space after a glyph.
    marker = r"[•●▪◦‣⁃∙·○◆◇■□➢➤►✓✔❖\uf0b7\uf0a7\uf0d8\uf076\uf0fc\x95]|[-*–—](?=\s|[A-Za-z]|$)"
    bullet = re.compile(rf"^(?:{marker})\s*")
    count = 0
    for i, (_, line) in enumerate(lines):
        # Some PDF generators flatten a heading and multiple bullets onto one line.
        count += len(re.findall(r"\s[•●▪◦‣\uf0b7\uf0a7]\s*(?=\w)", line))
        match = bullet.match(line)
        if not match:
            continue
        content = line[match.end():]
        if not content and i + 1 < len(lines) and not bullet.match(lines[i + 1][1]):
            content = lines[i + 1][1]
        if re.search(r"\w", content):
            count += 1
    achievement = next((row for row in lines if re.match(
        r"^(?:[•●▪◦*–—-]\s*)?(?:built|designed|implemented|led|managed|developed|improved|reduced|created|automated|responsible for)\b",
        row[1], re.I)), None)
    check("bullets", "Scannable bullet points", count >= 2, f"{count} bullet points detected in the text.",
          "Only 1 bullet point was visible in the text." if count else "Could not verify bullets in the extracted text. Some PDFs omit list symbols during extraction.",
          "Check Experience and Projects in the resume text above. If the symbols disappeared, add a hyphen and space before each achievement there and recheck. Your summary can stay a paragraph.",
          "- Built a search API\n- Added tests for empty results")
    measure = re.search(
        r"\b\d+(?:\.\d+)?\s*(?:%|(?:percent|users|customers|clients|projects|hours|days|weeks|months|years|x|k|m|million|billion)\b)",
        resume_text, re.I)
    check("impact", "Measurable results", bool(measure), "A number with a common measure was detected.",
          "No quantified result or measure of scope was detected.",
          "Add a verified result to an achievement. For example, compare the time before and after a change. Never invent a number.",
          "Reduced report generation time from 2 hours to 15 minutes.", achievement)
    return ReadabilityReport(passed_checks=sum(item.status == "found" for item in findings),
                             total_checks=len(findings), findings=findings)
