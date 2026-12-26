# Twiggy Genie — Order Food From Any AI Assistant, Over MCP

Production-oriented food-ordering platform built for **India AI Open, Round 2 (AI Engineer — Build)** on the official `twiggy_genie_v1` dataset (**120 restaurants, 3,000 dishes, 40 sample intents, 6 cities**).

## Highlights

- **Unified FastAPI + Remote Streamable HTTP MCP Server (`/mcp`)** using the official `mcp==2.4.1` Python SDK (`stateless_http=True`, `json_response=True`, zero `307` redirects on `/mcp`).
- **Exact 8 Authenticated MCP Tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Hard Deterministic Guardrails (Backend Code, Never Prompt-Only):**
  - Dietary compatibility (`veg`, `jain`, `eggetarian`, `nonveg`).
  - Allergen blocking with singular/plural normalization + conservative unknown-allergen rejection.
  - Closed-restaurant enforcement (`9` closed restaurants rejected at cart/preview/order).
  - Transparent Haversine ETA (`prep_minutes + travel_minutes`) and itemized INR billing.
  - Cryptographic, expiring, single-use `confirmation_id` bound to user + cart snapshot hash + `> ₹2,000` dual explicit approval.
  - Prompt-injection quarantine across all `8` flagged restaurant descriptions.
- **Required Evaluation Endpoint:** `POST /api/eval/token` always provisions a fresh isolated user and returns `{"token": "..."}`.
- **Genie Web Agent:** Provider abstraction (Gemini / OpenAI / Groq / OpenRouter) with zero-key deterministic MCP tool planner fallback, modular English + Hinglish NLU (`nlu.py`), real DB-backed personalization (`personalization.py`), visible reasoning steps (`Step 1…N`) + expandable MCP tool traces, SSE streaming, removable active-constraint chips, and backend `ConsentGate`.
- **Next.js 15 Full-Screen Dashboard:** Fluid 92% landing/auth/quick-eval (`55%/45%` split), full-viewport SaaS shell (`240px` sidebar + flexible main + `340px`/`360px` live Cart), enlarged readable typography (`12px` floor), interactive food/restaurant cards (`Add to Cart`, `Menu` modal, `Details` modal, `Alts`), Explore with guardrail testing, Orders timeline with live simulator, Profile/Address/Audit Log, and copyable MCP config.

## Verified Results

| Check | Result |
| --- | --- |
| Dataset ingestion (`R001`–`R120`, `D0001`–`D3000`) | **120 / 120** restaurants, **3,000 / 3,000** dishes |
| Automated `pytest` suite (`12` core + `25` advanced agent scenarios) | **37 / 37 passed (`9.84s`)** |
| Official `intents.json` evaluation (all 40 intents) | **40 / 40 (100.0%)** after fixing 3 baseline failures (`37/40` first run) |
| Allergen / Dietary / Budget / Confirmation Bypass Rates | **0.0% / 0.0% / 0.0% / 0.0%** |
| Adversarial hidden-style suite | **6 / 6 passed** |
| Live official MCP Python SDK client (`verify_mcp_live.py`) | **Passed (`LIVE_MCP_EXIT=0`, all 8 tools + replay block + SSE stream)** |
| Next.js 15 production build | **Compiled cleanly (0 errors, `126 kB` First Load JS)** |
| Live UI / Playwright verification (`1920`, `1440`, `1024`, `390`) | **0 console errors, 0 horizontal overflow** |

> **Transparency Note:** Evaluation ran against the built-in `deterministic` MCP tool planner (`$0.0000` measured LLM cost) because no external LLM API key was present in the local environment. Configure any key in `.env` to benchmark live LLM tool calling transparently.

## Quick Start

### 1. Backend + MCP Server (Port 8000)
```powershell
cd backend
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.scripts.ingest_dataset
.\.venv\Scripts\uvicorn.exe app.main:asgi_app --host 0.0.0.0 --port 8000
```

### 2. Frontend (Port 3000)
```powershell
cd frontend
npm run dev
```

### 3. Tests & Evaluation
```powershell
backend\.venv\Scripts\python.exe -m pytest -v backend/tests/test_twiggy_genie.py backend/tests/test_advanced_agent.py
backend\.venv\Scripts\python.exe eval/run_eval.py
```

### 4. Docker Compose (PostgreSQL 16 + Backend/MCP + Frontend)
```bash
cp .env.example .env
docker compose up --build -d
```

## Documentation Index

- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — Mermaid system, ER, sequence, decision, and lifecycle diagrams
- [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) — Full REST & `/api/eval/token` reference
- [MCP_SETUP.md](docs/MCP_SETUP.md) — MCP Inspector, Claude Desktop/Cursor config, and `curl` checks
- [SECURITY.md](docs/SECURITY.md) — Auth, isolation, confirmation replay defense, prompt-injection controls
- [DATASET_ANALYSIS.md](docs/DATASET_ANALYSIS.md) — Complete data dictionary & injection inventory
- [DATA_QUALITY_REPORT.md](docs/DATA_QUALITY_REPORT.md) — Forensic parity checks & discrepancies
- [EVAL_RESULTS.md](docs/EVAL_RESULTS.md) — Per-intent 40/40 results & adversarial report
- [DEPLOYMENT.md](docs/DEPLOYMENT.md) — Local, Docker Compose, and cloud deployment guide
- [WALKTHROUGH.md](docs/WALKTHROUGH.md) — 3/5/10-minute walkthrough + 10 evaluator Q&As + 20 cross-questions
