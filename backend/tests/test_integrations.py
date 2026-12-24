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
            patch("backend.main.request_admin", return_value={"id": "event"}) as save,
            TestClient(app) as client,
        ):
            result = client.post("/api/interviews/turn", json={
                "role": "Developer", "company": "Example", "question_number": 0,
            })
            self.assertEqual(result.json(), turn)
            reserve, settle = save.await_args_list
            self.assertEqual(reserve.args, ("POST", "/rest/v1/rpc/reserve_interview"))
            self.assertTrue(reserve.kwargs["body"]["is_start"])
            self.assertEqual(settle.kwargs["params"], {"id": "eq.event"})
            row = settle.kwargs["body"]
            self.assertEqual(row["status"], "success")
            self.assertEqual((row["model"], row["input_tokens"], row["output_tokens"]),
                             ("example-model", 123, 45))

    def test_daily_limits_prevent_provider_call(self):
        with (
            patch.dict(os.environ, OPENAI_API_KEY="test"),
            patch.dict(app.dependency_overrides, {
                require_authenticated_user: lambda: AuthenticatedUser(id="test-user")
            }),
            patch("backend.security.account_state", return_value="active"),
            patch("backend.security.runtime_controls", return_value=({}, {})),
            patch("backend.main.runtime_controls", return_value=({}, {})),
            patch("backend.main.enforce_interview_rate_limit"),
            patch("backend.main.generate_interview_turn") as generate,
            patch("backend.main.request_admin") as reserve,
            TestClient(app) as client,
        ):
            for reason in ("budget", "requests", "starts", None):
                reserve.return_value = {"limit": reason}
                response = client.post("/api/interviews/turn", json={
                    "role": "Developer", "company": "Example", "question_number": 0,
                })
                self.assertEqual(response.status_code, 429 if reason else 503)
            generate.assert_not_awaited()

    def test_user_state_filter_before_pagination(self):
        users = [{"id": str(i), "email_confirmed_at": "confirmed" if i else None} for i in range(101)]
        users[2]["banned_until"] = "2999-01-01T00:00:00Z"
        restrictions = [{"user_id": "1", "state": "locked"}, {"user_id": "100", "state": "locked"}]

        async def records(path, params, page, size, body):
            return users[(page-1)*size:page*size], {"has_more": page == 1}

        with (
            patch.dict(app.dependency_overrides, {require_admin: lambda: AuthenticatedUser(id="admin")}),
            patch("backend.main.counted_page", side_effect=records),
            patch("backend.main.table_rows", return_value=restrictions),
            TestClient(app) as client,
        ):
            for state, count in (("active", 97), ("unconfirmed", 1), ("locked", 2), ("banned", 1)):
                result = client.get("/api/admin/users", params={"state": state, "per_page": 1, "page": 2}).json()
                self.assertEqual(result["total"], count)
                if state == "locked":
                    self.assertEqual(result["users"][0]["id"], "100")
            self.assertEqual(client.get("/api/admin/users?state=unknown").status_code, 422)

    def test_audit_ticket_lookup_and_safe_changes(self):
        ticket_id = "11111111-1111-4111-8111-111111111111"
        entry = {"target_type": "support_request", "target_label": ticket_id}
        ticket = {"id": ticket_id, "subject": "Help", "contact_email": "person@example.com"}
        with (
            patch.dict(app.dependency_overrides, {require_admin: lambda: AuthenticatedUser(id="admin")}),
            patch("backend.main.admin_page", return_value={"rows": [entry]}),
            patch("backend.main.table_rows", side_effect=[[ticket], [{"status": "open", "priority": "low"}]]) as rows,
            patch("backend.main.request_admin", return_value=[{"status": "resolved"}]),
            patch("backend.main.audit") as audit,
            patch("backend.main._support_changed"),
            TestClient(app) as client,
        ):
            result = client.get("/api/admin/audit").json()
            self.assertEqual(result["rows"][0]["ticket"], ticket)
            self.assertEqual(rows.await_args.kwargs["params"]["select"], "id,subject,contact_email")
            response = client.patch(f"/api/admin/support-requests/{ticket_id}",
                                    json={"status": "resolved", "admin_notes": "Private note"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(audit.await_args.args[-1], {
                "previous": {"status": "open"}, "status": "resolved", "notes_updated": True,
            })

    def test_admin_pages_and_pricing_validation(self):
        with (
            patch.dict(app.dependency_overrides, {require_admin: lambda: AuthenticatedUser(id="admin")}),
            patch("backend.main.request_admin", return_value=([{"id": i} for i in range(15)], 250)) as rows,
            TestClient(app) as client,
        ):
            for path in ("audit", "support-requests"):
                result = client.get(f"/api/admin/{path}?page=16").json()
                self.assertEqual(len(result["rows"]), 15)
                self.assertTrue(result["has_more"])
                self.assertEqual(rows.await_args.kwargs["params"]["offset"], 225)
            invalid = {"starts": 2, "requests": 12, "input_rate": 0, "output_rate": 0, "budget": 5}
            self.assertEqual(client.patch("/api/admin/settings", json={"ai_controls": invalid}).status_code, 422)
            self.assertEqual(rows.await_count, 2)
            self.assertEqual(result["total"], 250)
            self.assertEqual(result["pages"], 17)
            response = client.get("/api/admin/support-requests", params={
                "category": "appeal", "priority": "high", "status": "open",
                "start_at": "2026-12-01T00:00:00Z", "end_before": "2026-12-02T00:00:00Z",
            })
            self.assertEqual(response.status_code, 200)
            params = rows.await_args.kwargs["params"]
            self.assertEqual(params["category"], "eq.appeal")
            self.assertEqual(params["status"], "eq.open")
            self.assertEqual(params["priority"], "eq.high")
            self.assertEqual(params["created_at"], ["gte.2026-12-01T00:00:00+00:00", "lt.2026-12-02T00:00:00+00:00"])
            self.assertEqual(rows.await_args.kwargs["prefer"], "count=exact")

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
