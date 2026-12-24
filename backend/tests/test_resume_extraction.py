import unittest
from io import BytesIO

from docx import Document
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from backend.resume_extraction import MAX_FILE_BYTES, ResumeExtractionError, extract_resume
from backend.resume_readability import analyze_readability


def make_pdf(text):
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)}),
    })
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 50 700 Td ({text}) Tj ET".encode())
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class ResumeExtractionTests(unittest.TestCase):
    def test_word_list_markers_survive_upload(self):
        doc = Document()
        doc.add_paragraph("Summary\n" + "Experienced software developer " * 5)
        doc.add_paragraph("Experience")
        doc.add_paragraph("Built APIs", style="List Bullet")
        doc.add_paragraph("Projects")
        cell = doc.add_table(rows=1, cols=2).cell(0, 1)
        cell.add_paragraph("Tested services", style="List Bullet 2")
        doc.add_paragraph("Numbered item", style="List Number")
        output = BytesIO()
        doc.save(output)
        text = extract_resume("resume.docx", output.getvalue())
        self.assertIn("• Built APIs", text)
        self.assertIn("• Tested services", text)
        self.assertEqual(text.count("•"), 2)
        self.assertEqual(analyze_readability(text).findings[4].status, "found")

    def test_pdf_bullets(self):
        data = make_pdf(r"Experience) Tj 0 -20 Td (\225Built APIs) Tj 0 -20 Td (\225Tested services")
        text = extract_resume("resume.pdf", data)
        self.assertEqual(analyze_readability(text).findings[4].status, "found", repr(text))

    def test_pdf_text(self):
        text = extract_resume("resume.PDF", make_pdf("Python developer with React experience"))
        self.assertIn("Python developer", text)

    def test_docx_paragraphs_and_tables(self):
        document = Document()
        document.add_paragraph("Software developer with Python experience")
        document.add_table(rows=1, cols=2).rows[0].cells[0].text = "React"
        output = BytesIO()
        document.save(output)
        text = extract_resume("resume.docx", output.getvalue())
        self.assertIn("Python experience", text)
        self.assertIn("React", text)

    def test_invalid_files_are_rejected(self):
        for filename, data in [
            ("resume.txt", b"some text"),
            ("resume.pdf", b"not a PDF"),
            ("resume.docx", b"not a DOCX"),
            ("resume.pdf", b"x" * (MAX_FILE_BYTES + 1)),
            ("resume.docx", b""),
        ]:
            with self.subTest(filename=filename, size=len(data)):
                with self.assertRaises(ResumeExtractionError):
                    extract_resume(filename, data)

    def test_encrypted_and_blank_pdf(self):
        for encrypted in (False, True):
            writer = PdfWriter()
            writer.add_blank_page(width=612, height=792)
            if encrypted:
                writer.encrypt("password")
            output = BytesIO()
            writer.write(output)
            with self.assertRaises(ResumeExtractionError):
                extract_resume("resume.pdf", output.getvalue())

    def test_upload_endpoint(self):
        from fastapi.testclient import TestClient
        from unittest.mock import patch
        from backend.main import app
        from backend.security import AuthenticatedUser, require_authenticated_user

        document = Document()
        document.add_paragraph("Experienced Python and React developer")
        output = BytesIO()
        document.save(output)
        with patch.dict(app.dependency_overrides, {
            require_authenticated_user: lambda: AuthenticatedUser(id="test-user"),
        }), patch("backend.security.account_state", return_value="active"), \
             patch("backend.security.runtime_controls", return_value=({}, {})), \
             patch("backend.main.log_security_event") as event, TestClient(app) as client:
            response = client.post("/api/resumes/extract", files={"file": ("resume.docx", output.getvalue())})
            self.assertEqual(response.status_code, 200)
            self.assertIn("Python and React", response.json()["text"])
            invalid = client.post("/api/resumes/extract", files={"file": ("resume.txt", b"invalid")})
            self.assertEqual(invalid.status_code, 422)
            event.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
