"""Real DB-backed personalization derived strictly from authenticated user's actual order history."""

from __future__ import annotations

from collections import Counter
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Order, OrderItem, Restaurant, User


def get_time_of_day_meal() -> tuple[str, str]:
    hour = datetime.now().hour
    if 5 <= hour < 11:
        return "morning", "breakfast"
    if 11 <= hour < 16:
        return "afternoon", "lunch"
    if 16 <= hour < 19:
        return "evening", "snacks"
    return "night", "dinner"


def build_personalization_context(db: Session, user: User) -> dict[str, Any]:
    """Summarize actual past orders (never fabricates history)."""
    orders = db.scalars(
        select(Order)
        .where(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(Order.created_at.desc())
        .limit(20)
    ).all()

    tod, suggested_meal = get_time_of_day_meal()
    if not orders:
        return {
            "has_history": False,
            "order_count": 0,
            "favorite_cuisine": None,
            "usual_order": None,
            "frequent_dish_ids": [],
            "time_of_day": tod,
            "suggested_meal": suggested_meal,
            "greeting": f"Good {tod}, {user.full_name.split()[0]}! What are you craving for {suggested_meal}?",
        }

    cuisine_counter: Counter[str] = Counter()
    rest_counter: Counter[str] = Counter()
    dish_counter: Counter[str] = Counter()
    dish_meta: dict[str, dict[str, Any]] = {}

    for o in orders:
        rest = db.get(Restaurant, o.restaurant_id)
        if rest:
            cuisine_counter[rest.cuisine] += 1
            rest_counter[rest.id] += 1
        items = db.scalars(select(OrderItem).where(OrderItem.order_id == o.id)).all()
        for it in items:
            dish_counter[it.dish_id] += it.quantity
            dish_meta[it.dish_id] = {
                "dish_id": it.dish_id,
                "dish_name": it.dish_name,
                "restaurant_id": o.restaurant_id,
                "restaurant_name": rest.name if rest else o.restaurant_id,
                "last_unit_price": it.unit_price,
            }

    fav_cuisine = cuisine_counter.most_common(1)[0][0] if cuisine_counter else None
    top_dish_id = dish_counter.most_common(1)[0][0] if dish_counter else None
    usual = dish_meta.get(top_dish_id) if top_dish_id else None

    if usual:
        greeting = (
            f"Welcome back, {user.full_name.split()[0]}! Want your usual "
            f"**{usual['dish_name']}** from **{usual['restaurant_name']}**, or something different for {suggested_meal}?"
        )
    else:
        greeting = f"Welcome back, {user.full_name.split()[0]}! Ready for {suggested_meal}?"

    return {
        "has_history": True,
        "order_count": len(orders),
        "favorite_cuisine": fav_cuisine,
        "usual_order": usual,
        "frequent_dish_ids": [d for d, _ in dish_counter.most_common(5)],
        "time_of_day": tod,
        "suggested_meal": suggested_meal,
        "greeting": greeting,
    }
