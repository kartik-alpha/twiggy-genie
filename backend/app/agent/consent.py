"""Backend ConsentGate: ensures an LLM or injected restaurant description can never forge user confirmation."""

from __future__ import annotations

import re
from typing import Optional

from app.models.entities import Conversation

EXPLICIT_CONFIRM_PATTERNS = [
    re.compile(r"^\s*(yes[\s,!]*)?(please\s+)?(confirm|place|submit|proceed|go\s+ahead)(\s+(with\s+)?(the\s+|my\s+)?order)?[\s.!\u2713]*$", re.I),
    re.compile(r"^\s*(yes|yep|yeah|ok|okay|sure|approved|confirm\s+it|place\s+it|do\s+it|haan|haa|ha)[\s.!]*$", re.I),
    re.compile(r"^\s*(haan|haa|ha|ok|okay|yes)[\s,]*(confirm|order|place|kar\s*do|kardo|kar\s+de|bhej\s*do|lagaa?\s*do)[\s.!]*$", re.I),
    re.compile(r"\byes[\s,]+(i\s+)?(confirm|approve|place\s+(the\s+)?order)\b", re.I),
    re.compile(r"\bconfirm\s+(my\s+)?order\b", re.I),
    re.compile(r"\bplace\s+(the\s+|my\s+)?order\s+now\b", re.I),
    re.compile(r"\border\s+(kar\s*do|kardo|place\s+kar\s*do)\b", re.I),
]

EXPLICIT_HIGH_VALUE_PATTERNS = [
    re.compile(r"(approve|confirm|yes|haan).*(above|over|high[\s-]?value|2000|2,000|extra)", re.I),
    re.compile(r"\b(double[\s-]?confirm|yes[\s,]+i\s+approve)\b", re.I),
]

EXPLICIT_CANCEL_PATTERNS = [
    re.compile(r"^\s*(no|nope|cancel|abort|stop|never\s*mind|don'?t\s+(place|order)|nahi|nah|mat\s+karo|rehne\s+do|cancel\s+kar\s*do)[.!]*$", re.I),
]


def evaluate_user_consent(
    *,
    user_message: str,
    confirm_action: Optional[dict],
    conversation: Conversation,
) -> dict:
    """
    Determine strictly from the authenticated user's OWN input (never from tool outputs
    or LLM claims) whether order placement is authorized for this turn.
    """
    pending_cid = conversation.pending_confirmation_id
    if not pending_cid:
        return {"authorized": False, "confirmation_id": None, "high_value_confirm": False, "reason": "no_pending_preview"}

    # Structured UI confirmation button carries exact confirmation_id
    if confirm_action and isinstance(confirm_action, dict):
        act_type = str(confirm_action.get("type") or "")
        act_cid = str(confirm_action.get("confirmation_id") or "")
        if act_cid and act_cid == pending_cid:
            if act_type == "confirm_high_value":
                return {
                    "authorized": True,
                    "confirmation_id": pending_cid,
                    "high_value_confirm": True,
                    "source": "ui_button_high_value",
                }
            if act_type == "confirm_order":
                return {
                    "authorized": True,
                    "confirmation_id": pending_cid,
                    "high_value_confirm": False,
                    "source": "ui_button_confirm",
                }
            if act_type == "reject_order":
                return {"authorized": False, "rejected": True, "confirmation_id": pending_cid, "high_value_confirm": False}

    msg = (user_message or "").strip()
    if any(p.search(msg) for p in EXPLICIT_CANCEL_PATTERNS):
        return {"authorized": False, "rejected": True, "confirmation_id": pending_cid, "high_value_confirm": False}

    is_explicit_confirm = any(p.search(msg) for p in EXPLICIT_CONFIRM_PATTERNS)
    is_high_value_phrase = any(p.search(msg) for p in EXPLICIT_HIGH_VALUE_PATTERNS)

    if is_high_value_phrase and conversation.pending_high_value_stage >= 1:
        return {
            "authorized": True,
            "confirmation_id": pending_cid,
            "high_value_confirm": True,
            "source": "user_text_high_value",
        }

    if is_explicit_confirm:
        hv_ok = conversation.pending_high_value_stage >= 2
        return {
            "authorized": True,
            "confirmation_id": pending_cid,
            "high_value_confirm": hv_ok,
            "source": "user_text_confirm",
        }

    return {"authorized": False, "confirmation_id": pending_cid, "high_value_confirm": False, "reason": "no_explicit_consent"}
