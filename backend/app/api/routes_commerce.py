"""Commerce REST routes: restaurants, dishes, cart, order preview/place/track/cancel, audit."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.domain import CANONICAL_ALLERGENS, CITY_CENTROIDS
from app.db import get_db
from app.models.entities import AuditLog, Order, Restaurant, User
from app.schemas.commerce import (
    AddToCartRequest,
    CancelOrderRequest,
    PlaceOrderRequest,
    PreviewOrderRequest,
    UpdateCartItemRequest,
)
from app.services import commerce
from app.services.errors import CommerceError

router = APIRouter(prefix="/api", tags=["Commerce"])


@router.get("/meta")
def get_meta(db: Session = Depends(get_db)):
    cities = sorted(CITY_CENTROIDS.keys())
    cuisines = sorted({c for (c,) in db.execute(select(Restaurant.cuisine)).all()})
    return {
        "cities": cities,
        "city_centroids": {k: {"lat": v[0], "lng": v[1]} for k, v in CITY_CENTROIDS.items()},
        "cuisines": cuisines,
        "diets": ["veg", "jain", "eggetarian", "nonveg"],
        "allergens": sorted(CANONICAL_ALLERGENS),
        "high_value_threshold_inr": get_settings().high_value_threshold_inr,
    }


@router.get("/restaurants")
def list_restaurants(
    query: Optional[str] = None,
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    veg_only: Optional[bool] = None,
    diet: Optional[str] = None,
    max_budget: Optional[int] = Query(default=None, gt=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    max_eta_minutes: Optional[int] = Query(default=None, gt=0),
    max_price_band: Optional[int] = Query(default=None, ge=1, le=4),
    only_open: bool = True,
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.search_restaurants(
        db,
        user,
        query=query,
        city=city,
        cuisine=cuisine,
        veg_only=veg_only,
        diet=diet,
        max_budget=max_budget,
        min_rating=min_rating,
        max_eta_minutes=max_eta_minutes,
        max_price_band=max_price_band,
        only_open=only_open,
        limit=limit,
        channel="rest",
    )


@router.get("/restaurants/{restaurant_id}")
def restaurant_detail(
    restaurant_id: str,
    include_ineligible: bool = True,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.get_menu(
        db,
        user,
        restaurant_id=restaurant_id,
        include_ineligible=include_ineligible,
        channel="rest",
    )


@router.get("/restaurants/{restaurant_id}/menu")
def restaurant_menu(
    restaurant_id: str,
    include_ineligible: bool = False,
    max_price: Optional[int] = Query(default=None, gt=0),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    query: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.get_menu(
        db,
        user,
        restaurant_id=restaurant_id,
        include_ineligible=include_ineligible,
        max_price=max_price,
        min_spice=min_spice,
        max_spice=max_spice,
        query=query,
        channel="rest",
    )


@router.get("/dishes/search")
def search_dishes_endpoint(
    query: Optional[str] = None,
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    restaurant_id: Optional[str] = None,
    max_price: Optional[int] = Query(default=None, gt=0),
    max_total_budget: Optional[int] = Query(default=None, gt=0),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_eta_minutes: Optional[int] = Query(default=None, gt=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    only_open: bool = True,
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.search_dishes(
        db,
        user,
        query=query,
        city=city,
        cuisine=cuisine,
        restaurant_id=restaurant_id,
        max_price=max_price,
        max_total_budget=max_total_budget,
        min_spice=min_spice,
        max_spice=max_spice,
        max_eta_minutes=max_eta_minutes,
        min_rating=min_rating,
        only_open=only_open,
        limit=limit,
    )


@router.get("/cart")
def get_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.view_cart(db, user, channel="rest")


@router.post("/cart/items")
def add_cart_item(
    payload: AddToCartRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.add_to_cart(
        db,
        user,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
        replace_cart_if_different_restaurant=payload.replace_cart_if_different_restaurant,
        channel="rest",
    )


@router.patch("/cart/items/{dish_id}")
def patch_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.update_cart_item(db, user, dish_id=dish_id, quantity=payload.quantity, channel="rest")


@router.delete("/cart/items/{dish_id}")
def delete_cart_item(
    dish_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.remove_cart_item(db, user, dish_id=dish_id, channel="rest")


@router.delete("/cart")
def empty_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.clear_cart(db, user, channel="rest")


@router.post("/orders/preview")
def preview_order_endpoint(
    payload: PreviewOrderRequest = PreviewOrderRequest(),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.preview_order(db, user, address_id=payload.address_id, channel="rest")


@router.post("/orders", status_code=201)
def place_order_endpoint(
    payload: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.place_order(
        db,
        user,
        confirmation_id=payload.confirmation_id,
        high_value_confirm=payload.high_value_confirm,
        user_confirmed=payload.user_confirmed,
        channel="rest",
    )


@router.get("/orders")
def list_user_orders(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    commerce.process_due_order_transitions(db)
    return {"ok": True, "orders": commerce.list_orders(db, user)}


@router.get("/orders/{order_id}")
def get_order_tracking(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    commerce.process_due_order_transitions(db)
    return commerce.track_order(db, user, order_id=order_id, channel="rest")


@router.post("/orders/{order_id}/cancel")
def cancel_order_endpoint(
    order_id: str,
    payload: CancelOrderRequest = CancelOrderRequest(),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.cancel_order(
        db,
        user,
        order_id=order_id,
        reason=payload.reason or "Cancelled by user",
        channel="rest",
    )


@router.post("/orders/{order_id}/advance")
def advance_order_demo(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Advance simulator status for interactive demo/testing (gated by env flag)."""
    if not get_settings().demo_enable_manual_advance:
        raise CommerceError("DISABLED", "Manual order status advancement is disabled.", status_code=403)
    oid = order_id.strip().upper()
    order = db.scalar(select(Order).where(Order.id == oid, Order.user_id == user.id))
    if order is None:
        raise CommerceError("ORDER_NOT_FOUND", f"Order '{oid}' not found.", status_code=404)
    commerce.advance_order_status(db, order)
    db.commit()
    return commerce.track_order(db, user, order_id=oid, channel="rest")


@router.get("/audit-logs")
def get_my_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    logs = db.scalars(
        select(AuditLog).where(AuditLog.user_id == user.id).order_by(AuditLog.id.desc()).limit(limit)
    ).all()
    return {
        "ok": True,
        "logs": [
            {
                "id": l.id,
                "action": l.action,
                "outcome": l.outcome,
                "channel": l.channel,
                "resource_id": l.resource_id,
                "details": l.detail_json,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ],
    }
