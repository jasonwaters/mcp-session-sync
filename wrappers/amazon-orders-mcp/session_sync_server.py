# SPDX-License-Identifier: MIT
"""Thin wrapper around upstream amazon-orders-mcp adding POST /session and GET /session/status."""

import argparse
import hmac
import json
import os
from dataclasses import dataclass
from http import HTTPStatus
from typing import Any, Callable, Dict, List, Optional

import anyio
import uvicorn
from amazonauth.exception import AmazonAuthError, AmazonAuthSignInError
from amazonorders.conf import AmazonOrdersConfig
from amazonorders.exception import AmazonOrdersError
from amazonorders.session import AmazonSession
from amazonorders_mcp.oauth import OAUTH_STATE_FILENAME, OwnerOAuthProvider
from amazonorders_mcp.server import (
    AUTHORIZATION_ENVIRONMENT_VARIABLE,
    DEFAULT_HOST,
    DEFAULT_PORT,
    HEALTH_PATH,
    LOOPBACK_HOSTS,
    PUBLIC_URL_ENVIRONMENT_VARIABLE,
    TRANSPORTS,
    create_http_app,
    create_server,
)
from amazonorders_mcp.session import SavedSession
from mcp.server.mcpserver import MCPServer
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

SESSION_PATH = "/session"
SESSION_STATUS_PATH = "/session/status"


@dataclass(frozen=True)
class SessionUploadRequest:
    cookies: Dict[str, Any]
    account: Optional[str]
    site: Optional[str]
    verify: bool


def _is_owner_authorized(request: Request, owner_token: bytes) -> bool:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return scheme.lower() == "bearer" and hmac.compare_digest(
        token.strip().encode("utf-8"), owner_token
    )


def _parse_upload_payload(payload: Any) -> SessionUploadRequest:
    if not isinstance(payload, dict):
        raise ValueError("JSON object expected")
    raw_cookies = payload.get("cookies")
    if not isinstance(raw_cookies, dict) or not raw_cookies:
        raise ValueError("cookies object is required")
    raw_account = str(payload.get("account") or "").strip()
    account = None if raw_account in ("", "default") else raw_account
    site = str(payload.get("site") or "").strip() or None
    verify = payload.get("verify", True) is not False
    return SessionUploadRequest(cookies=raw_cookies, account=account, site=site, verify=verify)


def _build_cookie_list(raw_cookies: Dict[str, Any], domain: str) -> List[Dict[str, Any]]:
    cookie_list = [
        {
            "domain": domain,
            "expires": None,
            "name": str(name),
            "path": "/",
            "secure": True,
            "value": str(value),
        }
        for name, value in raw_cookies.items()
        if str(name).strip()
    ]
    if not cookie_list:
        raise ValueError("cookies object is required")
    return cookie_list


def _read_existing_cookies(path: str) -> Optional[List[Dict[str, Any]]]:
    if not os.path.exists(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as cookie_file:
            data = json.load(cookie_file)
    except (json.JSONDecodeError, OSError):
        return None
    return data if isinstance(data, list) else None


def _remove_cookie_file(path: str) -> None:
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def _import_verified_with_rollback(
    amazon_session: AmazonSession,
    cookie_list: List[Dict[str, Any]],
) -> None:
    cookie_jar_path = amazon_session.config.cookie_jar_path
    previous_cookies = _read_existing_cookies(cookie_jar_path)
    try:
        amazon_session.import_cookies(cookie_list, verify=True)
    except Exception:
        if previous_cookies:
            amazon_session.import_cookies(previous_cookies, verify=False)
        else:
            amazon_session.session.cookies.clear()
            _remove_cookie_file(cookie_jar_path)
        raise


def _persist_session_upload(
    saved_session: SavedSession,
    upload: SessionUploadRequest,
) -> Dict[str, Any]:
    resolved_account = saved_session.account(upload.account)
    site = saved_session.site(upload.site)
    cookie_list = _build_cookie_list(upload.cookies, f".{site}")

    def apply_cookies(amazon_session: AmazonSession) -> None:
        if upload.verify:
            _import_verified_with_rollback(amazon_session, cookie_list)
            return
        amazon_session.import_cookies(cookie_list, verify=False)

    saved_session.run_with_session(apply_cookies, site=site, account=resolved_account)
    return {
        "account": resolved_account,
        "cookie_count": len(cookie_list),
        "verified": upload.verify,
    }


def _make_upload_handler(saved_session: SavedSession, owner_token: bytes) -> Callable[[Request], Any]:
    async def upload_session(request: Request) -> Response:
        if not _is_owner_authorized(request, owner_token):
            return JSONResponse({"error": "unauthorized"}, status_code=HTTPStatus.UNAUTHORIZED)
        try:
            body = await request.json()
        except json.JSONDecodeError:
            return JSONResponse({"error": "invalid JSON payload"}, status_code=HTTPStatus.BAD_REQUEST)
        try:
            upload = _parse_upload_payload(body)
            result = await anyio.to_thread.run_sync(_persist_session_upload, saved_session, upload)
        except AmazonAuthSignInError as err:
            return JSONResponse({"error": str(err)}, status_code=HTTPStatus.UNPROCESSABLE_ENTITY)
        except (ValueError, AmazonAuthError, AmazonOrdersError) as err:
            return JSONResponse({"error": str(err)}, status_code=HTTPStatus.BAD_REQUEST)
        return JSONResponse(result)

    return upload_session


def _make_status_handler(saved_session: SavedSession, owner_token: bytes) -> Callable[[Request], Any]:
    async def session_status(request: Request) -> Response:
        if not _is_owner_authorized(request, owner_token):
            return JSONResponse({"error": "unauthorized"}, status_code=HTTPStatus.UNAUTHORIZED)
        names = await anyio.to_thread.run_sync(saved_session.accounts)
        return JSONResponse({"accounts": [{"account": name} for name in names]})

    return session_status


def attach_session_routes(
    server: MCPServer,
    saved_session: SavedSession,
    owner_token: str,
) -> None:
    """Attach write-only POST /session and GET /session/status routes to an amazon-orders-mcp server."""
    token_bytes = owner_token.encode("utf-8")
    server.custom_route(SESSION_PATH, methods=["POST"], include_in_schema=False)(
        _make_upload_handler(saved_session, token_bytes)
    )
    server.custom_route(SESSION_STATUS_PATH, methods=["GET"], include_in_schema=False)(
        _make_status_handler(saved_session, token_bytes)
    )


def _read_token(parser: argparse.ArgumentParser, token_file: Optional[str]) -> Optional[str]:
    env_token = os.environ.get(AUTHORIZATION_ENVIRONMENT_VARIABLE, "").strip() or None
    if token_file is None:
        return env_token
    if env_token is not None:
        parser.error(f"Set either --token-file or {AUTHORIZATION_ENVIRONMENT_VARIABLE}, not both.")
    try:
        with open(token_file, "r", encoding="utf-8") as handle:
            token = handle.read().strip()
    except OSError as err:
        parser.error(f"Could not read --token-file: {err}")
    if not token:
        parser.error(f"--token-file {token_file} is empty.")
    return token


def _validate_args(parser: argparse.ArgumentParser, parsed: argparse.Namespace) -> None:
    if parsed.public_url and parsed.transport != "streamable-http":
        parser.error("--public-url only applies to --transport streamable-http.")
    if parsed.public_url and not parsed.token:
        parser.error(f"--public-url needs --token-file or {AUTHORIZATION_ENVIRONMENT_VARIABLE}.")
    is_remote_http = parsed.transport == "streamable-http" and parsed.host not in LOOPBACK_HOSTS
    if is_remote_http and not parsed.token:
        parser.error(f"--host {parsed.host} requires --token-file or {AUTHORIZATION_ENVIRONMENT_VARIABLE}.")


def _parse_args(args: Optional[List[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="amazon-orders-mcp-session-sync",
        description="Upstream amazon-orders-mcp with remote POST /session and GET /session/status endpoints.",
    )
    parser.add_argument("--transport", choices=TRANSPORTS, default="stdio",
                        help=f"stdio or streamable-http (GET {HEALTH_PATH} answers ok).")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--json-response", action="store_true")
    parser.add_argument("--token-file")
    parser.add_argument(
        "--public-url",
        default=os.environ.get(PUBLIC_URL_ENVIRONMENT_VARIABLE, "").strip() or None,
    )
    parsed = parser.parse_args(args)
    parsed.token = _read_token(parser, parsed.token_file)
    _validate_args(parser, parsed)
    return parsed


def _build_oauth_provider(
    config: AmazonOrdersConfig,
    parsed: argparse.Namespace,
) -> Optional[OwnerOAuthProvider]:
    if not parsed.public_url:
        return None
    state_path = os.path.join(os.path.dirname(config.config_path), OAUTH_STATE_FILENAME)
    return OwnerOAuthProvider(parsed.public_url, parsed.token, state_path)


def main(args: Optional[List[str]] = None) -> None:
    parsed = _parse_args(args)
    config = AmazonOrdersConfig()
    saved_session = SavedSession(config)
    oauth_provider = _build_oauth_provider(config, parsed)
    server = create_server(saved_session, oauth_provider=oauth_provider)
    if parsed.token:
        attach_session_routes(server, saved_session, parsed.token)

    if parsed.transport == "stdio":
        server.run()
        return

    app = create_http_app(
        server,
        host=parsed.host,
        json_response=parsed.json_response,
        token=parsed.token,
        oauth_provider=oauth_provider,
    )
    uvicorn.run(app, host=parsed.host, port=parsed.port, log_level=server.settings.log_level.lower())


if __name__ == "__main__":
    main()
