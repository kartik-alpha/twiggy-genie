"""Genie chat endpoints (JSON + SSE streaming), personalization context, and conversation memory controls."""

from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agent.orchestrator import _display_constraints, run_genie_turn
from app.agent.personalization import build_personalization_context
from app.agent.providers import resolve_active_provider
from app.api.deps import get_current_user
from app.db import get_db
from app.models.entities import Conversation, Message, User
from app.schemas.commerce import ChatRequest
from app.services.errors import CommerceError

router = APIRouter(prefix="/api", tags=["Genie AI Agent"])


class RemoveConstraintRequest(BaseModel):
    key: str


@router.get("/agent/status")
def agent_status():
    provider, model, api_key, _url = resolve_active_provider()
    return {
        "ok": True,
        "provider": provider,
        "model": model,
        "live_llm_configured": bool(api_key),
    }


@router.get("/agent/context")
def agent_context(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Real DB-backed personalization context (never fabricates history)."""
    return {"ok": True, **build_personalization_context(db, user)}


@router.post("/chat")
async def chat_endpoint(
    payload: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await run_genie_turn(
        db,
        user,
        message=payload.message,
        conversation_id=payload.conversation_id,
        confirm_action=payload.confirm_action,
    )


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.post("/chat/stream")
async def chat_stream_endpoint(
    payload: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Stream visible reasoning steps, MCP tool traces, security alerts, tokens, and cards over SSE."""

    async def event_gen():
        yield _sse("status", {"stage": "thinking", "message": "Understanding your request…"})
        result = await run_genie_turn(
            db,
            user,
            message=payload.message,
            conversation_id=payload.conversation_id,
            confirm_action=payload.confirm_action,
        )

        for step in result.get("agent_steps", []):
            yield _sse("agent_step", step)
            await asyncio.sleep(0.015)

        for trace in result.get("tool_trace", []):
            yield _sse("tool_trace", trace)
            await asyncio.sleep(0.018)

        for alert in result.get("security_alerts", []):
            yield _sse("security_alert", {"message": alert})

        reply_text = result.get("reply", "")
        chunk_size = 20
        for i in range(0, len(reply_text), chunk_size):
            yield _sse("token", {"delta": reply_text[i : i + chunk_size]})
            await asyncio.sleep(0.01)

        yield _sse(
            "done",
            {
                "conversation_id": result["conversation_id"],
                "reply": reply_text,
                "agent_steps": result["agent_steps"],
                "cards": result["cards"],
                "preview": result["preview"],
                "high_value_stage": result["high_value_stage"],
                "order": result["order"],
                "suggestions": result["suggestions"],
                "active_constraints": result["active_constraints"],
                "timestamp": result["timestamp"],
                "provider": result["provider"],
                "model": result["model"],
                "latency_ms": result["latency_ms"],
                "estimated_cost_usd": result["estimated_cost_usd"],
                "security_alerts": result["security_alerts"],
            },
        )

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.get("/conversations")
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    convs = db.scalars(
        select(Conversation).where(Conversation.user_id == user.id).order_by(Conversation.updated_at.desc()).limit(20)
    ).all()
    return {
        "ok": True,
        "conversations": [
            {
                "id": c.id,
                "title": c.title,
                "updated_at": c.updated_at.isoformat(),
                "active_constraints": c.active_constraints,
            }
            for c in convs
        ],
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.scalar(select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user.id))
    if conv is None:
        raise CommerceError("NOT_FOUND", "Conversation not found.", status_code=404)
    msgs = db.scalars(select(Message).where(Message.conversation_id == conv.id).order_by(Message.id.asc())).all()
    return {
        "ok": True,
        "id": conv.id,
        "title": conv.title,
        "active_constraints": _display_constraints(conv.active_constraints or {}, user),
        "pending_confirmation_id": conv.pending_confirmation_id,
        "pending_high_value_stage": conv.pending_high_value_stage,
        "messages": [
            {
                "id": str(m.id),
                "role": m.role,
                "content": m.content,
                "metadata": m.metadata_json,
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ],
    }


@router.post("/conversations/{conversation_id}/reset")
def reset_conversation_constraints(
    conversation_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Reset session-only preferences (never weakens user's saved safety profile)."""
    conv = db.scalar(select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user.id))
    if conv is None:
        raise CommerceError("NOT_FOUND", "Conversation not found.", status_code=404)
    conv.active_constraints = {}
    conv.last_dish_ids = []
    db.commit()
    return {"ok": True, "active_constraints": _display_constraints({}, user)}


@router.patch("/conversations/{conversation_id}/constraints")
def remove_conversation_constraint(
    conversation_id: str,
    payload: RemoveConstraintRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Allow users to remove a single session preference chip (cannot remove profile diet/allergens)."""
    conv = db.scalar(select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user.id))
    if conv is None:
        raise CommerceError("NOT_FOUND", "Conversation not found.", status_code=404)
    removable = {"cuisine", "food_category", "max_total", "min_spice", "max_spice", "max_eta_minutes", "special_instructions", "diet_override", "extra_allergens", "sort_preference"}
    if payload.key in removable:
        updated = dict(conv.active_constraints or {})
        updated.pop(payload.key, None)
        conv.active_constraints = updated
        db.commit()
    return {"ok": True, "active_constraints": _display_constraints(conv.active_constraints or {}, user)}
