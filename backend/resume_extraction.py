"""Extract plain text from supported resume files without storing the originals."""

from io import BytesIO
from pathlib import PurePath
from zipfile import ZipFile

from docx import Document
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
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


def _list_formats(document):
    """Resolve Word list IDs and levels, including per-list overrides."""
    if not any(rel.reltype == RT.NUMBERING for rel in document.part.rels.values()):
        return {}
    root = document.part.numbering_part.element
    levels = {}
    for definition in root.xpath("w:abstractNum"):
        levels[definition.get(qn("w:abstractNumId"))] = {
            level.get(qn("w:ilvl")): fmt.get(qn("w:val"))
            for level in definition.findall(qn("w:lvl"))
            if (fmt := level.find(qn("w:numFmt"))) is not None
        }
    formats = {}
    for num in root.xpath("w:num"):
        refs = num.xpath("w:abstractNumId/@w:val")
        mapping = levels.get(refs[0], {}).copy() if refs else {}
        for override in num.xpath("w:lvlOverride"):
            fmt = override.find(qn("w:lvl") + "/" + qn("w:numFmt"))
            if fmt is not None:
                mapping[override.get(qn("w:ilvl"))] = fmt.get(qn("w:val"))
        formats[num.get(qn("w:numId"))] = mapping
    return formats


def _paragraph_text(paragraph, formats):
    text = paragraph.text
    if not text.strip() or text.lstrip().startswith(("•", "●", "▪", "-", "* ")):
        return text
    # Word renders list markers separately from the text runs.
    properties = paragraph._p.xpath("w:pPr/w:numPr")
    style = paragraph.style
    seen = set()
    while style is not None and style.style_id not in seen:
        seen.add(style.style_id)
        properties.extend(style.element.xpath("w:pPr/w:numPr"))
        style = style.base_style
    num = next((p.numId.val for p in properties if p.numId is not None), None)
    level = next((p.ilvl.val for p in properties if p.ilvl is not None), 0)
    if num and formats.get(str(num), {}).get(str(level)) == "bullet":
        return "• " + text.lstrip()
    return text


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
    formats = _list_formats(document)
    blocks = []
    for item in document.iter_inner_content():
        if isinstance(item, Paragraph):
            blocks.append(_paragraph_text(item, formats))
        elif isinstance(item, Table):
            for row in item.rows:
                for cell in row.cells:
                    blocks.extend(_paragraph_text(p, formats) for p in cell.paragraphs)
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
