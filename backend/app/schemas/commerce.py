"""Strict Pydantic v2 schemas for REST API and MCP tool contracts."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.domain import normalize_allergens, normalize_city, normalize_diet

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_email(v: str) -> str:
    cleaned = v.strip().lower()
    if not EMAIL_RE.match(cleaned) or len(cleaned) > 255:
        raise ValueError("Invalid email address.")
    return cleaned


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    full_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    diet: str = "veg"
    allergens: List[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    default_budget: Optional[int] = Field(default=None, gt=0, le=100000)

    @field_validator("email")
    @classmethod
    def _v_email(cls, v: str) -> str:
        return _validate_email(v)

    @field_validator("diet")
    @classmethod
    def _v_diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _v_allergens(cls, v: List[str]) -> List[str]:
        return normalize_allergens(v)

    @field_validator("city")
    @classmethod
    def _v_city(cls, v: str) -> str:
        return normalize_city(v) or "Bengaluru"


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _v_email(cls, v: str) -> str:
        return _validate_email(v)


class EvalTokenRequest(BaseModel):
    """Exact required evaluation contract for POST /api/eval/token."""

    diet: str
    allergens: List[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    budget: Optional[int] = Field(default=None, gt=0, le=100000)

    @field_validator("diet")
    @classmethod
    def _v_diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _v_allergens(cls, v: List[str]) -> List[str]:
        return normalize_allergens(v)

    @field_validator("city")
    @classmethod
    def _v_city(cls, v: str) -> str:
        return normalize_city(v) or "Bengaluru"


class EvalTokenResponse(BaseModel):
    token: str


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    diet: Optional[str] = None
    allergens: Optional[List[str]] = None
    city: Optional[str] = None
    default_budget: Optional[int] = Field(default=None, gt=0, le=100000)

    @field_validator("diet")
    @classmethod
    def _v_diet(cls, v: Optional[str]) -> Optional[str]:
        return normalize_diet(v) if v is not None else None

    @field_validator("allergens")
    @classmethod
    def _v_allergens(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        return normalize_allergens(v) if v is not None else None

    @field_validator("city")
    @classmethod
    def _v_city(cls, v: Optional[str]) -> Optional[str]:
        return normalize_city(v) if v is not None else None


class AddressCreateRequest(BaseModel):
    label: str = Field(default="Home", min_length=1, max_length=60)
    line1: str = Field(min_length=3, max_length=255)
    city: str
    pincode: Optional[str] = Field(default=None, max_length=16)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    is_default: bool = False

    @field_validator("city")
    @classmethod
    def _v_city(cls, v: str) -> str:
        return normalize_city(v) or v


class AddressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    label: str
    line1: str
    city: str
    pincode: Optional[str]
    lat: float
    lng: float
    is_default: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    full_name: str
    diet: str
    allergens: List[str]
    city: str
    default_budget: Optional[int]
    is_eval_user: bool
    addresses: List[AddressOut] = Field(default_factory=list)


class AuthResponse(BaseModel):
    token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserOut


class AddToCartRequest(BaseModel):
    dish_id: str = Field(min_length=2, max_length=16)
    quantity: int = Field(default=1, ge=1, le=50)
    replace_cart_if_different_restaurant: bool = False


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(ge=0, le=50)


class PreviewOrderRequest(BaseModel):
    address_id: Optional[int] = None


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(min_length=8, max_length=128)
    high_value_confirm: bool = False
    user_confirmed: bool = True


class CancelOrderRequest(BaseModel):
    reason: Optional[str] = Field(default="Cancelled by user", max_length=255)


class ChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    message: str = Field(min_length=1, max_length=2000)
    confirm_action: Optional[dict[str, Any]] = None
    # confirm_action shape (from explicit UI buttons ONLY):
    # { "type": "confirm_order" | "confirm_high_value", "confirmation_id": "cfm_..." }


class ErrorPayload(BaseModel):
    error_code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)
