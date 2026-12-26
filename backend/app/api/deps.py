"""API dependencies: Bearer authentication and optional guest/public context."""

from __future__ import annotations

from typing import Optional

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.entities import User
from app.services.auth import authenticate_bearer_token
from app.services.errors import CommerceError


def extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    raw = extract_bearer_token(authorization)
    user = authenticate_bearer_token(db, raw)
    if user is None:
        raise CommerceError(
            "UNAUTHORIZED",
            "Missing, invalid, revoked, or expired bearer token.",
            status_code=401,
        )
    return user


def get_optional_token(authorization: Optional[str] = Header(default=None)) -> Optional[str]:
    return extract_bearer_token(authorization)
