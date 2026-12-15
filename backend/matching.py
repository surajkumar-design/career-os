"""Deterministic skill mentions and source excerpts for resume comparisons."""

import re
from typing import Literal

from pydantic import BaseModel, Field


# Aliases are deliberately explicit so that Java does not match JavaScript.
SKILLS = {
    "Python": ("python",),
    "JavaScript": ("javascript", "ecmascript"),
    "TypeScript": ("typescript",),
    "Java": ("java",),
    "C++": ("c++",),
    "C#": ("c#",),
    "Go": ("golang",),
    "Rust": ("rust",),
    "Ruby": ("ruby",),
    "PHP": ("php",),
    "Swift": ("swift",),
    "Kotlin": ("kotlin",),
    "SQL": ("sql",),
    "PostgreSQL": ("postgresql", "postgres"),
    "MySQL": ("mysql",),
    "MongoDB": ("mongodb",),
    "Redis": ("redis",),
    "React": ("react", "react.js", "reactjs"),
    "Angular": ("angular",),
    "Vue": ("vue", "vue.js", "vuejs"),
    "Next.js": ("next.js", "nextjs"),
    "Node.js": ("node.js", "nodejs"),
    "Express": ("express.js", "expressjs"),
    "FastAPI": ("fastapi",),
    "Django": ("django",),
    "Flask": ("flask",),
    "Spring Boot": ("spring boot",),
    ".NET": (".net", "dotnet"),
    "HTML": ("html", "html5"),
    "CSS": ("css", "css3"),
    "GraphQL": ("graphql",),
    "REST APIs": ("rest api", "rest apis", "restful api", "restful apis"),
    "Docker": ("docker",),
    "Kubernetes": ("kubernetes", "k8s"),
    "Terraform": ("terraform",),
    "AWS": ("aws", "amazon web services"),
    "Azure": ("azure",),
    "Google Cloud": ("google cloud", "gcp"),
    "Git": ("git",),
    "CI/CD": ("ci/cd", "continuous integration"),
    "Linux": ("linux",),
    "Kafka": ("kafka",),
    "Spark": ("apache spark", "pyspark"),
    "Snowflake": ("snowflake",),
    "Databricks": ("databricks",),
    "Pandas": ("pandas",),
    "NumPy": ("numpy",),
    "TensorFlow": ("tensorflow",),
    "PyTorch": ("pytorch",),
    "Machine learning": ("machine learning",),
    "Power BI": ("power bi",),
    "Tableau": ("tableau",),
    "Excel": ("excel",),
    "Figma": ("figma",),
    "Accessibility": ("accessibility", "wcag"),
    "Agile": ("agile",),
    "Scrum": ("scrum",),
    "Jira": ("jira",),
    "Selenium": ("selenium",),
    "Playwright": ("playwright",),
    "Jest": ("jest",),
    "Pytest": ("pytest",),
}


class MatchRequest(BaseModel):
    resume_text: str = Field(min_length=20, max_length=60000)
    job_description: str = Field(min_length=20, max_length=60000)


class SkillEvidence(BaseModel):
    skill: str
    status: Literal["found", "not_found"]
    job_excerpt: str
    resume_excerpt: str | None


class MatchReport(BaseModel):
    version: int = 1
    coverage_percent: int | None
    found_count: int
    skill_count: int
    skills: list[SkillEvidence]


def _pattern(aliases: tuple[str, ...]) -> re.Pattern:
    alternatives = "|".join(re.escape(alias) for alias in sorted(aliases, key=len, reverse=True))
    return re.compile(r"(?<![\w+#])(?:" + alternatives + r")(?![\w+#])", re.IGNORECASE)


PATTERNS = {skill: _pattern(aliases) for skill, aliases in SKILLS.items()}


def _excerpt(text: str, pattern: re.Pattern) -> str | None:
    for line in text.splitlines():
        match = pattern.search(line)
        if match:
            line = line.strip()
            if len(line) <= 240:
                return line
            match = pattern.search(line)
            start = max(0, match.start() - 90)
            end = min(len(line), match.end() + 120)
            return ("…" if start else "") + line[start:end] + ("…" if end < len(line) else "")
    return None


def analyze_match(resume_text: str, job_description: str) -> MatchReport:
    skills = []
    for skill, pattern in PATTERNS.items():
        job_excerpt = _excerpt(job_description, pattern)
        if job_excerpt is None:
            continue
        resume_excerpt = _excerpt(resume_text, pattern)
        skills.append(SkillEvidence(
            skill=skill,
            status="found" if resume_excerpt else "not_found",
            job_excerpt=job_excerpt,
            resume_excerpt=resume_excerpt,
        ))
    found = sum(item.status == "found" for item in skills)
    return MatchReport(
        coverage_percent=round(100 * found / len(skills)) if skills else None,
        found_count=found,
        skill_count=len(skills),
        skills=skills,
    )
