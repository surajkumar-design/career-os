import os
import tempfile
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient
from backend import main, reminders
from backend.security import require_admin, AuthenticatedUser


ID = "11111111-1111-1111-1111-111111111111"


def stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat()


class ReminderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, SUPPORT_REMINDER_DB=folder + "/test.sqlite3"))
        self.clock = self.enterContext(patch.object(reminders, "time"))
        self.send = self.enterContext(patch.object(reminders, "notify_support_reply"))
        self.preference = self.enterContext(patch.object(reminders, "request_admin", return_value=True))
        self.latest = self.enterContext(patch.object(reminders, "table_rows", return_value=[{
            "sender": "admin", "created_at": stamp(0),
            "support_requests": {"contact_email": "test@example.com"},
        }]))
        reminders.record(ID, stamp(0), unread=True)

    async def scan(self, now):
        self.clock.time.return_value = now
        await reminders.dispatch_due()

    async def test_opted_out_recipient_skips_pending_email(self):
        self.preference.return_value = False
        await self.scan(900)
        self.preference.return_value = True
        await self.scan(1000)
        self.send.assert_not_called()

    async def test_one_per_unread_conversation(self):
        reminders.record(ID, stamp(600), unread=True)
        await self.scan(899)
        self.send.assert_not_called()
        await self.scan(900)
        reminders.record(ID, stamp(1000), unread=True)
        await self.scan(2000)
        self.send.assert_called_once_with("test@example.com", ID)
        reminders.record(ID, stamp(2001), unread=False)
        reminders.record(ID, stamp(2002), unread=True)
        await self.scan(2902)
        self.assertEqual(self.send.call_count, 2)

    async def test_visible_message_cancels(self):
        with (patch.object(main, "_ticket"), patch.object(main, "table_rows", return_value=[{"created_at": stamp(0)}]),
              TestClient(main.app) as client):
            result = client.post(f"/api/support-requests/{ID}/read/{ID}", headers={"X-Ticket-Token": "test"})
            self.assertEqual(result.status_code, 200)
        await self.scan(900)
        self.send.assert_not_called()

    async def test_delivery_does_not_cancel_reminder(self):
        rows = [{"id": ID, "created_at": stamp(0)}]
        with (patch.object(main, "_ticket"), patch.object(main, "table_rows", return_value=rows) as lookup,
              TestClient(main.app) as client):
            result = client.post(f"/api/support-requests/{ID}/receipts",
                                 json={"ids": [ID], "status": "delivered"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(lookup.await_args.kwargs["params"]["sender"], "eq.admin")
            self.assertEqual(reminders.with_receipts(ID, rows)[0]["receipt"], "delivered")
        await self.scan(900)
        self.send.assert_called_once()

    async def test_seen_cancels_and_cannot_regress(self):
        rows = [{"id": ID, "created_at": stamp(0)}]
        self.assertEqual(reminders.with_receipts(ID, rows)[0]["receipt"], "sent")
        with (patch.object(main, "_ticket"), patch.object(main, "table_rows", return_value=rows),
              TestClient(main.app) as client):
            for status in ("seen", "delivered"):
                result = client.post(f"/api/support-requests/{ID}/receipts",
                                     json={"ids": [ID], "status": status})
                self.assertEqual(result.status_code, 200)
        self.assertEqual(reminders.with_receipts(ID, rows)[0]["receipt"], "seen")
        await self.scan(900)
        self.send.assert_not_called()

    async def test_admin_receipts_only_for_user_messages(self):
        rows = [{"id": ID, "created_at": stamp(0)}]
        with (patch.dict(main.app.dependency_overrides, {require_admin: lambda: AuthenticatedUser(id="staff")}),
              patch.object(main, "table_rows", return_value=rows) as lookup, TestClient(main.app) as client):
            result = client.post(f"/api/admin/support-requests/{ID}/receipts",
                                 json={"ids": [ID], "status": "seen"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(lookup.await_args.kwargs["params"]["sender"], "eq.user")
            self.assertEqual(reminders.with_receipts(ID, rows)[0]["receipt"], "seen")
            lookup.return_value = []
            result = client.post(f"/api/admin/support-requests/{ID}/receipts",
                                 json={"ids": [ID], "status": "seen"})
            self.assertEqual(result.status_code, 404)
        await self.scan(900)
        self.send.assert_called_once()

    async def test_reply_suppresses_even_if_local_receipt_missed(self):
        self.latest.return_value = [{"sender": "user", "created_at": stamp(899)}]
        await self.scan(900)
        self.send.assert_not_called()

    async def test_reply_and_late_receipt(self):
        reminders.record(ID, stamp(200), unread=False)
        await self.scan(900)
        self.send.assert_not_called()
        reminders.record(ID, stamp(910), unread=True)
        reminders.record(ID, stamp(0), unread=False)
        await self.scan(1810)
        self.send.assert_called_once()
