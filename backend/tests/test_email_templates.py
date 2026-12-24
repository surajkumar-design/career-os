import os
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.email_templates import auth_templates
from backend.notifications import notify_interview


class EmailTests(unittest.TestCase):
    def test_auth_templates_keep_actions_and_branding(self):
        folder = Path(__file__).resolve().parents[2] / "supabase" / "templates"
        for name, body in auth_templates().items():
            with self.subTest(template=name):
                self.assertEqual((folder / (name + ".html")).read_text(encoding="utf-8"), body)
                self.assertIn("Your job search workspace", body)
                if name == "reauthentication":
                    self.assertEqual(body.count("{{ .Token }}"), 1)
                elif not name.endswith("_notification"):
                    self.assertIn('href="{{ .ConfirmationURL }}"', body)

    @patch.dict(os.environ, SMTP_FROM="hello@example.com", SMTP_HOST="example.com",
                SMTP_USERNAME="mock", SMTP_PASSWORD="mock")
    @patch("backend.notifications.smtplib.SMTP_SSL")
    def test_reminder_alternatives(self, smtp):
        for minutes, label in [(1440, "24 hours"), (30, "30 minutes")]:
            notify_interview("test@example.com", minutes)
            msg = smtp.return_value.__enter__.return_value.send_message.call_args.args[0]
            self.assertEqual(msg.get_content_type(), "multipart/alternative")
            for subtype in ("plain", "html"):
                body = msg.get_body((subtype,)).get_content()
                self.assertIn(label, body)
                self.assertNotIn("{{", body)
                self.assertNotIn("href=", body)
            self.assertIn("Your job search workspace", body)
