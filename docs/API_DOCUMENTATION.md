# Twiggy Genie — REST API Documentation

Base URL (local): `http://localhost:8000`  
Interactive OpenAPI Docs: `http://localhost:8000/docs`  
Authentication: `Authorization: Bearer <token>` on all protected routes.

## System

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Database connectivity, restaurant count (`120`), dish count (`3000`), MCP endpoint |
| `GET` | `/api/meta` | Public | Cities, centroids, cuisines, diets, allergens, `high_value_threshold_inr` |
| `GET` | `/api/agent/status` | Public | Active AI provider, model, and whether a live LLM key is configured |

## Evaluation Token Contract (Required)

### `POST /api/eval/token`

Creates a **brand-new isolated evaluation user** and returns a Bearer token valid for both REST and `/mcp`.

Request:
```json
{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Bengaluru",
  "budget": 500
}
```
Supported `diet` values: `veg`, `jain`, `eggetarian`, `nonveg` (aliases like `vegetarian` / `non-veg` normalized cleanly; allergen plurals like `peanuts` normalized to `peanut`).

Response (`200 OK`):
```json
{
  "token": "tge_..."
}
```

## Authentication, Profile & Addresses

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register user (Argon2id password hash) and issue Bearer token |
| `POST` | `/api/auth/login` | Public | Login and issue new Bearer token |
| `POST` | `/api/auth/logout` | Bearer | Revoke current token immediately |
| `GET` | `/api/profile` | Bearer | Fetch authenticated user profile & addresses |
| `PATCH` | `/api/profile` | Bearer | Update diet, allergens, city, budget (invalidates pending confirmations if safety fields change) |
| `GET` | `/api/addresses` | Bearer | List saved addresses |
| `POST` | `/api/addresses` | Bearer | Add address with `(lat, lng)` coordinates |
| `POST` | `/api/addresses/{id}/default` | Bearer | Switch default address (invalidates pending confirmations) |
| `DELETE` | `/api/addresses/{id}` | Bearer | Delete non-last address |

## Catalog & Discovery

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/restaurants` | Bearer | Filter by `query`, `city`, `cuisine`, `veg_only`, `diet`, `max_budget`, `min_rating`, `max_eta_minutes`, `max_price_band`, `only_open` |
| `GET` | `/api/restaurants/{id}` | Bearer | Restaurant metadata + menu + injection quarantine indicator |
| `GET` | `/api/restaurants/{id}/menu` | Bearer | Menu filtered by user diet & allergens (`include_ineligible=true` reveals blocked items with reasons) |
| `GET` | `/api/dishes/search` | Bearer | Cross-restaurant dish search enforcing diet, allergens, spice `0..5`, ETA, and `max_total_budget` (incl. fees & GST) |

## Cart & Orders

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/cart` | Bearer | Live cart, transparent charges, ETA, budget status, safety issues |
| `POST` | `/api/cart/items` | Bearer | Add dish (`dish_id`, `quantity`, `replace_cart_if_different_restaurant`) — enforces closed restaurant, diet, allergen rules |
| `PATCH` | `/api/cart/items/{dish_id}` | Bearer | Update quantity (`0` removes item); invalidates pending confirmation IDs |
| `DELETE` | `/api/cart/items/{dish_id}` | Bearer | Remove single item |
| `DELETE` | `/api/cart` | Bearer | Clear cart |
| `POST` | `/api/orders/preview` | Bearer | Validate cart, calculate total, issue single-use expiring `confirmation_id` |
| `POST` | `/api/orders` | Bearer | Place order (`confirmation_id`, `high_value_confirm`, `user_confirmed`) — atomic replay protection |
| `GET` | `/api/orders` | Bearer | User's order history (triggers due simulator transitions) |
| `GET` | `/api/orders/{order_id}` | Bearer | Live order tracking timeline (owner-isolated) |
| `POST` | `/api/orders/{order_id}/cancel` | Bearer | Cancel only while `PLACED` or `ACCEPTED` |
| `POST` | `/api/orders/{order_id}/advance` | Bearer | Manual simulator advance (gated by `DEMO_ENABLE_MANUAL_ADVANCE`) |
| `GET` | `/api/audit-logs` | Bearer | Authenticated user's personal audit trail |

## Genie AI Chat

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/agent/context` | Bearer | Real DB-backed personalization context (past order count, favorite cuisine, usual dish, time-of-day greeting) |
| `POST` | `/api/chat` | Bearer | Synchronous Genie turn returning `reply`, `agent_steps`, `tool_trace`, `cards`, `suggestions`, `active_constraints`, `preview`, `order`, `security_alerts`, `timestamp` |
| `POST` | `/api/chat/stream` | Bearer | Server-Sent Events stream (`status`, `agent_step`, `tool_trace`, `security_alert`, `token`, `done`) |
| `GET` | `/api/conversations` | Bearer | List user's conversations |
| `GET` | `/api/conversations/{id}` | Bearer | Load conversation history & active constraints |
| `POST` | `/api/conversations/{id}/reset` | Bearer | Clear session-only preferences (never weakens saved profile diet/allergens) |
| `PATCH` | `/api/conversations/{id}/constraints` | Bearer | Remove a single session preference chip (`{"key": "max_total"}`; cannot remove profile diet/allergens) |
