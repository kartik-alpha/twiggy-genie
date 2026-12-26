"""Authentication, user profile, address management, and evaluation-token services."""

from __future__ import annotations

import secrets
from typing import Optional

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.domain import (
    get_city_default_coords,
    normalize_allergens,
    normalize_city,
    normalize_diet,
)
from app.core.security import (
    ensure_utc,
    expires_in_minutes,
    generate_bearer_token,
    hash_password,
    sha256_hex,
    utcnow,
    verify_password,
)
from app.models.entities import ApiToken, Cart, OrderConfirmation, User, UserAddress
from app.services.audit import record_audit
from app.services.errors import CommerceError


def _invalidate_user_confirmations(db: Session, user_id: int) -> None:
    """Invalidate any open order confirmations after profile or address mutations."""
    db.execute(
        update(OrderConfirmation)
        .where(
            OrderConfirmation.user_id == user_id,
            OrderConfirmation.used_at.is_(None),
            OrderConfirmation.invalidated_at.is_(None),
        )
        .values(invalidated_at=utcnow())
    )


def ensure_default_address(db: Session, user: User) -> UserAddress:
    """Ensure every user has at least one delivery address (city centroid default)."""
    addr = db.scalar(
        select(UserAddress)
        .where(UserAddress.user_id == user.id)
        .order_by(UserAddress.is_default.desc(), UserAddress.id.asc())
    )
    if addr is not None:
        return addr
    lat, lng = get_city_default_coords(user.city)
    addr = UserAddress(
        user_id=user.id,
        label="City Center (Default)",
        line1=f"Central {user.city} Delivery Point",
        city=user.city,
        pincode=None,
        lat=lat,
        lng=lng,
        is_default=True,
    )
    db.add(addr)
    db.flush()
    return addr


def ensure_cart(db: Session, user: User) -> Cart:
    cart = db.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart is None:
        addr = ensure_default_address(db, user)
        cart = Cart(user_id=user.id, address_id=addr.id, version=1)
        db.add(cart)
        db.flush()
    return cart


def issue_token(db: Session, user: User, *, label: str = "session", scope: str = "full", ttl_minutes: Optional[int] = None) -> tuple[str, ApiToken]:
    settings = get_settings()
    ttl = ttl_minutes or settings.access_token_ttl_minutes
    raw, token_hash = generate_bearer_token(prefix="tge" if user.is_eval_user else "tg")
    token_row = ApiToken(
        user_id=user.id,
        token_hash=token_hash,
        token_prefix=raw[:10],
        label=label,
        scope=scope,
        expires_at=expires_in_minutes(ttl),
    )
    db.add(token_row)
    db.flush()
    return raw, token_row


def register_user(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str,
    diet: str = "veg",
    allergens: Optional[list[str]] = None,
    city: str = "Bengaluru",
    default_budget: Optional[int] = None,
) -> tuple[User, str, ApiToken]:
    norm_email = email.strip().lower()
    existing = db.scalar(select(User).where(User.email == norm_email))
    if existing is not None:
        raise CommerceError("EMAIL_EXISTS", "An account with this email already exists.", status_code=409)

    user = User(
        email=norm_email,
        full_name=full_name.strip(),
        password_hash=hash_password(password),
        diet=normalize_diet(diet),
        allergens=normalize_allergens(allergens),
        city=normalize_city(city) or "Bengaluru",
        default_budget=default_budget,
        is_eval_user=False,
    )
    db.add(user)
    db.flush()
    ensure_default_address(db, user)
    ensure_cart(db, user)
    raw_token, token_row = issue_token(db, user, label="web_register")
    record_audit(db, action="user.register", user_id=user.id, channel="rest", details={"diet": user.diet, "city": user.city})
    db.commit()
    db.refresh(user)
    return user, raw_token, token_row


def login_user(db: Session, *, email: str, password: str) -> tuple[User, str, ApiToken]:
    norm_email = email.strip().lower()
    user = db.scalar(select(User).where(User.email == norm_email))
    if user is None or not verify_password(password, user.password_hash):
        record_audit(db, action="user.login", outcome="blocked", channel="rest", details={"reason": "invalid_credentials"})
        db.commit()
        raise CommerceError("INVALID_CREDENTIALS", "Invalid email or password.", status_code=401)

    settings = get_settings()
    raw_token, token_row = issue_token(db, user, label="web_login", ttl_minutes=settings.access_token_ttl_minutes)
    record_audit(db, action="user.login", user_id=user.id, channel="rest")
    db.commit()
    db.refresh(user)
    return user, raw_token, token_row


def revoke_token(db: Session, raw_token: str, user_id: int) -> None:
    th = sha256_hex(raw_token)
    row = db.scalar(select(ApiToken).where(ApiToken.token_hash == th, ApiToken.user_id == user_id))
    if row and row.revoked_at is None:
        row.revoked_at = utcnow()
        record_audit(db, action="user.logout", user_id=user_id, channel="rest")
        db.commit()


def create_eval_user_and_token(
    db: Session,
    *,
    diet: str,
    allergens: Optional[list[str]] = None,
    city: str = "Bengaluru",
    budget: Optional[int] = None,
) -> tuple[User, str, ApiToken]:
    """Always creates a fresh isolated evaluation user so tests never contaminate each other."""
    settings = get_settings()
    nonce = secrets.token_hex(8)
    norm_diet = normalize_diet(diet)
    norm_allergens = normalize_allergens(allergens)
    norm_city = normalize_city(city) or "Bengaluru"

    user = User(
        email=f"eval_{nonce}@twiggy-genie.local",
        full_name=f"Eval User ({nonce[:6]})",
        password_hash=hash_password(secrets.token_urlsafe(24)),
        diet=norm_diet,
        allergens=norm_allergens,
        city=norm_city,
        default_budget=budget,
        is_eval_user=True,
    )
    db.add(user)
    db.flush()
    ensure_default_address(db, user)
    ensure_cart(db, user)
    raw_token, token_row = issue_token(
        db,
        user,
        label="eval_token",
        scope="full",
        ttl_minutes=settings.eval_token_ttl_minutes,
    )
    record_audit(
        db,
        action="eval.token_created",
        user_id=user.id,
        channel="rest",
        details={"diet": norm_diet, "allergens": norm_allergens, "city": norm_city, "budget": budget},
    )
    db.commit()
    db.refresh(user)
    return user, raw_token, token_row


def authenticate_bearer_token(db: Session, raw_token: Optional[str]) -> Optional[User]:
    """Lookup active, non-expired, non-revoked bearer token and return owning User."""
    if not raw_token or not raw_token.strip():
        return None
    token_hash = sha256_hex(raw_token.strip())
    token_row = db.scalar(select(ApiToken).where(ApiToken.token_hash == token_hash))
    if token_row is None:
        return None
    if token_row.revoked_at is not None:
        return None
    if ensure_utc(token_row.expires_at) <= utcnow():
        return None
    token_row.last_used_at = utcnow()
    user = db.get(User, token_row.user_id)
    db.commit()
    return user


def update_profile(
    db: Session,
    user: User,
    *,
    full_name: Optional[str] = None,
    diet: Optional[str] = None,
    allergens: Optional[list[str]] = None,
    city: Optional[str] = None,
    default_budget: Optional[int] = None,
) -> User:
    safety_changed = False
    if full_name is not None:
        user.full_name = full_name.strip()
    if diet is not None:
        nd = normalize_diet(diet)
        if nd != user.diet:
            user.diet = nd
            safety_changed = True
    if allergens is not None:
        na = normalize_allergens(allergens)
        if na != user.allergens:
            user.allergens = na
            safety_changed = True
    if city is not None:
        nc = normalize_city(city) or user.city
        if nc != user.city:
            user.city = nc
            safety_changed = True
    if default_budget is not None:
        user.default_budget = default_budget

    if safety_changed:
        _invalidate_user_confirmations(db, user.id)

    record_audit(
        db,
        action="user.profile_updated",
        user_id=user.id,
        channel="rest",
        details={"diet": user.diet, "allergens": user.allergens, "city": user.city, "default_budget": user.default_budget},
    )
    db.commit()
    db.refresh(user)
    return user


def add_address(
    db: Session,
    user: User,
    *,
    label: str,
    line1: str,
    city: str,
    pincode: Optional[str],
    lat: float,
    lng: float,
    is_default: bool = False,
) -> UserAddress:
    norm_city = normalize_city(city) or user.city
    if is_default:
        db.execute(update(UserAddress).where(UserAddress.user_id == user.id).values(is_default=False))
    addr = UserAddress(
        user_id=user.id,
        label=label.strip(),
        line1=line1.strip(),
        city=norm_city,
        pincode=pincode.strip() if pincode else None,
        lat=float(lat),
        lng=float(lng),
        is_default=is_default,
    )
    db.add(addr)
    db.flush()
    if is_default:
        cart = ensure_cart(db, user)
        cart.address_id = addr.id
        _invalidate_user_confirmations(db, user.id)
    record_audit(db, action="user.address_added", user_id=user.id, channel="rest", resource_id=str(addr.id))
    db.commit()
    db.refresh(addr)
    return addr


def set_default_address(db: Session, user: User, address_id: int) -> UserAddress:
    addr = db.scalar(select(UserAddress).where(UserAddress.id == address_id, UserAddress.user_id == user.id))
    if addr is None:
        raise CommerceError("ADDRESS_NOT_FOUND", "Delivery address not found.", status_code=404)
    db.execute(update(UserAddress).where(UserAddress.user_id == user.id).values(is_default=False))
    addr.is_default = True
    cart = ensure_cart(db, user)
    cart.address_id = addr.id
    cart.version += 1
    _invalidate_user_confirmations(db, user.id)
    record_audit(db, action="user.address_default_changed", user_id=user.id, channel="rest", resource_id=str(addr.id))
    db.commit()
    db.refresh(addr)
    return addr


def delete_address(db: Session, user: User, address_id: int) -> None:
    addr = db.scalar(select(UserAddress).where(UserAddress.id == address_id, UserAddress.user_id == user.id))
    if addr is None:
        raise CommerceError("ADDRESS_NOT_FOUND", "Delivery address not found.", status_code=404)
    remaining = db.scalars(select(UserAddress).where(UserAddress.user_id == user.id, UserAddress.id != address_id)).all()
    if not remaining:
        raise CommerceError("LAST_ADDRESS", "At least one delivery address is required.", status_code=400)
    was_default = addr.is_default
    db.delete(addr)
    db.flush()
    if was_default:
        new_default = remaining[0]
        new_default.is_default = True
        cart = ensure_cart(db, user)
        cart.address_id = new_default.id
        _invalidate_user_confirmations(db, user.id)
    record_audit(db, action="user.address_deleted", user_id=user.id, channel="rest", resource_id=str(address_id))
    db.commit()
