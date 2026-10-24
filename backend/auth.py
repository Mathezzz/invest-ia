"""App-level API-key authentication for the LangGraph server.

The React frontend is served behind an nginx reverse proxy that injects the
``x-api-key`` header server-side, so the key never reaches the browser bundle.
When ``INVESTIA_API_KEY`` is not configured (local dev), authentication is open.
"""
from __future__ import annotations

import os

from langgraph_sdk import Auth

auth = Auth()


@auth.authenticate
async def authenticate(headers: dict[str, bytes]) -> str:
    expected = os.environ.get("INVESTIA_API_KEY")
    if not expected:
        # Local/dev: key not configured -> keep the server open.
        return "local-user"
    raw = headers.get("x-api-key") or headers.get(b"x-api-key") or b""
    provided = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
    if provided != expected:
        raise Auth.exceptions.HTTPException(status_code=401, detail="Unauthorized")
    return "investia"
