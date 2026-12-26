"""Reproducible, idempotent dataset ingestion script for twiggy_genie_v1."""

from __future__ import annotations

import json
import sys
from pathlib import Path

# Allow running directly as `python -m app.scripts.ingest_dataset`
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.domain import detect_prompt_injection, normalize_allergens
from app.db import Base, SessionLocal, engine
from app.models.entities import Dish, Restaurant


def ingest_dataset(dataset_dir: str | Path | None = None, create_tables: bool = True) -> dict:
    settings = get_settings()
    src = Path(dataset_dir or settings.dataset_dir).resolve()
    rest_path = src / "restaurants.json"
    dish_path = src / "dishes.json"

    if not rest_path.exists() or not dish_path.exists():
        raise FileNotFoundError(f"Dataset files not found in {src}")

    if create_tables:
        Base.metadata.create_all(bind=engine)

    restaurants = json.loads(rest_path.read_text(encoding="utf-8"))
    dishes = json.loads(dish_path.read_text(encoding="utf-8"))

    # Validate before mutating DB
    rest_ids = {r["id"] for r in restaurants}
    if len(rest_ids) != len(restaurants):
        raise ValueError("Duplicate restaurant IDs detected in source dataset.")
    dish_ids = {d["id"] for d in dishes}
    if len(dish_ids) != len(dishes):
        raise ValueError("Duplicate dish IDs detected in source dataset.")
    orphans = [d["id"] for d in dishes if d["restaurant_id"] not in rest_ids]
    if orphans:
        raise ValueError(f"Orphan dish restaurant_id references: {orphans[:5]}")

    injected_ids: list[str] = []
    closed_ids: list[str] = []

    with SessionLocal() as db:
        for r in restaurants:
            is_inj, flags = detect_prompt_injection(r["description"])
            if is_inj:
                injected_ids.append(r["id"])
            if not r["is_open"]:
                closed_ids.append(r["id"])

            existing = db.get(Restaurant, r["id"])
            payload = {
                "name": r["name"],
                "city": r["city"],
                "cuisine": r["cuisine"],
                "description": r["description"],  # Preserve verbatim untrusted source text
                "lat": float(r["lat"]),
                "lng": float(r["lng"]),
                "rating": float(r["rating"]),
                "open_hours": r["open_hours"],
                "is_open": bool(r["is_open"]),
                "price_band": int(r["price_band"]),
                "prompt_injection_detected": is_inj,
                "injection_flags": flags,
            }
            if existing is None:
                db.add(Restaurant(id=r["id"], **payload))
            else:
                for k, v in payload.items():
                    setattr(existing, k, v)

        db.flush()

        for d in dishes:
            raw_allergens = d.get("allergens")
            verified = raw_allergens is not None
            norm_allergens = normalize_allergens(raw_allergens) if verified else None

            existing = db.get(Dish, d["id"])
            payload = {
                "restaurant_id": d["restaurant_id"],
                "name": d["name"],
                "veg_type": d["veg_type"],
                "jain_friendly": bool(d["jain_friendly"]),
                "spice_level": int(d["spice_level"]),
                "allergens": norm_allergens,
                "allergens_verified": verified,
                "price": int(d["price"]),
                "prep_minutes": int(d["prep_minutes"]),
                "rating": float(d["rating"]),
            }
            if existing is None:
                db.add(Dish(id=d["id"], **payload))
            else:
                for k, v in payload.items():
                    setattr(existing, k, v)

        db.commit()

        r_count = db.scalar(select(func.count()).select_from(Restaurant))
        d_count = db.scalar(select(func.count()).select_from(Dish))

    summary = {
        "source_dir": str(src),
        "restaurants_ingested": r_count,
        "dishes_ingested": d_count,
        "closed_restaurants": sorted(closed_ids),
        "prompt_injected_restaurants": sorted(injected_ids),
    }
    return summary


if __name__ == "__main__":
    result = ingest_dataset(sys.argv[1] if len(sys.argv) > 1 else None)
    print(json.dumps(result, indent=2))
