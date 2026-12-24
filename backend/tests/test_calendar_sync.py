import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch
from urllib.parse import parse_qs, urlsplit

import httpx

from backend import calendar_sync as cal
from backend.security import AuthenticatedUser


def event(key="invitation", title="Technical interview"):
    start = datetime.now(timezone.utc) + timedelta(days=3)
    return {"id": key, "etag": "changed", "summary": title,
            "start": {"dateTime": start.isoformat()},
            "end": {"dateTime": (start + timedelta(hours=1)).isoformat()},
            "description": "Private notes https://meet.google.com/abc-defg-hij"}


class CalendarTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, GOOGLE_CALENDAR_CLIENT_ID="client", GOOGLE_CALENDAR_CLIENT_SECRET="secret"))
        self.user = AuthenticatedUser(id="account")

    async def test_separate_readonly_pkce_flow(self):
        consent = await cal.authorize(self.user)
        params = parse_qs(urlsplit(consent["url"]).query)
        self.assertEqual(params["scope"], ["https://www.googleapis.com/auth/calendar.events.readonly"])
        self.assertEqual(params["state"], [consent["state"]])
        self.assertEqual(params["code_challenge_method"], ["S256"])
        self.assertNotIn(consent["verifier"], consent["url"])
        self.assertNotIn("client_secret", params)

    async def test_exchange_rejects_expanded_permissions(self):
        client = AsyncMock()
        client.post.return_value = httpx.Response(200, json={"scope": cal.SCOPE + " another.scope"})
        with self.assertRaises(cal.HTTPException):
            await cal.token(client, grant_type="authorization_code")

    async def test_private_events_and_all_day_events_excluded(self):
        self.assertIsNone(cal.candidate(event(title="Dentist")))
        self.assertIsNone(cal.candidate({**event(), "start": {"date": "2027-01-01"}}))
        item = cal.candidate(event())
        self.assertNotIn("description", item)
        self.assertEqual(item["meeting_url"], "https://meet.google.com/abc-defg-hij")

    def test_level_technical_discussion(self):
        for title in ("L1 technical discussion", "L2 - Technical Discussion", "Level 3: Technical discussion"):
            self.assertEqual(cal.candidate(event(title=title))["round"], title)
        self.assertIsNone(cal.candidate(event(title="Team technical discussion")))

    async def test_pagination_read_only(self):
        client = AsyncMock()
        client.get.side_effect = [
            httpx.Response(200, json={"items": [event("first")], "nextPageToken": "more"}),
            httpx.Response(200, json={"items": [event("second")]}),
        ]
        result = await cal.upcoming(client, datetime.now(timezone.utc))
        self.assertEqual(set(result), {"first", "second"})
        client.post.assert_not_called()
        self.assertEqual(client.get.await_args.args[0], cal.EVENTS)

    async def test_no_automatic_import_and_confirmed_changes_only(self):
        appointments = [
            {"id": key, "status": "scheduled", "google_event": key,
             "google_revision": "old", "ends_at": event()["end"]["dateTime"]}
            for key in ["moved", "cancelled", "missing"]
        ]
        events = {key: event(key) for key in ["moved", "ignored", "new"]}
        events["meet"] = {**event("meet", "Team call"), "description": "",
                          "hangoutLink": "https://meet.google.com/abc-defg-hij"}
        events["personal"] = {**event("personal", "Dentist"), "description": ""}
        with (
            patch.object(cal, "credential", return_value="dummy"),
            patch.object(cal, "token", return_value={"access_token": "test"}),
            patch.object(cal, "upcoming", return_value=events),
            patch.object(cal, "owned_rows", side_effect=[appointments, [{"google_event": "ignored"}]]),
            patch.object(cal, "read_google", side_effect=[{"status": "cancelled"}, {}]),
            patch.object(cal, "request_admin") as database,
        ):
            result = await cal.synchronize("owner", True)
        self.assertEqual([i["google_event"] for i in result["suggestions"]], ["new", "meet"])
        self.assertTrue(result["suggestions"][1]["other_meeting"])
        self.assertNotIn("description", result["suggestions"][1])
        self.assertEqual(result["changed"], 2)
        moved, cancelled, _ = database.await_args_list
        self.assertEqual(moved.kwargs["body"]["starts_at"], events["moved"]["start"]["dateTime"])
        self.assertEqual(cancelled.kwargs["body"]["status"], "cancelled")
        for call in database.await_args_list:
            self.assertEqual(call.args[0], "PATCH")
            self.assertEqual(call.kwargs["params"]["user_id"], "eq.owner")

    async def test_disconnect_drops_local_secret_even_if_google_fails(self):
        with (patch.object(cal, "credential", return_value="example"),
              patch.object(cal, "request_admin") as db,
              patch.object(httpx.AsyncClient, "post", side_effect=httpx.ConnectError("offline"))):
            result = await cal.disconnect(self.user)
        db.assert_awaited_once_with("DELETE", "/rest/v1/calendar_links", params={"user_id": "eq.account"})
        self.assertFalse(result["revoked"])
