"""Extract plain text from supported resume files without storing the originals."""

from io import BytesIO
from pathlib import PurePath
from zipfile import ZipFile

from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from pypdf import PdfReader

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_TEXT_LENGTH = 60000
MAX_PDF_PAGES = 100
MAX_DOCX_EXPANDED_BYTES = 30 * 1024 * 1024


class ResumeExtractionError(ValueError):
    """A file cannot be used as a resume."""


def _pdf_text(data: bytes) -> str:
    if not data.startswith(b"%PDF-"):
        raise ResumeExtractionError("This file is not a valid PDF.")
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted:
        raise ResumeExtractionError("Password-protected PDFs are not supported.")
    if len(reader.pages) > MAX_PDF_PAGES:
        raise ResumeExtractionError("PDFs must contain at most 100 pages.")
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def _docx_text(data: bytes) -> str:
    with ZipFile(BytesIO(data)) as archive:
        entries = archive.infolist()
        names = {entry.filename for entry in entries}
        if "[Content_Types].xml" not in names or "word/document.xml" not in names:
            raise ResumeExtractionError("This file is not a valid DOCX document.")
        if len(entries) > 1000 or sum(entry.file_size for entry in entries) > MAX_DOCX_EXPANDED_BYTES:
            raise ResumeExtractionError("The expanded DOCX document is too large.")
        if any(entry.flag_bits & 1 for entry in entries):
            raise ResumeExtractionError("Password-protected DOCX files are not supported.")
    document = Document(BytesIO(data))
    blocks = []
    for item in document.iter_inner_content():
        if isinstance(item, Paragraph):
            blocks.append(item.text)
        elif isinstance(item, Table):
            blocks.extend(" | ".join(cell.text for cell in row.cells) for row in item.rows)
    return "\n".join(blocks)


def extract_resume(filename: str, data: bytes) -> str:
    extension = PurePath(filename).suffix.lower()
    if extension not in {".pdf", ".docx"}:
        raise ResumeExtractionError("Choose a PDF or DOCX file.")
    if not data:
        raise ResumeExtractionError("The selected file is empty.")
    if len(data) > MAX_FILE_BYTES:
        raise ResumeExtractionError("The file must be 5 MB or smaller.")
    try:
        text = _pdf_text(data) if extension == ".pdf" else _docx_text(data)
    except ResumeExtractionError:
        raise
    except Exception as error:
        raise ResumeExtractionError("Could not read this file. Check that it is a valid, unprotected document.") from error
    text = text.replace("\x00", "").strip()
    if len(text) < 20:
        raise ResumeExtractionError("No usable text was found. Scanned PDFs need OCR first, or paste the resume text.")
    if len(text) > MAX_TEXT_LENGTH:
        raise ResumeExtractionError("Extracted text exceeds 60,000 characters. Use a shorter document or paste a relevant section.")
    return text
