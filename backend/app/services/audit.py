"""Append-only security & commerce audit log helper."""

from __future__ import annotations

from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models.entities import AuditLog


def record_audit(
    db: Session,
    *,
    action: str,
    outcome: str = "ok",
    channel: str = "rest",
    user_id: Optional[int] = None,
    resource_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
) -> None:
    """Persist a sanitized audit event (never pass raw secrets or bearer tokens)."""
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            outcome=outcome,
            channel=channel,
            resource_id=resource_id,
            detail_json=details or {},
        )
    )
    db.flush()
