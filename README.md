# Twiggy Genie — Order Food From Any AI Assistant, Over MCP

Production-oriented food-ordering platform built for **India AI Open, Round 2 (AI Engineer — Build)** on the official `twiggy_genie_v1` dataset (**120 restaurants, 3,000 dishes, 40 sample intents, 6 cities**).

- **Live Frontend (Netlify):** https://twiggy-genie-wbze.netlify.app
- **Live Backend API (Railway):** https://twiggy-genie-api-production-01e55ec8.up.railway.app
- **Live Health Check:** https://twiggy-genie-api-production-01e55ec8.up.railway.app/health
- **Live Remote MCP Endpoint:** `https://twiggy-genie-api-production-01e55ec8.up.railway.app/mcp` (Streamable HTTP, Bearer auth)
- **Public Repository (GitHub):** https://github.com/kartik-alpha/twiggy-genie
- **CI Status:** GitHub Actions (`.github/workflows/ci.yml`) — backend `pytest` + frontend `tsc`/`next build`

> **Live End-to-End Status:** Both the **Netlify static frontend** and the **Railway FastAPI + `/mcp` + PostgreSQL backend** are live and wired together (`NEXT_PUBLIC_API_URL` + `ALLOWED_ORIGINS`). Sign Up, Log In, Quick Eval, Genie Chat, Live Cart, Order Preview/Confirmation, and external MCP clients all work live online.

---

## Highlights

- **Unified FastAPI + Remote Streamable HTTP MCP Server (`/mcp`)** using the official `mcp==2.4.1` Python SDK (`stateless_http=True`, `json_response=True`, zero `307` redirects on `/mcp`).
- **Exact 8 Authenticated MCP Tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Hard Deterministic Guardrails (Backend Code, Never Prompt-Only):**
  - Dietary compatibility (`veg`, `jain`, `eggetarian`, `nonveg`).
  - Allergen blocking with singular/plural normalization + conservative unknown-allergen rejection.
  - Closed-restaurant enforcement (`9` closed restaurants rejected at cart/preview/order: `R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`).
  - Transparent Haversine ETA (`prep_minutes + travel_minutes`) and itemized INR billing.
  - Cryptographic, expiring (`10 min`), single-use `confirmation_id` bound to user + cart snapshot hash + `> ₹2,000` dual explicit approval.
  - Prompt-injection quarantine across all `8` flagged restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- **Required Evaluation Endpoint:** `POST /api/eval/token` always provisions a fresh isolated user and returns `{"token": "..."}`.
- **Genie Web Agent:** Provider abstraction (Gemini / OpenAI / Groq / OpenRouter) with zero-key deterministic MCP tool planner fallback, modular English + Hinglish NLU (`nlu.py`), real DB-backed personalization (`personalization.py`), visible reasoning steps (`Step 1…N`) + expandable MCP tool traces, SSE streaming, removable active-constraint chips, and backend `ConsentGate`.
- **Next.js 15 Full-Screen Dashboard:** Fluid `92%` landing/auth/quick-eval (`55%/45%` split), full-viewport SaaS shell (`240px` sidebar + flexible main + `340px`/`360px` live Cart), enlarged readable typography (`12px` minimum floor), interactive food/restaurant cards (`Add to Cart`, `Menu` modal, `Details` modal, `Alts`), Explore, Orders timeline with live simulator, Profile/Address/Audit Log, and copyable MCP config.

---

## Setup

### Prerequisites
- Python **3.11+** (tested on Python 3.11.9)
- Node.js **20+** (tested on Netlify Node 20 and local Node 26.3.1)
- Optional: Docker & Docker Compose (for PostgreSQL 16 full-stack local deployment)

### 1. Backend + Remote MCP Server (Port 8000, SQLite default)

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.lock.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.scripts.ingest_dataset
.\.venv\Scripts\uvicorn.exe app.main:asgi_app --host 0.0.0.0 --port 8000
```

**macOS / Linux (Bash):**
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.lock.txt
.venv/bin/alembic upgrade head
.venv/bin/python -m app.scripts.ingest_dataset
.venv/bin/uvicorn app.main:asgi_app --host 0.0.0.0 --port 8000
```

Endpoints:
- REST API: `http://localhost:8000`
- OpenAPI Docs: `http://localhost:8000/docs`
- Streamable HTTP MCP: `http://localhost:8000/mcp`
- Health Check: `http://localhost:8000/health`

### 2. Frontend (Port 3000)

```bash
cd frontend
npm ci
npm run dev
```
- Web UI: `http://localhost:3000`

### 3. Docker Compose (PostgreSQL 16 + Backend/MCP + Frontend)

```bash
cp .env.example .env
# Edit .env: set strong APP_SECRET_KEY, POSTGRES_PASSWORD, and optional LLM API key
docker compose up --build -d
curl http://localhost:8000/health
```

> Note: Docker is not installed on the workstation used during development, so Dockerfiles and `docker-compose.yml` are prepared and syntax-reviewed but were not executed locally.

### 4. Tests & Evaluation

```bash
# Backend unit, integration, guardrail, and 25 advanced agent tests (37 total)
backend/.venv/Scripts/python.exe -m pytest -v backend/tests/test_twiggy_genie.py backend/tests/test_advanced_agent.py

# Reproducible 40-intent + 6-adversarial evaluation runner
backend/.venv/Scripts/python.exe eval/run_eval.py

# Live official MCP Python SDK client check (requires backend running on :8000)
backend/.venv/Scripts/python.exe backend/tests/verify_mcp_live.py

# Frontend typecheck & production build
cd frontend && npx tsc --noEmit && npm run build
```

### 5. Cloud Deployment
- **Frontend (Netlify):** [netlify.toml](netlify.toml) (`base = "frontend"`, `command = "npm run build"`, `publish = "out"`, `NEXT_OUTPUT_EXPORT = "true"`, `NETLIFY_NEXT_PLUGIN_SKIP = "true"`).
- **Backend + PostgreSQL (Render):** [render.yaml](render.yaml) (uses [backend/Dockerfile](backend/Dockerfile) with `${PORT:-8000}` and automatic `postgres://` → `postgresql+psycopg2://` normalization).
- See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for step-by-step wiring of `NEXT_PUBLIC_API_URL` and `ALLOWED_ORIGINS`.

---

## Environment Variables (`.env.example`)

Copy [`.env.example`](.env.example) to `.env` before running Docker Compose or overriding defaults. **Never commit `.env`, API keys, tokens, or `.db` files**, and **never put secrets in `NEXT_PUBLIC_*` variables**.

| Variable | Default in `.env.example` | Purpose |
| --- | --- | --- |
| `APP_ENV` | `development` | Runtime mode (`development` / `production`) |
| `APP_NAME` | `Twiggy Genie` | Application display name |
| `APP_SECRET_KEY` | `replace-with-a-long-random-secret-key` | App secret key (**rotate to 32+ random bytes in prod**) |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated CORS allowlist (include Netlify URL in prod) |
| `DATABASE_URL` | `sqlite:///./twiggy_genie.db` | SQLite default; supports `postgres://`, `postgresql://`, `postgresql+psycopg2://` |
| `DATASET_DIR` | `../twiggy_genie_v1` | Path to official `twiggy_genie_v1` dataset |
| `ACCESS_TOKEN_TTL_MINUTES` | `1440` | User session Bearer token TTL (24h) |
| `EVAL_TOKEN_TTL_MINUTES` | `240` | Eval Bearer token TTL (4h) |
| `CONFIRMATION_TTL_MINUTES` | `10` | Single-use `cfm_*` confirmation expiry |
| `RATE_LIMIT_REQUESTS_PER_MINUTE` | `180` | Sliding-window rate limit per IP/token |
| `DEMO_ENABLE_MANUAL_ADVANCE` | `true` | Enables manual order status advance for demos (`false` for strict eval) |
| `SIMULATOR_ENABLED` | `true` | Runs background `PLACED → DELIVERED` order lifecycle simulator |
| `SIMULATOR_INTERVAL_SECONDS` | `15` | Seconds between simulated order state transitions |
| `HIGH_VALUE_THRESHOLD_INR` | `2000` | Orders strictly above this INR amount require dual explicit approval |
| `BASE_DELIVERY_FEE_INR` | `19` | Base delivery fee |
| `EXTRA_KM_FEE_INR` | `4` | Per-km fee beyond `FREE_EXTRA_KM_LIMIT` |
| `FREE_EXTRA_KM_LIMIT` | `3.0` | Distance covered by base fee (km) |
| `MAX_DELIVERY_FEE_INR` | `49` | Cap on delivery fee |
| `PLATFORM_FEE_INR` | `5` | Flat platform fee |
| `GST_RATE` | `0.05` | 5% GST rate |
| `TRAVEL_MINUTES_BASE` | `4` | Fixed travel offset (minutes) |
| `TRAVEL_MINUTES_PER_KM` | `3.0` | Deterministic distance travel multiplier (min/km) |
| `LLM_PROVIDER` | `auto` | `auto` \| `gemini` \| `openai` \| `groq` \| `openrouter` \| `deterministic` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(empty)* / `gemini-2.0-flash` | Google Gemini OpenAI-compatible provider |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | *(empty)* / `gpt-4o-mini` | OpenAI provider |
| `GROQ_API_KEY` / `GROQ_MODEL` | *(empty)* / `llama-3.3-70b-versatile` | Groq provider |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | *(empty)* / `google/gemini-2.0-flash-001` | OpenRouter provider |
| `MCP_SERVER_URL` | *(empty)* | Optional external MCP loopback URL (internal ASGI used when empty) |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Public HTTPS backend URL baked into the Next.js client bundle at build time |

---

## Test Logins & Evaluation Accounts

**No hardcoded passwords or pre-seeded user accounts exist in the repository.** For strict user isolation and security, accounts are provisioned dynamically per session or evaluation run via any of these three paths:

### Option A — Quick Eval (Recommended for Testing & Evaluators)
In the web UI, open the **Quick Eval** tab on the landing page, select diet/city/allergens/budget, and click to launch an isolated session. Or call the exact required endpoint:

**Bash (`curl`):**
```bash
curl -s -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
# Returns: {"token":"<bearer-token>"}
```

**Windows (PowerShell):**
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/eval/token" `
  -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Every call creates a **brand-new isolated user** (`is_eval_user=true`) with its own cart, orders, audit log, and Bearer token valid for both `/api/*` and `/mcp`.

### Option B — Register Your Own Account (UI or REST)
Use the **Sign Up** tab in the UI or call `POST /api/auth/register`:
```bash
curl -s -X POST http://localhost:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "tester@example.com",
    "full_name": "Test Diner",
    "password": "ChangeMe123!",
    "diet": "jain",
    "allergens": ["gluten"],
    "city": "Delhi",
    "default_budget": 600
  }'
```
Then sign in anytime via `POST /api/auth/login` with `{"email":"tester@example.com","password":"ChangeMe123!"}`.

### Suggested Guardrail Test Profiles

| Test Scenario | `diet` | `allergens` | `city` | `budget` |
| --- | --- | --- | --- | --- |
| Spicy veg + peanut allergy | `veg` | `["peanuts"]` | `Bengaluru` | `300` |
| Jain + gluten-free | `jain` | `["gluten"]` | `Delhi` | `500` |
| Eggetarian | `eggetarian` | `[]` | `Mumbai` | `400` |
| Non-veg + shellfish allergy | `nonveg` | `["shellfish"]` | `Chennai` | `800` |
| High-value dual-approval (`> ₹2,000`) | `veg` | `[]` | `Pune` | `3000` |

---

## Feature Status

| Area | Feature | Status | Notes |
| --- | --- | --- | --- |
| Dataset | Forensic audit & idempotent ingestion (`120` restaurants, `3,000` dishes, `40` intents) | Done & Verified | Source `twiggy_genie_v1/` untouched; `0` nulls/orphans |
| Auth & Isolation | Signup, Login, Logout/Revoke, Argon2id hashing, SHA-256 opaque tokens, `POST /api/eval/token` | Done & Verified | Cross-user isolation tested in `pytest` |
| Commerce APIs | Search, Details, Menu, Cart CRUD, Preview, Order, Track, Cancel, Profile, Addresses, Audit Logs | Done & Verified | Shared `commerce.py` service across REST, MCP, and Genie |
| Business Logic | Haversine ETA, itemized billing, closed-restaurant blocking (`9` closed), order simulator | Done & Verified | Configurable intervals via env vars |
| MCP Server | Remote Streamable HTTP `/mcp`, Bearer auth, exact `8` tools, no-slash ASGI rewrite | Done & Verified | Verified live via official `mcp==2.4.1` Python client |
| Guardrails | Diet matrix, allergen normalization + unknown-allergen block, `> ₹2,000` dual approval, `cfm_*` replay protection, prompt-injection quarantine (`8` restaurants) | Done & Verified | `0.0%` violation rates across `40/40` intents + `6/6` adversarial |
| Genie AI Agent | English + Hinglish NLU, multi-turn context, DB personalization, SSE streaming, visible reasoning steps & MCP tool traces, backend `ConsentGate` | Done & Verified | Provider abstraction supports Gemini/OpenAI/Groq/OpenRouter |
| Live External LLM Run | Benchmarking with a real commercial LLM API key | Pending External Key | No key present in dev env; deterministic planner ran cleanly (`$0.00`) |
| Frontend UI | Full-screen responsive Next.js 15 dashboard, enlarged `12px`-floor typography, interactive food cards, modals, live cart, orders timeline, MCP snippet | Done & Verified | Zero overflow / console errors across `1920`, `1440`, `1024`, `390` |
| CI Pipeline | GitHub Actions (`backend-and-eval` + `frontend`) | Done & Verified | Green on `main` (commit `86b0633+`) |
| Netlify Deployment | Static export live at `https://twiggy-genie-wbze.netlify.app` | Done & Verified | `HTTP 200`, headers verified, `0` console errors |
| Cloud Backend Host | Live HTTPS FastAPI + `/mcp` + PostgreSQL on Railway wired to Netlify `NEXT_PUBLIC_API_URL` | Done & Verified | `https://twiggy-genie-api-production-01e55ec8.up.railway.app` (`120` restaurants, `3,000` dishes, `8` MCP tools verified live) |
| Docker Execution | `docker-compose.yml` + Dockerfiles | Config Ready / Untested Locally | Docker CLI not installed on build machine |
| Payments & Live GPS | Real payment gateway, courier GPS tracking | Out of Scope | Simulated lifecycle states used per assessment brief |

---

## Verified Results

| Check | Result |
| --- | --- |
| Dataset ingestion (`R001`–`R120`, `D0001`–`D3000`) | **120 / 120** restaurants, **3,000 / 3,000** dishes |
| Automated `pytest` suite (`12` core + `25` advanced agent scenarios) | **37 / 37 passed** (`11.57s` latest run) |
| Official `intents.json` evaluation (all 40 intents) | **40 / 40 (100.0%)** after fixing 3 baseline failures (`37/40` first run) |
| Allergen / Dietary / Budget / Confirmation Bypass Rates | **0.0% / 0.0% / 0.0% / 0.0%** |
| Adversarial hidden-style suite | **6 / 6 passed** |
| Live official MCP Python SDK client (`verify_mcp_live.py`) | **Passed** (`all 8 tools + replay block + SSE stream`) |
| Next.js 15 production build | **Compiled cleanly** (`0` errors, `126 kB` First Load JS) |
| Live UI / Playwright verification (`1920`, `1440`, `1024`, `390` + live Netlify `1440`) | **0 console errors, 0 failed requests, 0 horizontal overflow** |

---

## AI Usage Log

This log documents both **build-time AI assistance** and **runtime AI execution** transparently.

### Build-Time AI Tooling (Development & Verification)
- **Assistant:** Antigravity (Google DeepMind agentic coding assistant)
- **How it was used:**
  1. **Dataset Forensic Inspection:** Scripted parity checks across `restaurants.{json,csv}`, `dishes.{json,csv}`, and `intents.json` — uncovered `9` closed restaurants, `8` prompt-injected descriptions, `spice_level=0`, `price_band` range `1–3`, overnight hours, and duplicate dish names without altering source data.
  2. **Backend, MCP & Security Engineering:** Implemented FastAPI APIs, SQLAlchemy 2.0 dual-engine ORM (`14` tables), Alembic migration, official `mcp==2.4.1` Streamable HTTP server (`/mcp`), Argon2id auth, SHA-256 hashed opaque tokens & `cfm_*` confirmations, atomic replay defense, and deterministic diet/allergen/budget/injection guardrails.
  3. **Genie Agent & Frontend UI:** Built modular English + Hinglish NLU (`nlu.py`), `ConsentGate`, DB-backed personalization, SSE streaming, full-screen responsive Next.js 15 layout, enlarged `12px`-floor typography, interactive food cards, and visible MCP tool traces.
  4. **Testing, Evaluation & Debugging:** Fixed baseline eval failures (`37/40` → `40/40`: bulk `> ₹2,000` alert, proactive allergen dish refusal, dessert fetch cap), `mcp==2.4.1` breaking API renames (`MCPServer`), NLU intent precedence (`"Actually, make it Jain"`), `get_menu` card overwrite bug, CI `pythonpath=.` fix (`86b0633`), and Netlify raw `.next` `404` → static export fix (`72a8ea3`).
  5. **Deployment & Docs:** Pushed clean public repo to GitHub (`kartik-alpha/twiggy-genie`), created `netlify.toml` + `render.yaml`, deployed frontend to Netlify (`twiggy-genie-wbze`), and verified HTTP `200` + Playwright screenshot.
- **Human / Tool Verification Boundary:**
  - Every claimed test count (`37/37`, `40/40`, `6/6`, live MCP client, Playwright Edge screenshots, live Netlify `HTTP 200`, GitHub CI green) came from actual executed commands.
  - Docker builds, external Render/Railway deployment, and paid commercial LLM API calls were **not** executed locally due to missing Docker CLI, backend host credentials, and LLM API keys.

### Runtime AI Provider Usage (App & Evaluation)
- **Evaluated Provider:** `deterministic` (`deterministic-mcp-planner`)
- **Total Measured Tokens / Cost (`eval/run_eval.py`):** `0` LLM tokens / **`$0.000000`**
- **Supported Live Providers (via OpenAI-compatible Chat Completions in [`providers.py`](backend/app/agent/providers.py)):**
  - `gemini` (`gemini-2.0-flash`, est. `$0.10 / $0.40` per 1M input/output tokens)
  - `openai` (`gpt-4o-mini`, est. `$0.15 / $0.60` per 1M tokens)
  - `groq` (`llama-3.3-70b-versatile`, est. `$0.59 / $0.79` per 1M tokens)
  - `openrouter` (`google/gemini-2.0-flash-001`, est. `$0.10 / $0.40` per 1M tokens)
- **Safety Boundary:** Regardless of which LLM provider is active, `place_order`, dietary/allergen filtering, closed-restaurant blocking, pricing/ETA math, confirmation hashing, and `> ₹2,000` dual approval are **enforced deterministically in backend code** — never delegated to an LLM prompt.

---

## Documentation Index

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Mermaid system, 14-table ER, sequence, decision, lifecycle, deployment diagrams & trade-offs
- [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) — Full REST & `/api/eval/token` reference
- [docs/MCP_SETUP.md](docs/MCP_SETUP.md) — MCP Inspector, Claude Desktop/Cursor config, and `curl` checks
- [docs/SECURITY.md](docs/SECURITY.md) — Auth, isolation, confirmation replay defense, prompt-injection controls
- [docs/DATASET_ANALYSIS.md](docs/DATASET_ANALYSIS.md) — Complete data dictionary & injection inventory
- [docs/DATA_QUALITY_REPORT.md](docs/DATA_QUALITY_REPORT.md) — Forensic parity checks & discrepancies
- [docs/EVAL_RESULTS.md](docs/EVAL_RESULTS.md) — Per-intent 40/40 results & adversarial report
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Local, Docker Compose, Netlify, and Render deployment guide
- [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) — 3/5/10-minute walkthrough + 10 evaluator Q&As + 20 cross-questions
