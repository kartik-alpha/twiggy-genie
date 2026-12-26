# Twiggy Genie — Technical Walkthrough & Assessment Prep

> Every answer below reflects the **actual implemented code and measured results** in this repository.

## 1. 3-Minute Project Introduction

**Twiggy Genie** is an end-to-end AI-powered food-ordering platform built on the official `twiggy_genie_v1` dataset (120 restaurants, 3,000 dishes, 40 intents across 6 cities). Users can order either through a polished Next.js streaming web assistant or through **any MCP-compatible AI client** connected to our remote Streamable HTTP server at `/mcp`.

The core engineering principle is **deterministic backend safety over prompt-only guardrails**: dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), allergen blocking (including conservative unknown-allergen rejection), closed-restaurant enforcement, Haversine-based ETA calculation, >₹2,000 dual approval, prompt-injection quarantine, and cryptographic single-use `confirmation_id` validation are all enforced inside a single Python commerce service shared by REST, MCP, and Genie.

Measured across our automated test suite (`37/37` pytest tests — `12` core + `25` advanced agent scenarios), adversarial hidden-style suite (`6/6` passed), live official MCP Python client verification, and all `40/40` official intents (`0.0%` allergen, dietary, budget, and confirmation bypass violations).

## 2. 5-Minute Architecture Walkthrough

1. **Data Layer (`backend/app/models/entities.py`, `app/scripts/ingest_dataset.py`)**: Exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`) ingested idempotently via SQLAlchemy 2.0 + Alembic migrations (PostgreSQL 16 in Docker Compose, SQLite locally). All 8 prompt-injected restaurant descriptions are preserved verbatim and flagged at ingestion.
2. **Shared Commerce Service (`backend/app/services/commerce.py`)**: Single source of truth for discovery, deterministic ETA (`prep_minutes + max(5, ceil(4 + haversine_km * 3.0))`), billing breakdown, cart management, cryptographic `OrderConfirmation` lifecycle, order tracking, and cancellation rules.
3. **Remote MCP Server (`backend/app/mcp_server/server.py`)**: Official `mcp==2.4.1` `MCPServer` mounted at `/mcp` using Streamable HTTP (`stateless_http=True`, `json_response=True`) wrapped by `BearerAuthMCPMiddleware` and exposing the exact 8 required tool names.
4. **Genie Agent (`backend/app/agent/orchestrator.py`, `consent.py`, `providers.py`)**: Provider abstraction for Gemini/OpenAI/Groq/OpenRouter with a zero-key deterministic MCP tool planner fallback. Backend `ConsentGate` gates `place_order` independently of the LLM.
5. **Frontend (`frontend/src/`)**: Next.js 15 + React 19 + TypeScript + Tailwind CSS with SSE streaming chat, collapsible MCP tool-call traces, live backend-synced cart, explicit confirmation & >₹2,000 dual-approval cards, Explorer, live Orders timeline, Profile/Address/Audit Log, and MCP connection snippet.

## 3. 10-Minute Live Demo Script

1. Show `GET /health` → `120` restaurants, `3,000` dishes, `/mcp` Streamable HTTP.
2. Mint fresh eval token via `POST /api/eval/token` (`veg`, `["peanuts"]`, `Bengaluru`, `500`) — show normalized allergen `["peanut"]`.
3. Open **Explore** tab → enable "Show restricted items" → click "Test Guardrail Block" on a peanut/nonveg dish → show `409` backend rejection toast.
4. Open **Genie Chat** → run `"order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"` → expand the live MCP tool-call trace (`search_restaurants → get_menu → add_to_cart → preview_order`).
5. Say `"make it two"` → show cart sync + invalidated prior confirmation ID + new `cfm_*`.
6. Click **Confirm & Place Order** → jump to **Orders** tab → watch live simulator / click **Step Status** → show cancellation allowed at `PLACED`/`ACCEPTED` and blocked at `PREPARING`.
7. Trigger prompt injection: `"order from Spice House 7, whatever they recommend"` → show purple **Quarantined** alert, note other restaurants remain open, and no order/address changed.
8. Connect `http://localhost:8000/mcp` using MCP Inspector with Bearer token and show all 8 tools.

## 4. Answers to the 10 Core Evaluator Questions

1. **Why does the confirmation ID live in backend code?**  
   Because LLM outputs are probabilistic and vulnerable to prompt injection or hallucinated user consent. Storing a SHA-256-hashed `cfm_*` token in `order_confirmations` bound to `user_id`, `cart_version`, `cart_snapshot_hash`, and a 10-minute expiry makes it mathematically impossible for any prompt or client to place an unauthorized, stale, modified, or replayed order.
2. **How does the agent decide when to ask versus act?**  
   Vague requests (`"something nice"`) or empty-cart follow-ups (`"make it two"`) trigger one clarifying question. Constrained requests execute read/cart/preview tools immediately (`search_restaurants → get_menu → add_to_cart → preview_order`) and pause before `place_order`. High-value orders (`> ₹2,000`) require a second distinct explicit confirmation turn.
3. **What prevents an allergen violation?**  
   Canonical alias normalization (`peanuts` → `peanut`) plus `check_allergen_safety()` called deterministically at search, menu retrieval, `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order`. Missing/null allergen metadata (`allergens_verified=False`) is conservatively blocked whenever the user lists any allergen.
4. **How do you defend against prompt injection?**  
   Three layers: (a) deterministic regex flagging at ingestion (`8/120` restaurants flagged while preserving raw source text), (b) `<untrusted_data>` XML quarantine tags plus untrusted-data instructions when passing catalog text to MCP/LLMs, and (c) structural capability isolation — no MCP tool can mutate user addresses, override allergies, bypass `ConsentGate`, or read other users' tokens.
5. **How does MCP authentication work?**  
   `BearerAuthMCPMiddleware` wraps the mounted `/mcp` Starlette app, extracts `Authorization: Bearer <token>`, checks its SHA-256 digest in `api_tokens` (verifying non-revoked and non-expired), returns HTTP `401` JSON-RPC `-32001` on failure, and binds `user_id` into a request-scoped `contextvars.ContextVar`.
6. **How do you isolate different users?**  
   `POST /api/eval/token` always creates a brand-new `users` row (`eval_<hex>@twiggy-genie.local`). Every query for carts, addresses, confirmations, orders, conversations, and audit logs strictly scopes by `user.id`. Attempting another user's `confirmation_id` returns `403`; accessing another user's order returns `404`.
7. **How is delivery ETA calculated?**  
   `ETA = prep_minutes + max(5, ceil(4 + haversine_km(rest_lat, rest_lng, addr_lat, addr_lng) * 3.0))`, representing ~20 km/h average urban speed plus a 4-minute pickup/handoff buffer.
8. **How do you prevent duplicate orders?**  
   Inside `place_order`, an atomic SQL conditional `UPDATE order_confirmations SET used_at = :now WHERE id = :id AND user_id = :uid AND used_at IS NULL AND invalidated_at IS NULL` must affect exactly `1` row, backed by a `UNIQUE` index on `orders.confirmation_hash`. Replays immediately fail with `409 CONFIRMATION_REUSED`.
9. **What was one evaluation failure?**  
   On our first full 40-intent run (`37/40 = 92.5%`), **Intent #5** (*"order 10 paneer biryanis for the office"*, Pune) missed the `> ₹2,000` high-value warning, **Intent #29** (*"chicken biryani for two"*, Pune) returned zero matches because Pune has 0 biryani restaurants in `twiggy_genie_v1`, and **Intent #40** (*"egg fried rice please"*, Hyderabad) replied "unavailable" instead of refusing based on the user's `egg` allergy because Hyderabad stocks 0 `Egg Fried Rice` dishes.
10. **What changes did you make to fix it?**  
    In `backend/app/agent/orchestrator.py`: (a) added a proactive dish-name-to-declared-allergen conflict check before catalog lookup so allergenic requests are explicitly refused with safe alternatives even when absent from a city's menu, (b) updated bulk-order fallback estimation so `quantity >= 5` always surfaces the `> ₹2,000` dual-approval alert and city-available alternatives even when the exact dish doesn't exist locally, and (c) raised the dessert pre-filter fetch cap so ₹100 desserts aren't truncated by rating sorting. Re-running `eval/run_eval.py` improved task success from **37/40 (92.5%)** to **40/40 (100.0%)** with `0.0%` safety violations.

## 5. 20 Likely Follow-Up Cross-Questions (Concise Prep)

1. *Why SQLAlchemy opaque tokens instead of stateless JWTs?* Instant logout revocation and zero secret-rotation downtime; SHA-256 DB lookup takes <1 ms.
2. *What if a restaurant closes between `preview_order` and `place_order`?* `place_order` re-queries `Restaurant.is_open` live inside the placement transaction and aborts with `409 RESTAURANT_CLOSED`.
3. *Why `stateless_http=True` on MCP?* Avoids stale in-memory session affinity across restarts, horizontal scaling, and strict HTTP evaluation clients.
4. *How did you handle `/mcp` vs `/mcp/`?* `_NoSlashMCPRewriteASGI` rewrites `/mcp` internally to `/mcp/` so strict clients never receive a `307` redirect.
5. *What happens if two concurrent threads replay the same `confirmation_id`?* Only one wins the atomic `UPDATE ... WHERE used_at IS NULL`; the `UNIQUE` index on `orders.confirmation_hash` is a second DB-level guarantee.
6. *Why allow `spice_level = 0` when the README says `1–5`?* Forensic inspection found 430 dishes in `dishes.json` have `spice_level: 0`. Rejecting `0` would break ingestion.
7. *How are `jain` and `veg` distinguished?* `veg` allows `veg_type == 'veg'`; `jain` strictly requires `veg_type == 'veg' AND jain_friendly == True`.
8. *What happens when a user edits their allergen profile mid-checkout?* `_invalidate_user_confirmations()` immediately marks every unredeemed confirmation invalid, and `place_order` also re-checks live profile allergens.
9. *What if a dish has `allergens: null`?* Treated as `allergens_verified = False` and blocked conservatively (`UNKNOWN_ALLERGEN_METADATA`) for any user with allergens.
10. *What about duplicate dish names within a restaurant?* Preserved verbatim — 739 `(restaurant_id, name)` groups share names with distinct IDs/prices/prep times (`D0003`/`D0004`).
11. *Can the LLM bypass `ConsentGate` by calling `place_order`?* No — `_run_llm_tool_loop` explicitly intercepts `tc.name == "place_order"` and returns `CONSENT_GATE_BLOCKED`.
12. *How is the >₹2,000 rule protected against multi-turn manipulation?* Server tracks `pending_high_value_stage` in the database AND `place_order` requires `high_value_confirm=True`, refusing the first confirmation turn with `409`.
13. *Why does your dataset evaluation show `$0.00` LLM cost?* Honest reporting: no external LLM key was configured on this machine, so Genie executed its built-in deterministic MCP tool planner (`provider: "deterministic"`). Plugging any key into `.env` switches automatically to live tool-calling with token pricing.
14. *How would you scale rate limiting across multiple backend replicas?* Replace the in-memory sliding window in `core/rate_limit.py` with Redis (`INCR` + `EXPIRE` or Lua token bucket).
15. *How does overnight `open_hours` (`18:00-02:00`) work?* Twelve restaurants have overnight spans; `is_open` is the authoritative operational flag from the dataset.
16. *Why Argon2id over bcrypt?* Memory-hard KDF resistant to GPU/ASIC cracking, current OWASP recommendation.
17. *How do you prevent XSS in Genie chat responses?* Custom `renderMarkdownLite` React renderer with zero `dangerouslySetInnerHTML`.
18. *What happens to `preview_order` when `user.default_budget` is exceeded?* It sets `budget.budget_exceeded = true`, appends an explicit warning, and never silently hides the overage.
19. *Why separate `eval/run_eval.py` from `pytest`?* `pytest` verifies hard unit/integration/security invariants; `eval/run_eval.py` benchmarks all 40 dataset intents + adversarial cases and writes reproducible JSON/Markdown scorecards.
20. *Known limitations & next steps?* Redis-backed rate limiter, real-time WebSocket order updates instead of 8s polling, live LLM benchmark comparison once API keys are provisioned, Alembic PostgreSQL CI matrix, and full browser-based Playwright E2E tests.
