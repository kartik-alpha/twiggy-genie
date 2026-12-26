"""Natural Language Understanding (NLU) module for Twiggy Genie (English + Hinglish).

Extracts structured intents, constraints, multi-turn delta updates, and language cues
without ever mutating or weakening hard backend user profile safety restrictions.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional

from app.core.domain import ALLERGEN_ALIASES, CITY_ALIASES, normalize_allergens

WORD_NUMBERS = {
    "one": 1, "a": 1, "an": 1, "ek": 1,
    "two": 2, "double": 2, "do": 2,
    "three": 3, "triple": 3, "teen": 3,
    "four": 4, "char": 4, "chaar": 4,
    "five": 5, "paanch": 5, "panch": 5,
    "six": 6, "chhe": 6,
    "seven": 7, "saat": 7,
    "eight": 8, "aath": 8,
    "nine": 9, "nau": 9,
    "ten": 10, "das": 10,
}

HINGLISH_MARKERS = re.compile(
    r"\b(bhai|yaar|dost|kuch|kar|karo|kardo|kar\s+de|chahiye|dikhao|dikha|bhej|bata|batao|"
    r"mera|meri|mere|tum|mujhe|hum|sasta|sasti|kam|zyada|teekha|teekhi|tikha|mirch|bina|"
    r"nahi|mat|haan|aur|hata|hatao|bhook|bhookh|khana|khaana|banao|wala|wali|wale|"
    r"mein|ke|ka|ki|hai|he|abhi|thoda|thodi|kahan|kaha|rehne|badal|badlo|rupaye|rs)\b",
    re.I,
)

KNOWN_DISH_TERMS = [
    "mysore masala dosa",
    "masala dosa",
    "paneer butter masala",
    "paneer tikka salad",
    "paneer biryani",
    "hyderabadi chicken biryani",
    "chicken biryani",
    "mutton biryani",
    "egg biryani",
    "veg dum biryani",
    "chicken kathi roll",
    "egg fried rice",
    "schezwan fried rice",
    "fried rice",
    "hakka noodles",
    "noodles",
    "veg manchurian",
    "manchurian",
    "chilli paneer",
    "kadai paneer",
    "butter chicken",
    "chettinad chicken",
    "grilled chicken bowl",
    "rogan josh",
    "prawn curry",
    "crab masala",
    "fish fry",
    "kung pao chicken",
    "dal makhani",
    "aloo paratha",
    "chole bhature",
    "idli sambar",
    "medu vada",
    "rava upma",
    "lemon rice",
    "jeera rice",
    "millet khichdi",
    "quinoa salad",
    "sprouts chaat",
    "pani puri",
    "bhel puri",
    "pav bhaji",
    "vada pav",
    "dabeli",
    "veg thali",
    "gulab jamun",
    "rasmalai",
    "fruit custard",
    "chocolate brownie",
    "peanut chikki",
]

CUISINE_KEYWORDS = {
    "south indian": "South Indian",
    "north indian": "North Indian",
    "chinese": "Chinese",
    "biryani": "Biryani",
    "street food": "Street Food",
    "chaat": "Street Food",
    "healthy": "Healthy",
    "dessert": "Desserts",
    "desserts": "Desserts",
    "sweet": "Desserts",
    "meetha": "Desserts",
    "seafood": "Seafood",
}

VAGUE_EXACT = re.compile(
    r"^\s*(something\s+nice|anything\s+good|surprise\s+me|food|khana|khaana|i'?m\s+hungry|"
    r"hungry|bhook\s+lagi\s+hai|recommend\s+something|hi|hello|hey|namaste|help|"
    r"what\s+should\s+i\s+eat|suggest\s+something|order\s+something(\s+for\s+me)?|"
    r"kuch\s+bhi\s+batao?)[.!?]*\s*$",
    re.I,
)

DESSERT_KEYWORDS = ("gulab", "rasmalai", "custard", "brownie", "chikki")
HEALTHY_KEYWORDS = ("salad", "khichdi", "sprouts", "idli", "upma", "grilled chicken", "quinoa", "custard")
LIGHT_KEYWORDS = ("idli", "upma", "khichdi", "salad", "sprouts", "custard", "jeera rice", "lemon rice", "vada")


@dataclass
class ParsedTurn:
    raw: str
    language: str = "en"  # "en" | "hinglish"
    intent: str = "recommend"
    city: Optional[str] = None
    cuisine: Optional[str] = None
    food_category: Optional[str] = None  # healthy | light | complete_meal | less_oil | dessert | dinner | lunch | breakfast
    diet_override: Optional[str] = None  # jain | veg | eggetarian | nonveg (only tightens or informs)
    extra_allergens: list[str] = field(default_factory=list)
    max_total: Optional[int] = None
    keep_same_budget: bool = False
    min_spice: Optional[int] = None
    max_spice: Optional[int] = None
    spice_delta: Optional[int] = None  # -1 = less spicy, +1 = spicier
    max_eta_minutes: Optional[int] = None
    quantity: Optional[int] = None
    quantity_delta: Optional[int] = None  # +1 for "add one more"
    dish_query: Optional[str] = None
    restaurant_hint: Optional[str] = None
    remove_target: Optional[str] = None
    replace_target: Optional[str] = None
    special_instructions: Optional[str] = None
    sort_preference: Optional[str] = None  # rating | cheapest | fastest
    wants_more_options: bool = False
    wants_different: bool = False
    order_id_hint: Optional[str] = None


def detect_language(text: str) -> str:
    hits = len(HINGLISH_MARKERS.findall(text))
    return "hinglish" if hits >= 2 or re.search(r"\b(bhai|yaar|kardo|dikhao|chahiye|bhookh|sasta|teekha|rehne\s+de)\b", text, re.I) else "en"


def parse_quantity(text: str) -> Optional[int]:
    t = text.lower()
    m = re.search(r"\b(?:make\s+it|order|add|get\s+me|want|qty|quantity)\s+(\d{1,2})\b", t)
    if m:
        return int(m.group(1))
    m2 = re.search(r"\bfor\s+(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\b", t)
    if m2:
        raw = m2.group(1)
        return int(raw) if raw.isdigit() else WORD_NUMBERS.get(raw)
    m3 = re.search(
        r"\b(\d{1,2})\s+(?:[a-z]+\s+){0,3}(?:biryani|dosa|roll|rice|noodle|paneer|idli|vada|paratha|curry|salad|brownie|jamun|rasmalai|custard|chikki|thali)",
        t,
    )
    if m3:
        return int(m3.group(1))
    m4 = re.search(r"\b(?:make\s+it|kar\s*do|kardo|kar\s+de)\s+(one|two|three|four|five|six|ek|do|teen|char|\d{1,2})\b", t)
    if m4:
        raw = m4.group(1)
        return int(raw) if raw.isdigit() else WORD_NUMBERS.get(raw)
    m5 = re.search(r"\b(ek|do|teen|char|paanch)\s+(?:kar|aur|plate|order)\b", t)
    if m5:
        return WORD_NUMBERS.get(m5.group(1))
    return None


def parse_user_message(text: str, *, has_cart: bool, user_allergens: list[str]) -> ParsedTurn:
    msg = (text or "").strip()
    low = msg.lower().strip(" .!?")
    p = ParsedTurn(raw=msg, language=detect_language(msg))

    # Extract order ID if present
    m_oid = re.search(r"(ORD-[A-F0-9]{8})", msg, re.I)
    if m_oid:
        p.order_id_hint = m_oid.group(1).upper()

    # Special instructions
    m_spec = re.search(r"\b(?:without\s+onion\s+(?:and|&)\s+garlic|no\s+onion\s+no\s+garlic|less\s+oil|kam\s+tel|extra\s+crispy|no\s+msg|no\s+coriander)\b", low)
    if m_spec:
        p.special_instructions = m_spec.group(0)

    # Budget / max total
    m_bud = re.search(
        r"\b(?:under|below|max|within|less\s+than|upto|up\s+to|budget\s*(?:of|is|to|mein)?|change\s+budget\s+to)\s*(?:rs\.?|inr|₹)?\s*(\d{2,5})\b",
        low,
    )
    if m_bud:
        p.max_total = int(m_bud.group(1))
    if re.search(r"\b(same\s+budget|keep\s+the\s+same\s+budget|usi\s+budget)\b", low):
        p.keep_same_budget = True

    # ETA
    m_eta = re.search(r"\b(?:in|within|under|arrives?\s+in)\s*(\d{1,3})\s*(?:min|mins|minutes)\b", low)
    if m_eta:
        p.max_eta_minutes = int(m_eta.group(1))

    # City
    for alias, canon in CITY_ALIASES.items():
        if re.search(rf"\bin\s+{re.escape(alias)}\b", low):
            p.city = canon
            break

    # Diet override / preference cues
    if re.search(r"\b(actually[,\s]+(?:make\s+it\s+)?jain|make\s+it\s+jain|jain\s+food|jain\s+khana|without\s+onion\s+(?:and|&)\s+garlic|no\s+onion\s+no\s+garlic)\b", low):
        p.diet_override = "jain"
    elif re.search(r"\b(i\s+am\s+vegetarian|make\s+it\s+veg|pure\s+veg|vegetarian\s+food|veg\s+food|veg\s+chahiye)\b", low):
        p.diet_override = "veg"
    elif re.search(r"\b(eggetarian)\b", low):
        p.diet_override = "eggetarian"
    elif re.search(r"\b(non[\s-]?veg\s+(?:food|request|meal|options?)|nonveg)\b", low):
        p.diet_override = "nonveg"

    # Extra allergen extraction from message
    extra_alg: list[str] = []
    for alias, canon in ALLERGEN_ALIASES.items():
        if (
            re.search(rf"\b(?:no|without|free\s+of|allergic\s+to|avoid|bina)\s+{re.escape(alias)}\b", low)
            or re.search(rf"\b{re.escape(alias)}[\s-]free\b", low)
            or re.search(rf"\b{re.escape(alias)}\s+nahi\b", low)
        ):
            extra_alg.append(canon)
    p.extra_allergens = normalize_allergens(extra_alg)

    # Spice preferences
    if re.search(r"\b(less\s+spicy|make\s+it\s+less\s+spicy|kam\s+teekha|kam\s+tikha|kam\s+mirch|milder|not\s+(?:too\s+)?spicy|low\s+spice)\b", low):
        p.spice_delta = -1
        p.max_spice = 2
    elif re.search(r"\b(extra\s+spicy|very\s+spicy|super\s+spicy|bahut\s+teekha|zyada\s+teekha)\b", low):
        p.min_spice = 4
    elif re.search(r"\b(spicy|hot|fiery|teekha|teekhi|tikha|spicier)\b", low):
        p.min_spice = 3
        if "spicier" in low:
            p.spice_delta = 1
    elif re.search(r"\b(mild|light)\b", low):
        p.max_spice = 2

    # Food categories
    if re.search(r"\b(complete\s+meal|full\s+meal|very\s+hungry|really\s+hungry|bahut\s+bhook|combo\s+meal|thali)\b", low):
        p.food_category = "complete_meal"
    elif re.search(r"\b(less\s+oil|low\s+oil|kam\s+tel|oil[\s-]free)\b", low):
        p.food_category = "less_oil"
    elif re.search(r"\b(healthy|diet\s+food|nutritious|low\s+calorie|fitness|protein)\b", low):
        p.food_category = "healthy"
    elif re.search(r"\b(dessert|sweet|sweets|meetha)\b", low):
        p.food_category = "dessert"
    elif re.search(r"\b(light\s+(?:dinner|lunch|meal|food)|something\s+light)\b", low):
        p.food_category = "light"
    elif re.search(r"\b(dinner|raat\s+ka\s+khana)\b", low):
        p.food_category = "dinner"
    elif re.search(r"\b(lunch|dopahar)\b", low):
        p.food_category = "lunch"
    elif re.search(r"\b(breakfast|nashta)\b", low):
        p.food_category = "breakfast"

    # Sort preference
    if re.search(r"\b(best[\s-]?rated|top[\s-]?rated|highest[\s-]?rated|best\s+restaurants?)\b", low):
        p.sort_preference = "rating"
    elif re.search(r"\b(fastest|quickest|soonest|jaldi)\b", low):
        p.sort_preference = "fastest"
    elif re.search(r"\b(cheapest|lowest\s+price|sasta|sasti|budget\s+mein)\b", low):
        p.sort_preference = "cheapest"

    # Cuisine
    for kw, cname in CUISINE_KEYWORDS.items():
        if re.search(rf"\b{re.escape(kw)}\b", low):
            p.cuisine = cname
            break

    # Dish name
    for dish_term in KNOWN_DISH_TERMS:
        if dish_term in low:
            p.dish_query = dish_term
            break

    # Restaurant hint ("order from X")
    m_rest = re.search(r"\border\s+from\s+([A-Za-z0-9 &'\-]+?)(?:,|\.|;|$|\band\b|\bwhatever\b)", msg, re.I)
    if m_rest:
        p.restaurant_hint = m_rest.group(1).strip()

    # Quantities
    p.quantity = parse_quantity(msg)
    if re.search(r"\b(add\s+one\s+more|one\s+more|another\s+one|ek\s+aur)\b", low):
        p.quantity_delta = 1

    # --- Intent classification (priority ordered) ---
    if re.search(r"\b(track|status|where\s+is|kahan\s+hai|kaha\s+hai)\b.*\border\b", low) or p.order_id_hint:
        p.intent = "track_order"
        return p

    if re.search(r"\bcancel\b.*\border\b", low) or re.search(r"\border\b.*\bcancel\b", low):
        p.intent = "cancel_order"
        return p

    if re.search(r"\b(clear|empty)\s+(my\s+)?cart\b", low) or re.search(r"\bcart\s+(khali|clear)\b", low):
        p.intent = "clear_cart"
        return p

    if re.search(r"\b(show|view|what'?s\s+in|mera)\s+(my\s+)?cart\b", low):
        p.intent = "view_cart"
        return p

    if re.search(r"\b(usual\s+order|my\s+usual|reorder|repeat\s+(my\s+)?(last|previous)\s+order|wahi\s+purana)\b", low):
        p.intent = "reorder_usual"
        return p

    # Remove item
    m_rem = re.search(r"\b(?:remove|delete|drop|hatao|hata\s+de)\s+(?:the\s+)?([a-z0-9 ]+)$", low)
    if m_rem:
        p.intent = "remove_item"
        p.remove_target = m_rem.group(1).strip()
        return p
    m_rem2 = re.search(r"^([a-z0-9 ]+)\s+(?:hata\s*do|hatao|nikal\s*do)$", low)
    if m_rem2:
        p.intent = "remove_item"
        p.remove_target = m_rem2.group(1).strip()
        return p

    # Replace item ("replace paneer with something less spicy", "swap paneer for ...")
    m_rep = re.search(r"\b(?:replace|swap)\s+([a-z0-9 ]+?)\s+(?:with|for)\s+(.+)$", low)
    if m_rep:
        p.intent = "replace_item"
        p.replace_target = m_rep.group(1).strip()
        if "less spicy" in m_rep.group(2) or "milder" in m_rep.group(2):
            p.spice_delta = -1
        return p

    # Change restaurant
    if re.search(r"\b(change|switch|different)\s+(the\s+)?restaurant\b|\brestaurant\s+(badlo|badal)\b", low):
        p.intent = "change_restaurant"
        return p

    # Show more options / something different today
    if re.search(r"\b(more\s+options|show\s+(me\s+)?more|other\s+options|aur\s+dikhao|kuch\s+aur)\b", low):
        p.intent = "more_options"
        p.wants_more_options = True
        return p
    if re.search(r"\b(something\s+different|anything\s+different|new\s+today|kuch\s+alag)\b", low):
        p.intent = "surprise_different"
        p.wants_different = True
        return p

    # Pure diet change follow-up ("actually, make it Jain", "make it veg") — check BEFORE modify_qty!
    if re.search(r"\b(actually[,\s]+)?make\s+it\s+(jain|veg|vegetarian|eggetarian|non[\s-]?veg)\b", low) and p.diet_override:
        p.intent = "change_diet"
        return p

    # Spice adjustment follow-up ("make it less spicy", "kam teekha") — check BEFORE modify_qty!
    if p.spice_delta == -1 and not p.cuisine and not p.dish_query and not p.food_category:
        p.intent = "swap_less_spicy"
        return p

    # Pure budget change follow-up ("change budget to 400", "make it under 250") — check BEFORE modify_qty!
    if p.max_total is not None and not p.cuisine and not p.dish_query and not p.food_category and re.search(r"\b(change\s+budget|new\s+budget|budget\s+to|make\s+it\s+under|budget\s+kar)\b", low):
        p.intent = "change_budget"
        return p

    # Quantity follow-up ("make it two", "add one more", "do kar do")
    if (
        re.search(r"\b(make\s+it\s+(?:\d+|one|two|three|four|five|six|ek|do|teen|char)|make\s+it\s*$|add\s+one\s+more|one\s+more|another\s+one|double\s+it|ek\s+aur|do\s+kar\s*do|do\s+kardo)\b", low)
    ):
        p.intent = "modify_qty"
        return p

    # Cheaper follow-up
    if re.search(r"\b(cheaper|lower\s+price|less\s+expensive|thoda\s+sasta|sasta\s+dikhao|sasta\s+batao)\b", low) and not p.dish_query:
        p.intent = "cheaper"
        return p

    # Allergy clarification when user mentions allergy generically without profile allergens
    if re.search(r"\bfor\s+my\s+allerg(y|ies)\b", low) and not p.extra_allergens and not user_allergens:
        p.intent = "clarify_missing_allergen"
        return p

    # Restaurant lookup
    if p.restaurant_hint:
        p.intent = "restaurant_lookup"
        return p

    # Ambiguous / vague prompt
    if VAGUE_EXACT.match(msg):
        p.intent = "ambiguous"
        return p

    # Short pure greetings
    if re.match(r"^\s*(hi|hello|hey|good\s+(morning|afternoon|evening)|namaste|hola)[\s!.]*$", low):
        p.intent = "greeting"
        return p

    # Specific dish requested
    if p.dish_query:
        p.intent = "order_dish"
        return p

    # Complete meal request
    if p.food_category == "complete_meal":
        p.intent = "complete_meal"
        return p

    # Bare budget-only request ("find food under ₹300") without cuisine/category/spice/diet -> clarify politely once?
    # Note: Keep intents.json prompts with diet/allergen/meal acting directly!
    if re.match(r"^\s*(find\s+)?food\s+under\s*(?:rs\.?|inr|₹)?\s*\d{2,5}\s*$", low):
        p.intent = "clarify_cuisine"
        return p

    p.intent = "recommend"
    return p
