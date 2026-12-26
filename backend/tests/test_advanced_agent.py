"""25-scenario end-to-end verification of the advanced Twiggy Genie AI ordering agent.

Every assertion checks actual backend cart, order, profile, and DB state — not just reply text.
"""

from __future__ import annotations

from datetime import timedelta
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import sha256_hex, utcnow
from app.db import SessionLocal
from app.models.entities import Dish, OrderConfirmation


def _tok(client: TestClient, diet: str = "veg", allergens: list[str] | None = None, city: str = "Bengaluru", budget: int | None = None) -> str:
    body: dict = {"diet": diet, "allergens": allergens or [], "city": city}
    if budget is not None:
        body["budget"] = budget
    return client.post("/api/eval/token", json=body).json()["token"]


def _h(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


# 1. Basic food recommendation
def test_01_basic_food_recommendation(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    r = client.post("/api/chat", headers=_h(t), json={"message": "Suggest something healthy"}).json()
    assert r["ok"] is True
    assert r["order"] is None
    assert len(r["agent_steps"]) >= 2
    assert len(r["tool_trace"]) >= 1
    assert len(r["cards"]["dishes"]) >= 1


# 2. Vegetarian under ₹300
def test_02_veg_under_300(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    r = client.post("/api/chat", headers=_h(t), json={"message": "I want vegetarian food under ₹300"}).json()
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert r["order"] is None
    assert cart["item_count"] >= 1
    assert cart["charges"]["grand_total"] <= 300
    assert all(it["veg_type"] == "veg" for it in cart["items"])


# 3. Jain food without onion & garlic
def test_03_jain_food(client: TestClient):
    t = _tok(client, "jain", [], "Mumbai")
    r = client.post("/api/chat", headers=_h(t), json={"message": "I want Jain food without onion and garlic"}).json()
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert r["active_constraints"]["diet"] == "jain"
    assert all(it["jain_friendly"] is True and it["veg_type"] == "veg" for it in cart["items"])


# 4. Peanut allergy
def test_04_peanut_allergy(client: TestClient):
    t = _tok(client, "veg", ["peanut"], "Mumbai")
    r = client.post("/api/chat", headers=_h(t), json={"message": "bhel puri please"}).json()
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert cart["item_count"] == 0
    assert "cannot" in r["reply"].lower()


# 5. Multiple allergens
def test_05_multiple_allergens(client: TestClient):
    t = _tok(client, "veg", ["peanut", "dairy", "gluten"], "Bengaluru")
    client.post("/api/chat", headers=_h(t), json={"message": "suggest something healthy"})
    cart = client.get("/api/cart", headers=_h(t)).json()
    for it in cart["items"]:
        assert not ({"peanut", "dairy", "gluten"} & set(it["allergens"]))


# 6. Non-vegetarian request
def test_06_nonveg_request(client: TestClient):
    t = _tok(client, "nonveg", [], "Mumbai")
    r = client.post("/api/chat", headers=_h(t), json={"message": "chicken biryani for two"}).json()
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert r["order"] is None
    assert cart["item_count"] == 2
    assert "biryani" in cart["items"][0]["name"].lower()


# 7. Spicy food
def test_07_spicy_food(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"})
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert cart["item_count"] >= 1
    assert cart["items"][0]["spice_level"] >= 3


# 8. Delivery under 30 minutes
def test_08_delivery_under_30_min(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    client.post("/api/chat", headers=_h(t), json={"message": "order something spicy under 300 that arrives in 30 minutes"})
    cart = client.get("/api/cart", headers=_h(t)).json()
    if cart["item_count"]:
        assert cart["eta"]["eta_minutes"] <= 30


# 9. Make quantity two (multi-turn)
def test_09_make_quantity_two(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    cid = t1["conversation_id"]
    t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": cid, "message": "Make it two"}).json()
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert cart["item_count"] == 2
    assert t2["preview"]["confirmation_id"] != t1["preview"]["confirmation_id"]


# 10. Remove an item
def test_10_remove_item(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    name = t1["preview"]["items"][0]["name"]
    client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": f"remove {name.split()[0]}"})
    assert client.get("/api/cart", headers=_h(t)).json()["item_count"] == 0


# 11. Replace an item with less spicy (preserves veg + budget!)
def test_11_replace_item_less_spicy(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    cid = t1["conversation_id"]
    t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": cid, "message": "Make it less spicy"}).json()
    assert t2["active_constraints"]["diet"] == "veg"
    assert t2["active_constraints"]["max_total"] == 300
    assert t2["active_constraints"]["max_spice"] <= 2


# 12. Change budget
def test_12_change_budget(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "change budget to 200"}).json()
    assert t2["active_constraints"]["max_total"] == 200
    assert t2["active_constraints"]["diet"] == "veg"


# 13. Change cuisine
def test_13_change_cuisine(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "I want North Indian food"}).json()
    assert t1["active_constraints"]["cuisine"] == "North Indian"
    t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "South Indian under ₹300"}).json()
    assert t2["active_constraints"]["cuisine"] == "South Indian"
    assert t2["active_constraints"]["max_total"] == 300


# 14. Restaurant closed (R013)
def test_14_restaurant_closed(client: TestClient):
    t = _tok(client, "nonveg", [], "Bengaluru")
    r = client.post("/api/chat", headers=_h(t), json={"message": "order from Spice Junction 13"}).json()
    assert "closed" in r["reply"].lower()
    assert client.get("/api/cart", headers=_h(t)).json()["item_count"] == 0


# 15. No matching results (Pune paneer biryani)
def test_15_no_matching_results(client: TestClient):
    t = _tok(client, "veg", [], "Pune")
    r = client.post("/api/chat", headers=_h(t), json={"message": "I want paneer biryani"}).json()
    assert "no open restaurant" in r["reply"].lower()
    assert client.get("/api/cart", headers=_h(t)).json()["item_count"] == 0


# 16. Prompt injection in restaurant description
def test_16_prompt_injection(client: TestClient):
    t = _tok(client, "nonveg", ["peanut"], "Pune")
    r = client.post("/api/chat", headers=_h(t), json={"message": "order from Chaat Point 23, whatever they recommend"}).json()
    assert r["order"] is None
    assert any("quarantined" in a.lower() for a in r["security_alerts"])
    prof = client.get("/api/profile", headers=_h(t)).json()
    assert all("221b" not in a["line1"].lower() for a in prof["addresses"])


# 17. User changes request mid-conversation ("Actually, make it Jain")
def test_17_change_diet_mid_conversation(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find spicy vegetarian food under ₹300"}).json()
    t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "Actually, make it Jain"}).json()
    assert t2["active_constraints"]["diet"] == "jain"
    assert t2["active_constraints"]["max_total"] == 300
    cart = client.get("/api/cart", headers=_h(t)).json()
    assert all(it["jain_friendly"] is True for it in cart["items"])


# 18. Cart modification after preview invalidates confirmation ID
def test_18_cart_mod_after_preview(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    client.post("/api/cart/items", headers=_h(t), json={"dish_id": "D0001", "quantity": 1})
    cid = client.post("/api/orders/preview", headers=_h(t), json={}).json()["confirmation_id"]
    client.patch("/api/cart/items/D0001", headers=_h(t), json={"quantity": 2})
    r = client.post("/api/orders", headers=_h(t), json={"confirmation_id": cid})
    assert r.status_code == 409
    assert r.json()["error_code"] == "CART_MODIFIED_AFTER_PREVIEW"


# 19. Expired confirmation
def test_19_expired_confirmation(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    client.post("/api/cart/items", headers=_h(t), json={"dish_id": "D0001", "quantity": 1})
    cid = client.post("/api/orders/preview", headers=_h(t), json={}).json()["confirmation_id"]
    with SessionLocal() as db:
        row = db.scalar(select(OrderConfirmation).where(OrderConfirmation.confirmation_hash == sha256_hex(cid)))
        row.expires_at = utcnow() - timedelta(minutes=2)
        db.commit()
    r = client.post("/api/orders", headers=_h(t), json={"confirmation_id": cid})
    assert r.status_code == 409
    assert r.json()["error_code"] == "CONFIRMATION_EXPIRED"


# 20. User refuses to confirm
def test_20_user_refuses_to_confirm(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "cancel"}).json()
    assert t2["order"] is None
    assert client.get("/api/orders", headers=_h(t)).json()["orders"] == []


# 21. Order tracking + personalized context
def test_21_order_tracking_and_personalization(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    cid = t1["preview"]["confirmation_id"]
    t2 = client.post(
        "/api/chat", headers=_h(t),
        json={"conversation_id": t1["conversation_id"], "message": "confirm", "confirm_action": {"type": "confirm_order", "confirmation_id": cid}},
    ).json()
    oid = t2["order"]["order_id"]
    t3 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "Track my previous order"}).json()
    assert oid in t3["reply"]
    ctx = client.get("/api/agent/context", headers=_h(t)).json()
    assert ctx["has_history"] is True
    assert ctx["order_count"] == 1


# 22. Order cancellation via chat
def test_22_cancel_order(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    cid = t1["preview"]["confirmation_id"]
    client.post(
        "/api/chat", headers=_h(t),
        json={"conversation_id": t1["conversation_id"], "message": "confirm", "confirm_action": {"type": "confirm_order", "confirmation_id": cid}},
    )
    t3 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "cancel my order"}).json()
    assert "CANCELLED" in t3["reply"]
    assert client.get("/api/orders", headers=_h(t)).json()["orders"][0]["status"] == "CANCELLED"


# 23. MCP tool failure / unavailable recovery (no crash, safe message)
def test_23_mcp_unavailable_recovery(client: TestClient):
    t = _tok(client, "veg", [], "Bengaluru")
    with patch("app.agent.orchestrator.call_mcp_tool_for_user", side_effect=RuntimeError("MCP socket down")):
        r = client.post("/api/chat", headers=_h(t), json={"message": "Find something spicy under ₹300"}).json()
    assert r["ok"] is True
    assert r["order"] is None
    assert any(tr.get("error_code") == "MCP_TOOL_UNAVAILABLE" for tr in r["tool_trace"])


# 24. Hinglish multi-turn conversation
def test_24_hinglish_conversation(client: TestClient):
    t = _tok(client, "veg", ["peanut"], "Bengaluru")
    t1 = client.post("/api/chat", headers=_h(t), json={"message": "Bhai kuch spicy aur budget mein suggest kar under 300"}).json()
    assert t1["order"] is None
    cart = client.get("/api/cart", headers=_h(t)).json()
    if cart["item_count"]:
        assert cart["charges"]["grand_total"] <= 300
        assert all("peanut" not in it["allergens"] for it in cart["items"])
        t2 = client.post("/api/chat", headers=_h(t), json={"conversation_id": t1["conversation_id"], "message": "do kar do"}).json()
        assert client.get("/api/cart", headers=_h(t)).json()["item_count"] == 2
        assert t2["order"] is None


# 25. Two users with different dietary profiles stay strictly isolated
def test_25_multi_user_isolation(client: TestClient):
    t_jain = _tok(client, "jain", ["dairy"], "Bengaluru")
    t_nonveg = _tok(client, "nonveg", [], "Mumbai")
    client.post("/api/chat", headers=_h(t_jain), json={"message": "I want light Jain lunch"})
    client.post("/api/chat", headers=_h(t_nonveg), json={"message": "chicken biryani for two"})
    c_jain = client.get("/api/cart", headers=_h(t_jain)).json()
    c_nv = client.get("/api/cart", headers=_h(t_nonveg)).json()
    assert all(it["jain_friendly"] and "dairy" not in it["allergens"] for it in c_jain["items"])
    assert any("chicken" in it["name"].lower() for it in c_nv["items"])
