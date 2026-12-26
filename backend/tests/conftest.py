"""Shared pytest fixtures — single session-scoped TestClient because mcp 2.x session_manager runs once."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import asgi_app


@pytest.fixture(scope="session")
def client():
    with TestClient(asgi_app) as c:
        yield c
