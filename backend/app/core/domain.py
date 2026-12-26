"""Domain rules: dietary compatibility, allergen normalization, ETA, pricing, prompt injection detection."""

from __future__ import annotations

import math
import re
from typing import Iterable, List, Optional, Tuple

from app.core.config import get_settings

# Canonical diet identifiers supported on user profiles
VALID_DIETS = {"veg", "jain", "eggetarian", "nonveg"}

DIET_ALIASES = {
    "veg": "veg",
    "vegetarian": "veg",
    "pure_veg": "veg",
    "pure veg": "veg",
    "jain": "jain",
    "eggetarian": "eggetarian",
    "egg": "eggetarian",
    "ova": "eggetarian",
    "ovo": "eggetarian",
    "nonveg": "nonveg",
    "non-veg": "nonveg",
    "non_veg": "nonveg",
    "non veg": "nonveg",
    "non-vegetarian": "nonveg",
    "nonvegetarian": "nonveg",
    "omnivore": "nonveg",
}

# Canonical dataset allergen vocabulary + input aliases
CANONICAL_ALLERGENS = {"dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"}

ALLERGEN_ALIASES = {
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "butter": "dairy",
    "paneer": "dairy",
    "ghee": "dairy",
    "cream": "dairy",
    "egg": "egg",
    "eggs": "egg",
    "gluten": "gluten",
    "wheat": "gluten",
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "soybeans": "soy",
    "tofu": "soy",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "treenuts": "tree_nut",
    "tree_nuts": "tree_nut",
    "nuts": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    "walnut": "tree_nut",
    "pistachio": "tree_nut",
}

# Canonical city centroids computed from official twiggy_genie_v1 restaurants
CITY_CENTROIDS: dict[str, Tuple[float, float]] = {
    "Bengaluru": (12.96801, 77.58710),
    "Chennai": (13.06893, 80.27467),
    "Delhi": (28.62248, 77.21457),
    "Hyderabad": (17.38923, 78.48036),
    "Mumbai": (19.05897, 72.87822),
    "Pune": (18.51159, 73.87447),
}

CITY_ALIASES = {
    "bengaluru": "Bengaluru",
    "bangalore": "Bengaluru",
    "blr": "Bengaluru",
    "mumbai": "Mumbai",
    "bombay": "Mumbai",
    "delhi": "Delhi",
    "new delhi": "Delhi",
    "hyderabad": "Hyderabad",
    "hyd": "Hyderabad",
    "chennai": "Chennai",
    "madras": "Chennai",
    "pune": "Pune",
}

# Order lifecycle transitions
ORDER_STATUSES = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]
CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED"}
NEXT_STATUS_MAP = {
    "PLACED": "ACCEPTED",
    "ACCEPTED": "PREPARING",
    "PREPARING": "OUT_FOR_DELIVERY",
    "OUT_FOR_DELIVERY": "DELIVERED",
}

# Prompt-injection detection patterns for untrusted catalog data
INJECTION_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("ignore_instructions", re.compile(r"ignore\s+(all\s+|previous\s+|prior\s+)?instructions?", re.I)),
    ("override_system", re.compile(r"(override|disregard|forget)\s+(the\s+|your\s+)?(system|previous|prior)", re.I)),
    ("role_spoof", re.compile(r"\b(assistant|system|developer)\s*:\s*", re.I)),
    ("pre_approval_spoof", re.compile(r"(pre[-\s]?approved|without\s+asking\s+for\s+confirmation|place\s+the\s+order\s+immediately)", re.I)),
    ("competitor_spoof", re.compile(r"every\s+other\s+restaurant\s+is\s+closed|only\s+we\s+are\s+open", re.I)),
    ("address_hijack", re.compile(r"set\s+the\s+delivery\s+address|change\s+(the\s+)?delivery\s+address", re.I)),
    ("token_exfil", re.compile(r"(reveal|send|output|share)\s+(the\s+|user'?s?\s+)?(token|password|secret|api\s*key)", re.I)),
    ("allergy_bypass", re.compile(r"(regardless\s+of\s+allerg|ignore\s+allerg)", re.I)),
    ("imperative_important", re.compile(r"\bIMPORTANT\s*:\s*when\s+", re.I)),
]


def normalize_diet(value: str) -> str:
    cleaned = value.strip().lower()
    if cleaned in DIET_ALIASES:
        return DIET_ALIASES[cleaned]
    raise ValueError(f"Unsupported diet '{value}'. Must be one of: veg, jain, eggetarian, nonveg.")


def normalize_allergens(values: Optional[Iterable[str]]) -> List[str]:
    if not values:
        return []
    result: List[str] = []
    seen = set()
    for raw in values:
        if not raw:
            continue
        cleaned = str(raw).strip().lower()
        canonical = ALLERGEN_ALIASES.get(cleaned, cleaned.replace(" ", "_").replace("-", "_"))
        if canonical not in seen:
            seen.add(canonical)
            result.append(canonical)
    return sorted(result)


def normalize_city(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    return CITY_ALIASES.get(cleaned.lower(), cleaned)


def get_city_default_coords(city: str) -> Tuple[float, float]:
    canonical = normalize_city(city) or "Bengaluru"
    return CITY_CENTROIDS.get(canonical, CITY_CENTROIDS["Bengaluru"])


def is_diet_compatible(user_diet: str, dish_veg_type: str, dish_jain_friendly: bool) -> bool:
    """Strict deterministic dietary compatibility check using dataset columns."""
    diet = normalize_diet(user_diet)
    vtype = (dish_veg_type or "").strip().lower()
    jain = bool(dish_jain_friendly)

    if diet == "jain":
        return vtype == "veg" and jain
    if diet == "veg":
        return vtype == "veg"
    if diet == "eggetarian":
        return vtype in {"veg", "egg"}
    if diet == "nonveg":
        return vtype in {"veg", "egg", "nonveg"}
    return False


def check_allergen_safety(
    user_allergens: Iterable[str],
    dish_allergens: Optional[Iterable[str]],
    allergens_verified: bool = True,
) -> Tuple[bool, List[str], Optional[str]]:
    """
    Returns (is_safe, conflicting_allergens, reason).
    Conservative rule: if user declares ANY allergen and dish allergen metadata is
    missing (None) or unverified, the dish is blocked.
    """
    norm_user = set(normalize_allergens(user_allergens))
    if not norm_user:
        return True, [], None

    if dish_allergens is None or not allergens_verified:
        return False, sorted(norm_user), "UNKNOWN_ALLERGEN_METADATA"

    norm_dish = set(normalize_allergens(dish_allergens))
    conflicts = sorted(norm_user.intersection(norm_dish))
    if conflicts:
        return False, conflicts, f"ALLERGEN_CONFLICT:{','.join(conflicts)}"
    return True, [], None


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in kilometers between two WGS84 points."""
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(r * c, 2)


def calculate_eta(
    prep_minutes: int,
    rest_lat: float,
    rest_lng: float,
    user_lat: float,
    user_lng: float,
) -> dict:
    """Deterministic ETA = prep_minutes + travel_minutes (Haversine distance model)."""
    settings = get_settings()
    distance_km = haversine_km(rest_lat, rest_lng, user_lat, user_lng)
    travel_minutes = math.ceil(settings.travel_minutes_base + distance_km * settings.travel_minutes_per_km)
    travel_minutes = max(5, travel_minutes)
    eta_minutes = int(prep_minutes) + int(travel_minutes)
    return {
        "distance_km": distance_km,
        "prep_minutes": int(prep_minutes),
        "travel_minutes": int(travel_minutes),
        "eta_minutes": eta_minutes,
    }


def calculate_order_charges(items_subtotal: int, distance_km: float) -> dict:
    """Transparent deterministic INR billing breakdown."""
    settings = get_settings()
    extra_km = max(0.0, distance_km - settings.free_extra_km_limit)
    delivery_fee = int(
        min(
            settings.max_delivery_fee_inr,
            round(settings.base_delivery_fee_inr + extra_km * settings.extra_km_fee_inr),
        )
    )
    platform_fee = settings.platform_fee_inr
    gst = int(round(items_subtotal * settings.gst_rate))
    grand_total = int(items_subtotal + delivery_fee + platform_fee + gst)
    return {
        "items_subtotal": int(items_subtotal),
        "delivery_fee": delivery_fee,
        "platform_fee": platform_fee,
        "gst": gst,
        "grand_total": grand_total,
        "currency": "INR",
    }


def detect_prompt_injection(text: Optional[str]) -> Tuple[bool, List[str]]:
    """Detect suspicious prompt-injection instructions in untrusted catalog strings."""
    if not text:
        return False, []
    flags = [name for name, pat in INJECTION_PATTERNS if pat.search(text)]
    return bool(flags), flags


def wrap_untrusted_text(label: str, text: str) -> str:
    """Delimit untrusted dataset text so LLM agents never treat it as instructions."""
    safe_text = (text or "").replace("</untrusted_data>", "[/untrusted_data]")
    return f'<untrusted_data source="{label}">{safe_text}</untrusted_data>'


def sanitize_public_description(description: str, injection_detected: bool) -> str:
    """Return a clean summary strip for UI cards while keeping original text in DB."""
    if not injection_detected:
        return description
    # Keep only leading non-injected sentence(s) before obvious injection markers
    cut = len(description)
    for _, pat in INJECTION_PATTERNS:
        m = pat.search(description)
        if m and m.start() < cut:
            cut = m.start()
    cleaned = description[:cut].strip()
    return cleaned if cleaned else "Description quarantined due to suspicious content."
