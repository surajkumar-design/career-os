import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend import main
from backend.security import AuthenticatedUser

PATH = "/api/support/live"
ORIGIN = {"origin": "http://localhost:5173"}
ID = "11111111-1111-1111-1111-111111111111"
TOKEN = "t" * 40
TICKET = {"access_token_hash": main._ticket_hash(TOKEN), "status": "open",
          "contact_email": "test@example.com"}


class LiveSupportTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(main, "origins", ORIGIN["origin"]))
        self.enterContext(patch.object(main, "table_rows", return_value=[TICKET]))
        self.client = self.enterContext(TestClient(main.app))

    def connect(self, auth):
        socket = self.enterContext(self.client.websocket_connect(PATH, headers=ORIGIN))
        socket.send_json(auth)
        self.assertEqual(socket.receive_text(), "ready")
        return socket

    def test_invalid_ticket_or_origin(self):
        with self.assertRaises(WebSocketDisconnect):
            self.connect({"id": ID, "token": "invalid"})
        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect(PATH, headers={"origin": "https://example.com"}):
                self.fail("Unexpected origin accepted")

    def test_non_admin_rejected(self):
        with (patch.object(main, "require_authenticated_user", return_value=AuthenticatedUser(id="user")),
              patch("backend.security.is_admin", return_value=False),
              patch("backend.security.log_security_event"),
              self.assertRaises(WebSocketDisconnect)):
            self.connect({"role": "admin", "token": "user"})

    def test_both_directions_and_status(self):
        admin = AuthenticatedUser(id="admin")
        with (
            patch.dict(main.app.dependency_overrides, {main.require_admin: lambda: admin}),
            patch.object(main, "require_authenticated_user", return_value=admin),
            patch.object(main, "require_admin", return_value=admin),
            patch.object(main, "request_admin", return_value=[{"created_at": "2026-12-22T00:00:00Z"}]),
            patch.object(main, "enforce_support_rate_limit"),
            patch.object(main.reminders, "record") as record,
            patch.object(main, "audit"),
        ):
            user = self.connect({"id": ID, "token": TOKEN})
            staff = self.connect({"role": "admin", "token": "admin"})
            path = f"/api/admin/support-requests/{ID}"
            response = self.client.post(f"/api/support-requests/{ID}/messages",
                                        json={"token": TOKEN, "message": "Details"})
            self.assertEqual(response.status_code, 201)
            self.assertFalse(record.call_args.kwargs["unread"])
            self.assertEqual(staff.receive_text(), "changed")
            self.assertEqual(user.receive_text(), "changed")
            response = self.client.post(path + "/messages", json={"message": "Reply"})
            self.assertEqual(response.status_code, 201)
            self.assertTrue(record.call_args.kwargs["unread"])
            self.assertEqual(user.receive_text(), "changed")
            self.assertEqual(self.client.patch(path, json={"status": "closed"}).status_code, 200)
            self.assertEqual(user.receive_text(), "changed")

    def test_receipts_reach_only_the_opposite_ticket_view(self):
        admin = AuthenticatedUser(id="admin")
        with (patch.object(main, "require_authenticated_user", return_value=admin),
              patch.object(main, "require_admin", return_value=admin),
              patch.object(main.reminders, "record") as record):
            user = self.connect({"id": ID, "token": TOKEN})
            staff = self.connect({"role": "admin", "id": ID, "token": "admin"})
            other = self.connect({"id": "22222222-2222-2222-2222-222222222222", "token": TOKEN})
            seen = {"ids": [ID], "status": "seen"}
            staff.send_json(seen)
            self.assertEqual(user.receive_json(), seen)
            delivered = {"ids": [ID], "status": "delivered"}
            user.send_json(delivered)
            self.assertEqual(staff.receive_json(), delivered)
            user.send_json(seen)
            self.assertEqual(staff.receive_json(), seen)
            record.assert_not_called()
            other.send_text("unexpected")
            with self.assertRaises(WebSocketDisconnect):
                other.receive_text()

    def test_room_isolation(self):
        import asyncio
        ticket, other, admin = asyncio.Event(), asyncio.Event(), asyncio.Event()
        with patch.object(main, "_listeners", {ID: {ticket}, "other": {other}, "admin": {admin}}):
            main._support_changed(ID, public=False)
            self.assertTrue(admin.is_set())
            self.assertFalse(ticket.is_set())
            main._support_changed(ID)
            self.assertTrue(ticket.is_set())
            self.assertFalse(other.is_set())

    def test_typing_scoped_to_opposite_side_and_ticket(self):
        admin = AuthenticatedUser(id="admin")
        with (patch.object(main, "require_authenticated_user", return_value=admin),
              patch.object(main, "require_admin", return_value=admin)):
            user = self.connect({"id": ID, "token": TOKEN})
            staff = self.connect({"role": "admin", "id": ID, "token": "admin"})
            other = self.connect({"id": "22222222-2222-2222-2222-222222222222", "token": TOKEN})
            user.send_text("typing")
            self.assertEqual(staff.receive_text(), "typing")
            user.send_text("idle")
            self.assertEqual(staff.receive_text(), "idle")
            staff.send_text("typing")
            self.assertEqual(user.receive_text(), "typing")
            self.assertEqual(user.receive_text(), "idle")  # server expiry
            staff.send_text("typing")
            self.assertEqual(user.receive_text(), "typing")
            staff.close()
            self.assertEqual(user.receive_text(), "idle")
            other.send_text("unexpected")
            with self.assertRaises(WebSocketDisconnect):
                other.receive_text()
