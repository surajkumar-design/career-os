import json
import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from backend.main import app
from backend.notifications import notify_support_reply
from backend.security import AuthenticatedUser, require_admin, require_authenticated_user


class IntegrationTests(unittest.TestCase):
    def test_upload_requires_login(self):
        with patch.dict(os.environ, SUPABASE_URL="https://example.com",
                        SUPABASE_PUBLISHABLE_KEY="test"), TestClient(app) as client:
            response = client.post("/api/resumes/extract", files={"file": ("resume.docx", b"test")})
            self.assertEqual(response.status_code, 401)

    def test_interview_usage(self):
        turn = dict(question="Why this role?", feedback="", complete=False, summary="")
        provider = httpx.Response(200, json={
            "model": "example-model",
            "usage": {"input_tokens": 123, "output_tokens": 45},
            "output": [{"type": "message", "content": [
                {"type": "output_text", "text": json.dumps(turn)}
            ]}],
        })
        with (
            patch.dict(os.environ, OPENAI_API_KEY="test"),
            patch.dict(app.dependency_overrides, {
                require_authenticated_user: lambda: AuthenticatedUser(id="test-user")
            }),
            patch("backend.security.account_state", return_value="active"),
            patch("backend.security.runtime_controls", return_value=({}, {})),
            patch("backend.main.runtime_controls", return_value=({}, {})),
            patch("backend.main.enforce_interview_rate_limit"),
            patch("backend.interviews.httpx.AsyncClient.post", return_value=provider),
            patch("backend.main.request_admin") as save,
            TestClient(app) as client,
        ):
            result = client.post("/api/interviews/turn", json={
                "role": "Developer", "company": "Example", "question_number": 0,
            })
            self.assertEqual(result.json(), turn)
            row = save.await_args.kwargs["body"]
            self.assertEqual((row["model"], row["input_tokens"], row["output_tokens"]),
                             ("example-model", 123, 45))

    def test_reply_notification(self):
        ticket = {"contact_email": "person@example.com", "status": "open"}
        with (
            patch.dict(os.environ, SMTP_HOST="example.com", SMTP_USERNAME="test",
                       SMTP_PASSWORD="test", SMTP_FROM="support@example.com"),
            patch.dict(app.dependency_overrides, {
                require_admin: lambda: AuthenticatedUser(id="admin")
            }),
            patch("backend.main.table_rows", return_value=[ticket]),
            patch("backend.main.request_admin", return_value=[{"created_at": "2026-12-22T00:00:00Z"}]),
            patch("backend.main.reminders.record") as record,
            patch("backend.main.audit"),
            patch("backend.notifications.smtplib.SMTP_SSL") as smtp,
            TestClient(app) as client,
        ):
            response = client.post(
                "/api/admin/support-requests/11111111-1111-1111-1111-111111111111/messages",
                json={"message": "Private reply"},
            )
            self.assertEqual(response.status_code, 201)
            sent = smtp.return_value.__enter__.return_value.send_message
            sent.assert_not_called()
            record.assert_called_once()
            notify_support_reply(ticket["contact_email"], record.call_args.args[0])
            sent.assert_called_once()
            message = sent.call_args.args[0]
            self.assertEqual(message["To"], ticket["contact_email"])
            self.assertEqual(message.get_content_type(), "multipart/alternative")
            for subtype in ("plain", "html"):
                body = message.get_body((subtype,)).get_content()
                self.assertIn("#11111111", body)
                self.assertNotIn("Private reply", body)
                self.assertNotIn("href=", body)
            self.assertIn("Career OS Support", str(message["From"]))
