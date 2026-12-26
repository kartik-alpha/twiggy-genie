"""Authentication, profile, address, and evaluation-token REST endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_token
from app.db import get_db
from app.models.entities import User
from app.schemas.commerce import (
    AddressCreateRequest,
    AddressOut,
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserOut,
)
from app.services import auth as auth_service

router = APIRouter(prefix="/api", tags=["Auth & Profile"])


@router.post("/auth/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    user, token, token_row = auth_service.register_user(
        db,
        email=payload.email,
        full_name=payload.full_name,
        password=payload.password,
        diet=payload.diet,
        allergens=payload.allergens,
        city=payload.city,
        default_budget=payload.default_budget,
    )
    return AuthResponse(token=token, expires_at=token_row.expires_at, user=UserOut.model_validate(user))


@router.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user, token, token_row = auth_service.login_user(db, email=payload.email, password=payload.password)
    return AuthResponse(token=token, expires_at=token_row.expires_at, user=UserOut.model_validate(user))


@router.post("/auth/logout")
def logout(
    user: User = Depends(get_current_user),
    raw_token: str | None = Depends(get_optional_token),
    db: Session = Depends(get_db),
):
    if raw_token:
        auth_service.revoke_token(db, raw_token, user.id)
    return {"ok": True, "message": "Signed out and token revoked."}


@router.post("/eval/token", response_model=EvalTokenResponse)
def create_eval_token(payload: EvalTokenRequest, db: Session = Depends(get_db)):
    """Exact evaluation contract: creates a fresh isolated user and returns {token}."""
    _user, token, _row = auth_service.create_eval_user_and_token(
        db,
        diet=payload.diet,
        allergens=payload.allergens,
        city=payload.city,
        budget=payload.budget,
    )
    return EvalTokenResponse(token=token)


@router.get("/profile", response_model=UserOut)
def get_profile(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.patch("/profile", response_model=UserOut)
def patch_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    updated = auth_service.update_profile(
        db,
        user,
        full_name=payload.full_name,
        diet=payload.diet,
        allergens=payload.allergens,
        city=payload.city,
        default_budget=payload.default_budget,
    )
    return UserOut.model_validate(updated)


@router.get("/addresses", response_model=list[AddressOut])
def list_addresses(user: User = Depends(get_current_user)):
    return [AddressOut.model_validate(a) for a in user.addresses]


@router.post("/addresses", response_model=AddressOut, status_code=201)
def create_address(
    payload: AddressCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    addr = auth_service.add_address(
        db,
        user,
        label=payload.label,
        line1=payload.line1,
        city=payload.city,
        pincode=payload.pincode,
        lat=payload.lat,
        lng=payload.lng,
        is_default=payload.is_default,
    )
    return AddressOut.model_validate(addr)


@router.post("/addresses/{address_id}/default", response_model=AddressOut)
def set_default(
    address_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    addr = auth_service.set_default_address(db, user, address_id)
    return AddressOut.model_validate(addr)


@router.delete("/addresses/{address_id}")
def remove_address(
    address_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    auth_service.delete_address(db, user, address_id)
    return {"ok": True}
