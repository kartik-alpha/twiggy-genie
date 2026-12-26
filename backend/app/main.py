"""Twiggy Genie unified FastAPI + Remote Streamable HTTP MCP application."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, select

from app.api.routes_auth import router as auth_router
from app.api.routes_chat import router as chat_router
from app.api.routes_commerce import router as commerce_router
from app.core.config import get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db import Base, SessionLocal, engine
from app.mcp_server.server import create_mcp_asgi_app, mcp
from app.models.entities import Dish, Restaurant
from app.scripts.ingest_dataset import ingest_dataset
from app.services.commerce import process_due_order_transitions
from app.services.errors import CommerceError

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("twiggy_genie")

settings = get_settings()
rate_limiter = SlidingWindowRateLimiter(max_requests=settings.rate_limit_requests_per_minute, window_seconds=60)

# Build the Streamable HTTP MCP ASGI app once so mcp.session_manager is initialized
mcp_asgi_app = create_mcp_asgi_app()


async def _order_simulator_loop() -> None:
    while True:
        try:
            await asyncio.sleep(max(3, min(settings.simulator_interval_seconds, 60)))
            with SessionLocal() as db:
                advanced = process_due_order_transitions(db)
                if advanced:
                    logger.info("Order simulator advanced %d order(s).", advanced)
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.warning("Order simulator tick error: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    # Seed automatically if database is empty (first boot / Docker cold start)
    with SessionLocal() as db:
        r_count = db.scalar(select(func.count()).select_from(Restaurant)) or 0
        if r_count == 0:
            logger.info("Database empty — auto-ingesting official twiggy_genie_v1 dataset...")
            summary = ingest_dataset(create_tables=False)
            logger.info("Ingested: %s", summary)

    sim_task = None
    if settings.simulator_enabled:
        sim_task = asyncio.create_task(_order_simulator_loop())

    async with mcp.session_manager.run():
        logger.info("Twiggy Genie API + MCP (/mcp) ready.")
        yield

    if sim_task:
        sim_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await sim_task


app = FastAPI(
    title="Twiggy Genie API",
    description="Order Food From Any AI Assistant, Over MCP — India AI Open Round 2",
    version="1.0.0",
    lifespan=lifespan,
)

# Normalize `/mcp` (without trailing slash) -> `/mcp/` so strict MCP clients never hit a 307 redirect
@app.middleware("http")
async def security_and_mcp_path_middleware(request: Request, call_next):
    # Rate limiting (skip health endpoint)
    if request.url.path != "/health":
        client_ip = request.client.host if request.client else "unknown"
        auth_prefix = (request.headers.get("authorization") or "")[-12:]
        allowed, retry_after = rate_limiter.allow(f"{client_ip}:{auth_prefix}")
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"ok": False, "error_code": "RATE_LIMITED", "message": "Too many requests. Please slow down."},
                headers={"Retry-After": str(retry_after)},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Mcp-Session-Id", "MCP-Protocol-Version", "Accept"],
    expose_headers=["Mcp-Session-Id"],
)


@app.exception_handler(CommerceError)
async def commerce_error_handler(_request: Request, exc: CommerceError):
    return JSONResponse(status_code=exc.status_code, content=exc.to_dict())


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "ok": False,
            "error_code": "VALIDATION_ERROR",
            "message": "Invalid request parameters.",
            "details": {"errors": exc.errors()},
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={
            "ok": False,
            "error_code": "INTERNAL_ERROR",
            "message": "An unexpected server error occurred.",
        },
    )


@app.get("/health", tags=["System"])
def health_check():
    with SessionLocal() as db:
        r_count = db.scalar(select(func.count()).select_from(Restaurant)) or 0
        d_count = db.scalar(select(func.count()).select_from(Dish)) or 0
    return {
        "ok": True,
        "service": "twiggy-genie",
        "version": "1.0.0",
        "database": "ok",
        "restaurants": r_count,
        "dishes": d_count,
        "mcp_endpoint": "/mcp",
        "mcp_transport": "streamable-http",
    }


app.include_router(auth_router)
app.include_router(commerce_router)
app.include_router(chat_router)

# Mount Streamable HTTP MCP server at /mcp (plus direct no-trailing-slash wrapper)
app.mount("/mcp", mcp_asgi_app)


class _NoSlashMCPRewriteASGI:
    """Wrap FastAPI so POST/GET/DELETE /mcp (no trailing slash) reaches /mcp/ without 307 redirect,
    and allow Chromium Private Network Access preflight only for explicitly allowlisted origins."""

    def __init__(self, inner_app):
        self.inner_app = inner_app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            if scope["path"] == "/mcp":
                scope = dict(scope)
                scope["path"] = "/mcp/"
                if "raw_path" in scope:
                    scope["raw_path"] = b"/mcp/"

            if scope.get("method") == "OPTIONS":
                headers = {k.lower(): v for k, v in scope.get("headers", [])}
                origin = headers.get(b"origin", b"").decode("latin-1")
                wants_pna = headers.get(b"access-control-request-private-network", b"").lower() == b"true"
                if wants_pna and origin in settings.cors_origins:
                    async def send_with_pna(message):
                        if message["type"] == "http.response.start":
                            msg_headers = list(message.get("headers", []))
                            msg_headers.append((b"access-control-allow-private-network", b"true"))
                            message = {**message, "headers": msg_headers}
                        await send(message)

                    await self.inner_app(scope, receive, send_with_pna)
                    return

        await self.inner_app(scope, receive, send)


# ASGI entrypoint for uvicorn: `uvicorn app.main:asgi_app` (or `app.main:app` with trailing slash)
asgi_app = _NoSlashMCPRewriteASGI(app)
