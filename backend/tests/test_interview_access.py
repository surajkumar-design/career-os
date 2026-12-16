import base64
import json
import os
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from backend import interview_auth, main

URL = "https://demo.supabase.co"
PAYLOAD = {"company": "Demo", "role": "Engineer", "question_number": 0}


class InterviewAccess(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.uid = str(uuid4())
        self.start_patch(patch.dict(os.environ, SUPABASE_URL=URL, SUPABASE_PUBLISHABLE_KEY="test"))
        self.verify = self.start_patch(patch.object(httpx.AsyncClient, "get", new_callable=AsyncMock))
        self.ai = self.start_patch(patch.object(main, "generate_interview_turn", new_callable=AsyncMock))
        self.ai.return_value = dict(question="Example?", feedback="", complete=False, summary="")
        interview_auth._attempts.clear()
        self.addCleanup(interview_auth._attempts.clear)
        self.set_user()

    def start_patch(self, obj):
        self.addCleanup(obj.stop)
        return obj.start()

    def set_user(self):
        self.verify.return_value = httpx.Response(200, json={"id": self.uid, "is_anonymous": False})

    def send(self, payload=PAYLOAD, **changes):
        claims = dict(iss=URL + "/auth/v1", aud="authenticated", role="authenticated",
                      sub=self.uid, exp=4102444800)
        claims.update(changes)
        data = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
        auth = {"Authorization": "Bearer test." + data + ".fixture"}
        return self.client.post("/api/interviews/turn", headers=auth, json=payload).status_code

    def test_requires_verified_session(self):
        self.assertEqual(self.client.post("/api/interviews/turn", json=PAYLOAD).status_code, 401)
        self.verify.assert_not_called()
        for change in [dict(iss="other"), dict(aud="other"), dict(exp=1),
                       dict(sub=str(uuid4())), dict(role="anon")]:
            self.assertEqual(self.send(**change), 401)
        self.verify.return_value = httpx.Response(401)
        self.assertEqual(self.send(), 401)
        self.verify.side_effect = httpx.ConnectTimeout("offline")
        self.assertEqual(self.send(), 503)
        os.environ["SUPABASE_URL"] = ""
        self.assertEqual(self.send(), 503)
        self.ai.assert_not_called()

    def test_input_bounds(self):
        self.assertEqual(self.send(dict(PAYLOAD, user_id=self.uid)), 422)
        self.assertEqual(self.send(dict(PAYLOAD, job_description="x"*8001)), 422)
        history = [dict(role=r, content="x"*4000) for r in ("assistant", "user")]*5
        self.assertEqual(self.send(dict(PAYLOAD, question_number=5, history=history)), 422)
        self.ai.assert_not_called()

    def test_round_and_quota(self):
        history = []
        for n in range(6):
            self.assertEqual(self.send(dict(PAYLOAD, question_number=n, history=history)), 200)
            history.extend([dict(role="assistant", content="Example?"), dict(role="user", content="Yes")])
        self.assertEqual(self.send(), 429)
        self.assertEqual(self.ai.await_count, 6)
        self.uid = str(uuid4())
        self.set_user()
        self.assertEqual(self.send(), 200)
        self.assertEqual(self.verify.call_args.args[0], URL + "/auth/v1/user")
        self.assertTrue(self.verify.call_args.kwargs["headers"]["Authorization"].startswith("Bearer test."))

    def test_daily_and_global_limits(self):
        with patch.object(interview_auth, "time") as clock:
            clock.time.return_value = 100
            clock.monotonic.return_value = 100
            for _ in range(6):
                self.assertEqual(self.send(), 200)
            clock.monotonic.return_value = 161
            for _ in range(6):
                self.assertEqual(self.send(), 200)
            clock.monotonic.return_value = 222
            self.assertEqual(self.send(), 429)
            interview_auth._attempts.extend([(222, uuid4())]*108)
            self.uid = str(uuid4())
            self.set_user()
            self.assertEqual(self.send(), 429)
            clock.monotonic.return_value = 90000
            self.assertEqual(self.send(), 200)
