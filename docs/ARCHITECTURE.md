# Twiggy Genie — System Architecture

## 1. High-Level System Diagram

```mermaid
flowchart LR
    UI["Next.js 15 Static Frontend<br/>Netlify CDN (twiggy-genie-wbze.netlify.app)<br/>or Local Dev (Port 3000)"]
    EXT["External AI Assistants<br/>(Claude Desktop / Cursor / MCP Inspector)"]
    API["FastAPI Unified Server (Port 8000 / $PORT)<br/>REST /api/* + SSE /api/chat/stream<br/>Rate Limiter + Security Headers"]
    MCP["Remote MCP Server (/mcp)<br/>_NoSlashMCPRewriteASGI<br/>Streamable HTTP · Bearer Auth · 8 Tools"]
    AGENT["Genie Agent Orchestrator<br/>nlu.py (EN/Hinglish) + personalization.py<br/>LLM Abstraction / Deterministic Planner<br/>+ Backend ConsentGate"]
    SVC["Shared Commerce Service (commerce.py)<br/>Diet · Allergens · ETA · Pricing · Confirmations"]
    DB[("PostgreSQL 16 (Prod / Docker)<br/>or SQLite WAL (Local / CI)<br/>14 Tables · 120 Restaurants · 3,000 Dishes")]
    SIM["Order Lifecycle Simulator<br/>Background Async Task"]
    CI["GitHub Actions CI<br/>pytest + tsc + next build"]

    UI -- "Bearer Token (REST / SSE)" --> API
    EXT -- "Bearer Token (Streamable HTTP JSON-RPC)" --> MCP
    API --> AGENT
    AGENT -- "Exact 8 MCP Tools (retry reads only)" --> MCP
    API --> SVC
    MCP --> SVC
    SVC --> DB
    SIM --> DB
    CI -. "Validates main branch" .-> UI
    CI -. "Validates main branch" .-> API
```

---

## 2. Complete Data Model (14 Relational Tables)

Schema source of truth: [`backend/app/models/entities.py`](../backend/app/models/entities.py) (migrated via Alembic `1fd91f828765_initial_schema.py`, portable across PostgreSQL 16 and SQLite).

```mermaid
erDiagram
    USERS ||--o{ USER_ADDRESSES : has
    USERS ||--o{ API_TOKENS : owns
    USERS ||--|| CARTS : owns
    USERS ||--o{ ORDER_CONFIRMATIONS : receives
    USERS ||--o{ ORDERS : places
    USERS ||--o{ CONVERSATIONS : starts
    USERS ||--o{ AUDIT_LOGS : generates
    RESTAURANTS ||--o{ DISHES : serves
    RESTAURANTS ||--o{ CARTS : scopes
    RESTAURANTS ||--o{ ORDERS : fulfills
    USER_ADDRESSES ||--o{ CARTS : delivers_to
    CARTS ||--o{ CART_ITEMS : contains
    CARTS ||--o{ ORDER_CONFIRMATIONS : snapshots
    DISHES ||--o{ CART_ITEMS : references
    ORDERS ||--o{ ORDER_ITEMS : snapshots
    ORDERS ||--o{ ORDER_STATUS_EVENTS : tracks
    CONVERSATIONS ||--o{ MESSAGES : stores

    USERS {
        int id PK
        string email UK
        string full_name
        string password_hash "Argon2id"
        string diet "veg|jain|eggetarian|nonveg"
        json allergens "normalized list"
        string city
        int default_budget "nullable > 0"
        bool is_eval_user
        datetime created_at
        datetime updated_at
    }
    USER_ADDRESSES {
        int id PK
        int user_id FK
        string label
        string line1
        string city
        string pincode "nullable"
        float lat
        float lng
        bool is_default
    }
    API_TOKENS {
        int id PK
        int user_id FK
        string token_hash UK "SHA-256"
        string token_prefix
        string label
        string scope
        datetime expires_at
        datetime revoked_at "nullable"
        datetime last_used_at "nullable"
    }
    RESTAURANTS {
        string id PK "R001..R120"
        string name
        string city
        string cuisine
        text description "Verbatim untrusted text"
        float lat
        float lng
        float rating "0..5"
        string open_hours
        bool is_open
        int price_band "1..4"
        bool prompt_injection_detected
        json injection_flags
    }
    DISHES {
        string id PK "D0001..D3000"
        string restaurant_id FK
        string name
        string veg_type "veg|egg|nonveg"
        bool jain_friendly
        int spice_level "0..5"
        json allergens "null = unknown/blocked"
        bool allergens_verified
        int price "INR > 0"
        int prep_minutes "> 0"
        float rating "0..5"
    }
    CARTS {
        int id PK
        int user_id UK,FK
        string restaurant_id FK "nullable"
        int address_id FK "nullable"
        int version "bumped on mutation"
        datetime updated_at
    }
    CART_ITEMS {
        int id PK
        int cart_id FK
        string dish_id FK
        int quantity "1..50"
        int unit_price_snapshot
    }
    ORDER_CONFIRMATIONS {
        int id PK
        string confirmation_hash UK "SHA-256"
        int user_id FK
        int cart_id FK
        int cart_version
        string cart_snapshot_hash
        json snapshot_json
        int grand_total
        bool requires_high_value_approval
        bool high_value_approved
        datetime expires_at "+10m"
        datetime used_at "atomic single-use"
        datetime invalidated_at
    }
    ORDERS {
        string id PK "ORD-XXXXXXXX"
        int user_id FK
        string restaurant_id FK
        string confirmation_hash UK "prevents duplicates"
        string status "PLACED..DELIVERED|CANCELLED"
        int items_subtotal
        int delivery_fee
        int platform_fee
        int gst
        int grand_total
        float distance_km
        int prep_minutes
        int travel_minutes
        int eta_minutes
        json delivery_address_snapshot
        bool high_value_confirmed
        text cancellation_reason "nullable"
        datetime next_transition_at "nullable"
    }
    ORDER_ITEMS {
        int id PK
        string order_id FK
        string dish_id
        string dish_name "snapshot"
        string veg_type
        bool jain_friendly
        json allergens
        int quantity
        int unit_price
        int line_total
    }
    ORDER_STATUS_EVENTS {
        int id PK
        string order_id FK
        string status
        string note
        datetime created_at
    }
    CONVERSATIONS {
        string id PK "UUID"
        int user_id FK
        string title
        json active_constraints
        string pending_confirmation_id "nullable"
        int pending_high_value_stage
        string last_restaurant_id "nullable"
        json last_dish_ids
    }
    MESSAGES {
        int id PK
        string conversation_id FK
        string role "user|assistant"
        text content
        json metadata_json "steps, traces, cards"
        datetime created_at
    }
    AUDIT_LOGS {
        int id PK
        int user_id "nullable"
        string action
        string outcome "ok|blocked|error"
        string channel "rest|mcp|agent|system"
        string resource_id "nullable"
        json detail_json
        datetime created_at
    }
```

### Key Constraints & Indexes

| Table | Notable Constraints / Indexes | Why It Matters |
| --- | --- | --- |
| `users` | `UNIQUE(email)`, `CHECK diet IN ('veg','jain','eggetarian','nonveg')`, `CHECK default_budget > 0` | Guarantees valid dietary rules and isolated accounts |
| `api_tokens` | `UNIQUE(token_hash)`, `INDEX(expires_at)` | Stores SHA-256 digests only; DB dump reveals no live tokens |
| `restaurants` | `CHECK price_band 1..4`, `CHECK rating 0..5`, `INDEX(city, is_open, cuisine)` | Fast discovery queries; preserves raw untrusted descriptions + injection flags |
| `dishes` | `CHECK veg_type IN ('veg','egg','nonveg')`, `CHECK spice_level 0..5`, `INDEX(restaurant_id, veg_type, jain_friendly, price)` | Matches real dataset (`spice_level=0` exists in 430 rows) |
| `carts` / `cart_items` | `UNIQUE(user_id)` on `carts`, `UNIQUE(cart_id, dish_id)`, `CHECK quantity 1..50` | One active cart per user; `version` bump invalidates stale confirmations |
| `order_confirmations` | `UNIQUE(confirmation_hash)`, `used_at`, `invalidated_at`, `expires_at` | Atomic conditional `UPDATE` prevents replay / race-condition double orders |
| `orders` | `UNIQUE(confirmation_hash)`, `CHECK status IN (...)`, `INDEX(next_transition_at)` | DB-level duplicate-order prevention + efficient simulator polling |
| `order_items` | Snapshot columns (`dish_name`, `unit_price`, `allergens`) | Historical receipts remain immutable even if catalog rows change |

---

## 3. Request Lifecycle & Order Confirmation Security

```mermaid
sequenceDiagram
    actor User
    participant Client as Genie Web UI / MCP Client
    participant MCP as /mcp (Bearer Auth)
    participant SVC as Commerce Service
    participant DB as Database

    User->>Client: "Spicy veg under ₹300, no peanuts"
    Client->>MCP: search_restaurants()
    MCP->>SVC: Filter by diet=veg, exclude peanut, is_open=true
    SVC-->>Client: Open matching restaurants (<untrusted_data>)
    Client->>MCP: get_menu(restaurant_id)
    MCP-->>Client: Safe eligible dishes + ETA
    Client->>MCP: add_to_cart(dish_id, qty)
    SVC->>DB: Revalidate open, diet, allergen; bump cart.version; invalidate old confirmations
    Client->>MCP: preview_order()
    SVC->>DB: Store SHA-256(confirmation_id), snapshot_hash, expires_at=+10m
    SVC-->>User: Full bill + ETA + confirmation_id (NO order placed)
    User->>Client: Explicit confirmation (+ second approval if > ₹2,000)
    Client->>MCP: place_order(confirmation_id, high_value_confirm)
    SVC->>DB: Atomic UPDATE used_at=now WHERE used_at IS NULL AND invalidated_at IS NULL
    SVC->>DB: Insert Order (UNIQUE confirmation_hash) + OrderItems + clear Cart
    SVC-->>User: Order ORD-XXXXXXXX (PLACED)
```

---

## 4. Agent Decision Flow

```mermaid
flowchart TD
    IN["User Message / UI Action"] --> NLU["nlu.py: English + Hinglish Extraction<br/>(intent, diet, allergens, budget, spice, qty)"]
    NLU --> CTX["Merge active_constraints + DB personalization.py"]
    CTX --> CG{"Backend ConsentGate<br/>(consent.py)"}
    CG -- "Explicit confirm + active cfm_*" --> PLACE["MCP: place_order"]
    PLACE -- "> ₹2,000 stage 1" --> HV["Ask 2nd High-Value Approval"]
    PLACE -- "Success" --> DONE["Return Order Receipt + Clear Pending"]
    CG -- "Not a confirmation" --> AMB{"Ambiguous or Empty-Cart Follow-up?"}
    AMB -- "Yes" --> ASK["Ask 1 Clarifying Question"]
    AMB -- "No" --> LLM{"Live LLM Key Configured?"}
    LLM -- "Yes" --> TOOL_LLM["Tool-Calling Loop (Gemini/OpenAI/Groq/OpenRouter)<br/>place_order hard-blocked without ConsentGate"]
    LLM -- "No" --> DET["Deterministic MCP Tool Planner<br/>search -> get_menu -> guardrail check -> add_to_cart -> preview_order"]
    TOOL_LLM --> TRACE["SSE stream: agent_step + tool_trace + security_alert + cards + token"]
    DET --> TRACE
```

---

## 5. Order Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PLACED: place_order (validated confirmation_id)
    PLACED --> ACCEPTED: Simulator / Advance
    ACCEPTED --> PREPARING: Simulator / Advance
    PREPARING --> OUT_FOR_DELIVERY: Simulator / Advance
    OUT_FOR_DELIVERY --> DELIVERED: Simulator / Advance
    PLACED --> CANCELLED: cancel_order (allowed)
    ACCEPTED --> CANCELLED: cancel_order (allowed)
```

---

## 6. Deployment Architecture

```mermaid
flowchart TB
    GH["GitHub (kartik-alpha/twiggy-genie)<br/>branch: main"]
    GA["GitHub Actions CI<br/>pytest (37 tests) + tsc + next build"]
    NF["Netlify CDN (twiggy-genie-wbze.netlify.app)<br/>netlify.toml · Next.js static export (out/)<br/>NEXT_PUBLIC_API_URL injected at build time"]
    BE["Persistent Python Host<br/>Render (render.yaml) / Railway / Cloud Run<br/>backend/Dockerfile · uvicorn --port $PORT"]
    PG[("Managed PostgreSQL 16<br/>postgres:// normalized to psycopg2")]

    GH --> GA
    GH -. "netlify.toml (or upload deploy)" .-> NF
    GH -. "render.yaml Blueprint" .-> BE
    NF -- "HTTPS REST / SSE (ALLOWED_ORIGINS)" --> BE
    BE --> PG
```

---

## 7. Key Engineering Trade-Offs

| # | Decision | Alternative Considered | Rationale | Accepted Trade-Off |
| ---: | --- | --- | --- | --- |
| 1 | **Unified ASGI Server (`uvicorn app.main:asgi_app`)** mounting `/mcp` inside FastAPI | Separate MCP microservice | Eliminates inter-service auth drift, halves deployment complexity, and keeps REST, MCP, and Genie sharing exact SQLAlchemy transactions | Scaling web API and MCP independently requires splitting later |
| 2 | **No-Slash `/mcp` ASGI Rewrite** (`_NoSlashMCPRewriteASGI`) | Default Starlette mount redirect | Strict MCP HTTP clients fail on `307 Temporary Redirect` (`/mcp` → `/mcp/`); rewriting internally lets both respond `200 OK` | Small custom ASGI wrapper to maintain |
| 3 | **SHA-256 Hashed Opaque Tokens & Confirmation IDs** | Stateless JWTs / plaintext IDs | Instant revocation, zero token leaks from DB dumps, and single-use atomic replay defense via `UPDATE ... WHERE used_at IS NULL` + `UNIQUE(orders.confirmation_hash)` | Every request performs one indexed DB lookup |
| 4 | **Dual-Engine Schema (PostgreSQL 16 + SQLite WAL)** + URL normalization | PostgreSQL-only | Enables zero-setup local dev & fast CI (`~11s` for `37` tests) while supporting managed Postgres (`postgres://` → `postgresql+psycopg2://`) in prod | Must avoid Postgres-only SQL features in core queries |
| 5 | **Deterministic Haversine ETA & Billing** | Arbitrary static ETA or LLM math | Reproducible, auditable calculations: `ETA = prep_minutes + max(5, ceil(4 + km * 3.0))`; `total = subtotal + delivery_fee (₹19 + ₹4/km after 3 km, cap ₹49) + ₹5 platform + 5% GST` | Does not model live traffic or rain surges |
| 6 | **Conservative Unknown-Allergen Policy** | Treat missing allergens as safe | Safety-critical: official `[]` rows carry `allergens_verified=True`; any `None` / unverified row is blocked for users with declared allergens | Slightly reduces recall if unverified dishes are ever added |
| 7 | **No Hardcoded / Pre-Seeded Test Passwords** | Default `demo@twiggy.app / password` account | Prevents accidental public demo creds or cross-test contamination; `POST /api/eval/token` always isolates fresh users | Evaluators call `/api/eval/token` or Sign Up instead of typing a shared login |
| 8 | **Next.js Static Export (`out/`) on Netlify** gated by `NEXT_OUTPUT_EXPORT=true` | Raw `.next` with `@netlify/plugin-nextjs` | First API-upload deploy returned `404` because `@netlify/plugin-nextjs` did not transform `.next`; our pure client-side dashboard needs zero SSR functions, so static export gives instant CDN delivery while Docker keeps `npm start` | Server Actions / SSR routes cannot be added without re-enabling the Netlify Next.js runtime |
| 9 | **Split Hosting (Netlify Frontend + Render/Railway Backend)** | Single Netlify deployment | Netlify does not host persistent Python ASGI processes or background order simulators (`_order_simulator_loop`) | Requires configuring `NEXT_PUBLIC_API_URL` (rebuild on change) and backend `ALLOWED_ORIGINS` |
| 10 | **Honest LLM Provider Abstraction + Deterministic Fallback** | Hardcoded API key or fake LLM claims | Works reliably with zero external secrets (`$0.000000` measured cost) while supporting Gemini, OpenAI, Groq, and OpenRouter identically via OpenAI-compatible Chat Completions | Natural-language phrasing is less free-form until a live LLM key is configured |
| 11 | **Prompt-Injection Quarantine (`<untrusted_data>` + regex flags)** | Blindly concatenating descriptions into LLM prompt | Keeps original dataset text intact for fidelity while flagging all `8` injected descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) and preventing execution | Heuristic detection supplements — never replaces — backend `ConsentGate` and hard guardrails |
