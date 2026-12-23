# SPDX-License-Identifier: MIT
"""Unit tests for the amazon-orders-mcp session-sync wrapper."""

import json
import os
import secrets
import tempfile
import unittest
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Dict
from unittest.mock import patch

import httpx2
import responses
from amazonorders import conf
from amazonorders.conf import AmazonOrdersConfig
from amazonorders_mcp.oauth import OAUTH_STATE_FILENAME, OwnerOAuthProvider
from amazonorders_mcp.server import create_http_app, create_server
from amazonorders_mcp.session import SavedSession

from session_sync_server import attach_session_routes

BASE_URL = "http://127.0.0.1:8000"
PUBLIC_URL = "https://amazon-mcp.example"


class TestSessionSyncWrapper(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.config_dir = self._tmpdir.name
        config_dir_patcher = patch.object(conf, "DEFAULT_CONFIG_DIR", self.config_dir)
        config_dir_patcher.start()
        self.addCleanup(config_dir_patcher.stop)
        self.test_config = AmazonOrdersConfig(
            config_path=os.path.join(self.config_dir, "config.yml"),
            data={"output_dir": os.path.join(self.config_dir, "output")},
        )
        self.saved_session = SavedSession(self.test_config)
        self.server_token = secrets.token_urlsafe(16)
        self.auth_headers = {"Authorization": f"Bearer {self.server_token}"}
        self.provider = OwnerOAuthProvider(
            PUBLIC_URL,
            self.server_token,
            os.path.join(self.config_dir, OAUTH_STATE_FILENAME),
        )
        self.responses = responses.RequestsMock(assert_all_requests_are_fired=False)
        self.responses.start()

    def tearDown(self) -> None:
        self.responses.stop()
        self.responses.reset()
        self._tmpdir.cleanup()

    @asynccontextmanager
    async def given_http_client(self) -> AsyncIterator[httpx2.AsyncClient]:
        server = create_server(self.saved_session, oauth_provider=self.provider)
        attach_session_routes(server, self.saved_session, self.server_token)
        app = create_http_app(server, oauth_provider=self.provider)
        async with server.session_manager.run():
            async with httpx2.AsyncClient(
                transport=httpx2.ASGITransport(app=app),
                base_url=BASE_URL,
            ) as client:
                yield client

    def given_saved_cookies(self, cookies: list[Dict[str, Any]] | None = None) -> str:
        path = self.test_config.cookie_jar_path
        os.makedirs(os.path.dirname(path), exist_ok=True)
        payload = cookies or [
            {
                "domain": ".amazon.com",
                "expires": None,
                "name": "session-id",
                "path": "/",
                "secure": True,
                "value": "old-session",
            },
            {
                "domain": ".amazon.com",
                "expires": None,
                "name": "x-main",
                "path": "/",
                "secure": True,
                "value": "old-x-main",
            },
        ]
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(payload, handle)
        return path

    def given_signin_redirect(self) -> None:
        sign_in_url = f"{self.test_config.constants.SIGN_IN_URL}?openid.return_to=orders"
        self.responses.add(
            responses.GET,
            self.test_config.constants.SESSION_CHECK_URL,
            status=302,
            headers={"Location": sign_in_url},
        )
        self.responses.add(
            responses.GET,
            sign_in_url,
            status=200,
            body="<html><body><form name='signIn'></form></body></html>",
        )

    async def test_rejects_unauthorized_session_upload(self) -> None:
        async with self.given_http_client() as client:
            res = await client.post("/session", json={"cookies": {"session-id": "x"}})
        self.assertEqual(401, res.status_code)

    async def test_rejects_unauthorized_session_status(self) -> None:
        async with self.given_http_client() as client:
            res = await client.get("/session/status")
        self.assertEqual(401, res.status_code)

    async def test_rejects_invalid_json(self) -> None:
        async with self.given_http_client() as client:
            res = await client.post("/session", content=b"not-json", headers=self.auth_headers)
        self.assertEqual(400, res.status_code)

    async def test_rejects_empty_cookies(self) -> None:
        async with self.given_http_client() as client:
            res = await client.post("/session", json={"cookies": {}}, headers=self.auth_headers)
        self.assertEqual(400, res.status_code)

    async def test_rejects_whitespace_cookie_names(self) -> None:
        async with self.given_http_client() as client:
            res = await client.post("/session", json={"cookies": {"   ": "val"}}, headers=self.auth_headers)
        self.assertEqual(400, res.status_code)

    async def test_replaces_stale_in_memory_session_on_upload(self) -> None:
        self.given_saved_cookies()
        loaded = self.saved_session.run_with_session(lambda session: session.session.cookies.get("session-id"))
        self.assertEqual("old-session", loaded)

        observed_headers: list[str] = []

        def verify_callback(request: Any) -> tuple[int, Dict[str, str], str]:
            observed_headers.append(request.headers.get("Cookie", ""))
            return (200, {}, "<html><body>Your Orders</body></html>")

        self.responses.add_callback(
            responses.GET,
            self.test_config.constants.SESSION_CHECK_URL,
            callback=verify_callback,
        )

        async with self.given_http_client() as client:
            res = await client.post(
                "/session",
                headers=self.auth_headers,
                json={"cookies": {"session-id": "fresh-123", "x-main": "fresh-x"}},
            )

        self.assertEqual(200, res.status_code)
        self.assertTrue(res.json()["verified"])
        self.assertEqual(2, res.json()["cookie_count"])
        self.assertEqual(1, len(observed_headers))
        self.assertIn("session-id=fresh-123", observed_headers[0])
        self.assertIn("x-main=fresh-x", observed_headers[0])

    async def test_returns_422_and_preserves_previous_cookies_on_failed_verify(self) -> None:
        cookie_path = self.given_saved_cookies()
        self.given_signin_redirect()

        async with self.given_http_client() as client:
            res = await client.post(
                "/session",
                headers=self.auth_headers,
                json={"cookies": {"session-id": "bad", "x-main": "bad"}},
            )

        self.assertEqual(422, res.status_code)
        with open(cookie_path, "r", encoding="utf-8") as handle:
            saved = {item["name"]: item["value"] for item in json.load(handle)}
        self.assertEqual("old-session", saved["session-id"])
        self.assertEqual("old-x-main", saved["x-main"])

    async def test_returns_422_and_leaves_no_cookie_file_when_no_prior_session(self) -> None:
        self.given_signin_redirect()

        async with self.given_http_client() as client:
            res = await client.post(
                "/session",
                headers=self.auth_headers,
                json={"cookies": {"session-id": "bad", "x-main": "bad"}},
            )

        self.assertEqual(422, res.status_code)
        self.assertFalse(os.path.exists(self.test_config.cookie_jar_path))
        remaining = self.saved_session.run_with_session(lambda session: len(session.session.cookies))
        self.assertEqual(0, remaining)

    async def test_recovers_when_existing_cookie_file_is_corrupt_json(self) -> None:
        cookie_path = self.given_saved_cookies()
        self.saved_session.run_with_session(lambda session: session.session.cookies.get("session-id"))
        with open(cookie_path, "w", encoding="utf-8") as handle:
            handle.write("{corrupt")
        self.responses.add(
            responses.GET,
            self.test_config.constants.SESSION_CHECK_URL,
            status=200,
            body="<html><body>Your Orders</body></html>",
        )

        async with self.given_http_client() as client:
            res = await client.post(
                "/session",
                headers=self.auth_headers,
                json={"cookies": {"session-id": "recovered-1", "x-main": "recovered-x"}},
            )

        self.assertEqual(200, res.status_code)
        self.assertTrue(res.json()["verified"])

    async def test_creates_named_account_and_lists_in_status(self) -> None:
        self.responses.add(
            responses.GET,
            self.test_config.constants.SESSION_CHECK_URL,
            status=200,
            body="<html><body>Your Orders</body></html>",
        )

        async with self.given_http_client() as client:
            upload = await client.post(
                "/session",
                headers=self.auth_headers,
                json={
                    "account": "spouse",
                    "cookies": {"session-id": "spouse-1", "x-main": "spouse-x"},
                },
            )
            status = await client.get("/session/status", headers=self.auth_headers)

        self.assertEqual(200, upload.status_code)
        self.assertEqual("spouse", upload.json()["account"])
        self.assertEqual(200, status.status_code)
        accounts = [entry["account"] for entry in status.json()["accounts"]]
        self.assertIn("spouse", accounts)

    async def test_allows_verify_false(self) -> None:
        async with self.given_http_client() as client:
            res = await client.post(
                "/session",
                headers=self.auth_headers,
                json={
                    "cookies": {"session-id": "unverified-1", "x-main": "unverified-x"},
                    "verify": False,
                },
            )

        self.assertEqual(200, res.status_code)
        self.assertFalse(res.json()["verified"])


if __name__ == "__main__":
    unittest.main()
