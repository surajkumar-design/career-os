import unittest
import hashlib
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch
from uuid import UUID

from fastapi import HTTPException, Request

from backend.main import RecoveryComplete, RestrictionUpdate, SupportCreate, _auto_lock_repeated_limit_abuse, _ticket, admin_set_restriction, complete_account_recovery, create_support_request
from backend.security import AuthenticatedUser, require_product_access


ADMIN_ID = "11111111-1111-1111-1111-111111111111"
USER_ID = "22222222-2222-2222-2222-222222222222"
EVIDENCE_ID = "33333333-3333-3333-3333-333333333333"


class AccountReviewTests(unittest.IsolatedAsyncioTestCase):
    async def test_ban_requires_linked_evidence(self):
        async def request(method, path, **_kwargs):
            if method == "GET":
                return {"id": USER_ID, "email": "person@example.com"}
            return None

        with patch("backend.main.is_admin", new=AsyncMock(return_value=False)), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=request)) as admin_request, \
             patch("backend.main.table_rows", new=AsyncMock(return_value=[])):
            with self.assertRaises(HTTPException) as caught:
                await admin_set_restriction(UUID(USER_ID), RestrictionUpdate(
                    state="banned", reason="Repeated verified misuse of the service",
                ), AuthenticatedUser(id=ADMIN_ID))
            self.assertEqual(caught.exception.status_code, 422)
            self.assertFalse(any(call.args[0] == "PUT" for call in admin_request.call_args_list))

    async def test_ban_records_decision_after_valid_security_evidence(self):
        async def request(method, path, **_kwargs):
            if method == "GET":
                return {"id": USER_ID, "email": "person@example.com"}
            return None

        async def rows(table, **_kwargs):
            if table == "security_events":
                return [{"id": EVIDENCE_ID, "user_id": USER_ID}]
            return []

        with patch("backend.main.is_admin", new=AsyncMock(return_value=False)), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=request)) as admin_request, \
             patch("backend.main.table_rows", new=AsyncMock(side_effect=rows)), \
             patch("backend.main.audit", new=AsyncMock()):
            result = await admin_set_restriction(UUID(USER_ID), RestrictionUpdate(
                state="banned", reason="Confirmed repeated service abuse",
                evidence_type="security_event", evidence_id=UUID(EVIDENCE_ID),
                evidence_note="Reviewed repeated denied requests and verified their origin.", immediate_ban=True,
            ), AuthenticatedUser(id=ADMIN_ID))
            self.assertEqual(result["state"], "banned")
            self.assertTrue(any(call.args[:2] == ("PUT", f"/auth/v1/admin/users/{USER_ID}")
                                and call.kwargs["body"]["ban_duration"] == "876000h"
                                for call in admin_request.call_args_list))
            self.assertTrue(any(call.args[:2] == ("POST", "/rest/v1/account_action_history")
                                and call.kwargs["body"]["action"] == "ban"
                                for call in admin_request.call_args_list))

    async def test_ban_rejects_another_users_event(self):
        async def request(method, path, **_kwargs):
            if method == "GET":
                return {"id": USER_ID, "email": "person@example.com"}
            return None

        async def rows(table, **_kwargs):
            if table == "security_events":
                return [{"id": EVIDENCE_ID, "user_id": "44444444-4444-4444-4444-444444444444"}]
            return []

        with patch("backend.main.is_admin", new=AsyncMock(return_value=False)), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=request)) as admin_request, \
             patch("backend.main.table_rows", new=AsyncMock(side_effect=rows)):
            with self.assertRaises(HTTPException) as caught:
                await admin_set_restriction(UUID(USER_ID), RestrictionUpdate(
                    state="banned", reason="Confirmed repeated service abuse",
                    evidence_type="security_event", evidence_id=UUID(EVIDENCE_ID),
                    evidence_note="Reviewed the linked event and its context.", immediate_ban=True,
                ), AuthenticatedUser(id=ADMIN_ID))
            self.assertEqual(caught.exception.status_code, 422)
            self.assertFalse(any(call.args[0] == "PUT" for call in admin_request.call_args_list))

    async def test_unlock_clears_application_restrictions(self):
        async def request(method, path, **_kwargs):
            if method == "GET":
                return {"id": USER_ID, "email": "person@example.com"}
            return None

        with patch("backend.main.is_admin", new=AsyncMock(return_value=False)), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=request)) as admin_request, \
             patch("backend.main.table_rows", new=AsyncMock(return_value=[{"state": "locked", "reason": "Reviewing account access"}])), \
             patch("backend.main.audit", new=AsyncMock()):
            result = await admin_set_restriction(UUID(USER_ID), RestrictionUpdate(
                state="active", reason="Ownership verified and access restored",
            ), AuthenticatedUser(id=ADMIN_ID))
            self.assertEqual(result["state"], "active")
            self.assertFalse(any(call.args[0] == "PUT" for call in admin_request.call_args_list))
            self.assertTrue(any(call.args[:2] == ("DELETE", "/rest/v1/account_restrictions")
                                for call in admin_request.call_args_list))

    async def test_public_support_request_records_contact_email(self):
        with patch("backend.main.enforce_support_rate_limit"), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=[[{"id": EVIDENCE_ID}], None])) as admin_request:
            result = await create_support_request(SupportCreate(
                email=" Person@Example.com ", category="account_access",
                subject="Cannot access account", message="I cannot sign in to my account today.",
            ))
            self.assertEqual(result["id"], EVIDENCE_ID)
            self.assertTrue(result["token"])
            self.assertEqual(admin_request.call_args_list[0].kwargs["body"]["contact_email"], "person@example.com")

    async def test_ban_requires_warning_unless_urgent(self):
        async def request(method, path, **_kwargs):
            return {"id": USER_ID, "email": "person@example.com"} if method == "GET" else None

        async def rows(table, **_kwargs):
            if table == "security_events":
                return [{"id": EVIDENCE_ID, "user_id": USER_ID}]
            return []

        with patch("backend.main.is_admin", new=AsyncMock(return_value=False)), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=request)) as admin_request, \
             patch("backend.main.table_rows", new=AsyncMock(side_effect=rows)):
            with self.assertRaises(HTTPException) as caught:
                await admin_set_restriction(UUID(USER_ID), RestrictionUpdate(
                    state="banned", reason="Repeated verified misuse of the service",
                    evidence_type="security_event", evidence_id=UUID(EVIDENCE_ID),
                    evidence_note="This event was reviewed against the account activity.",
                ), AuthenticatedUser(id=ADMIN_ID))
            self.assertEqual(caught.exception.status_code, 422)
            self.assertFalse(any(call.args[0] == "PUT" for call in admin_request.call_args_list))

    async def test_restricted_existing_session_cannot_use_product_api(self):
        dependency = require_product_access("resume_match")
        with patch("backend.security.account_state", new=AsyncMock(return_value="locked")):
            with self.assertRaises(HTTPException) as caught:
                await dependency(AuthenticatedUser(id=USER_ID))
            self.assertEqual(caught.exception.status_code, 423)

    async def test_ticket_rejects_wrong_private_token(self):
        with patch("backend.main.table_rows", new=AsyncMock(return_value=[{
            "id": EVIDENCE_ID, "access_token_hash": hashlib.sha256(b"valid-private-ticket-token").hexdigest(),
        }])):
            with self.assertRaises(HTTPException) as caught:
                await _ticket(UUID(EVIDENCE_ID), "wrong-private-ticket-token")
            self.assertEqual(caught.exception.status_code, 404)

    async def test_recovery_rejects_old_sign_in(self):
        now = datetime.now(timezone.utc)
        challenge = {"email": "person@example.com", "created_at": now.isoformat(),
                     "expires_at": (now + timedelta(minutes=10)).isoformat(), "used_at": None}
        request = Request({"type": "http", "headers": []})
        with patch("backend.main.table_rows", new=AsyncMock(return_value=[challenge])), \
             patch("backend.main._validated_claims", return_value={"sub": USER_ID, "email": "person@example.com",
                 "amr": [{"method": "magiclink", "timestamp": int(now.timestamp()) - 3600}]}), \
             patch("backend.main.request_admin", new=AsyncMock()) as admin_request:
            with self.assertRaises(HTTPException) as caught:
                await complete_account_recovery(RecoveryComplete(challenge_id=UUID(EVIDENCE_ID)), request,
                                                AuthenticatedUser(id=USER_ID))
            self.assertEqual(caught.exception.status_code, 403)
            admin_request.assert_not_called()

    async def test_repeated_rate_limit_denials_trigger_protective_lock(self):
        events = [{"id": EVIDENCE_ID}] * 10
        with patch("backend.main.table_rows", new=AsyncMock(return_value=events)), \
             patch("backend.main.is_admin", new=AsyncMock(return_value=False)), \
             patch("backend.main.request_admin", new=AsyncMock(side_effect=[[{"user_id": USER_ID}], None])) as admin_request:
            await _auto_lock_repeated_limit_abuse(USER_ID)
            self.assertEqual(admin_request.call_args_list[0].kwargs["body"]["state"], "locked")
            self.assertEqual(admin_request.call_args_list[1].kwargs["body"]["action"], "lock")


if __name__ == "__main__":
    unittest.main()
