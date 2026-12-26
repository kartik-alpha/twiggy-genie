"""Security utilities: Argon2id password hashing, opaque SHA-256 hashed tokens, confirmation IDs."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError

_ph = PasswordHasher()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def hash_password(plain: str) -> str:
    return _ph.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, plain)
    except (VerifyMismatchError, InvalidHashError, Exception):
        return False


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def generate_bearer_token(prefix: str = "tg") -> tuple[str, str]:
    """Return (raw_token, sha256_hash). Only sha256_hash is persisted."""
    raw = f"{prefix}_{secrets.token_urlsafe(32)}"
    return raw, sha256_hex(raw)


def generate_confirmation_id() -> tuple[str, str]:
    """Return (raw_confirmation_id, sha256_hash). Cryptographically unpredictable."""
    raw = f"cfm_{secrets.token_urlsafe(24)}"
    return raw, sha256_hex(raw)


def generate_order_id() -> str:
    return f"ORD-{secrets.token_hex(4).upper()}"


def expires_in_minutes(minutes: int) -> datetime:
    return utcnow() + timedelta(minutes=minutes)
