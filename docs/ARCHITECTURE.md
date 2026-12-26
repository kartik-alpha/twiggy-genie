# Twiggy Genie — System Architecture

## 1. High-Level System Diagram

```mermaid
flowchart LR
    UI["Next.js Web App (Port 3000)<br/>Chat + Explore + Live Cart + Orders + Profile"]
    EXT["External AI Assistants<br/>(Claude / Cursor / MCP Inspector)"]
    API["FastAPI Unified Server (Port 8000)<br/>REST /api/* + SSE /api/chat/stream"]
    MCP["Remote MCP Server (/mcp)<br/>Streamable HTTP · Bearer Auth<br/>8 Authenticated Tools"]
    AGENT["Genie Agent Orchestrator<br/>LLM Provider Abstraction / Deterministic Planner<br/>+ Backend ConsentGate"]
    SVC["Shared Commerce Service<br/>Diet · Allergens · ETA · Pricing · Confirmations"]
    DB[("PostgreSQL 16 / SQLite<br/>120 Restaurants · 3,000 Dishes · Orders · Audit")]
    SIM["Order Lifecycle Simulator<br/>Background Async Task"]

    UI -- "Bearer Token (REST / SSE)" --> API
    EXT -- "Bearer Token (Streamable HTTP JSON-RPC)" --> MCP
    API --> AGENT
    AGENT -- "Exact 8 MCP Tools" --> MCP
    API --> SVC
    MCP --> SVC
    SVC --> DB
    SIM --> DB
```

## 2. Database Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ USER_ADDRESSES : has
    USERS ||--o{ API_TOKENS : owns
    USERS ||--|| CARTS : owns
    USERS ||--o{ ORDER_CONFIRMATIONS : receives
    USERS ||--o{ ORDERS : places
    USERS ||--o{ CONVERSATIONS : starts
    RESTAURANTS ||--o{ DISHES : serves
    CARTS ||--o{ CART_ITEMS : contains
    DISHES ||--o{ CART_ITEMS : references
    ORDERS ||--o{ ORDER_ITEMS : snapshots
    ORDERS ||--o{ ORDER_STATUS_EVENTS : tracks
    CONVERSATIONS ||--o{ MESSAGES : stores

    USERS {
        int id PK
        string email UK
        string password_hash "Argon2id"
        string diet "veg|jain|eggetarian|nonveg"
        json allergens
        string city
        int default_budget
        bool is_eval_user
    }
    RESTAURANTS {
        string id PK "R001..R120"
        string city
        string cuisine
        text description "Verbatim untrusted text"
        float lat
        float lng
        bool is_open
        int price_band "1..4"
        bool prompt_injection_detected
    }
    DISHES {
        string id PK "D0001..D3000"
        string restaurant_id FK
        string veg_type "veg|egg|nonveg"
        bool jain_friendly
        int spice_level "0..5"
        json allergens "null = unknown/blocked"
        bool allergens_verified
        int price
        int prep_minutes
    }
    ORDER_CONFIRMATIONS {
        int id PK
        string confirmation_hash UK "SHA-256"
        int user_id FK
        int cart_version
        string cart_snapshot_hash
        int grand_total
        bool requires_high_value_approval
        datetime expires_at
        datetime used_at "atomic single-use"
        datetime invalidated_at
    }
```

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
    SVC->>DB: Atomic UPDATE used_at=now WHERE used_at IS NULL & invalidated_at IS NULL
    SVC->>DB: Create Order + OrderItems + clear Cart
    SVC-->>User: Order ORD-XXXXXXXX (PLACED)
```

## 4. Agent Decision Flow

```mermaid
flowchart TD
    IN["User Message / UI Action"] --> CG{"Backend ConsentGate"}
    CG -- "Authorized explicit confirm + active cfm_*" --> PLACE["MCP: place_order"]
    PLACE -- ">₹2,000 stage 1" --> HV["Ask 2nd High-Value Approval"]
    PLACE -- "Success" --> DONE["Return Order Receipt"]
    CG -- "Not a confirmation" --> AMB{"Ambiguous or Empty-Cart Follow-up?"}
    AMB -- "Yes" --> ASK["Ask 1 Clarifying Question"]
    AMB -- "No" --> LLM{"Live LLM Key Configured?"}
    LLM -- "Yes" --> TOOL_LLM["Tool-Calling Loop (Gemini/OpenAI/Groq/OpenRouter)<br/>place_order hard-blocked without ConsentGate"]
    LLM -- "No" --> DET["Deterministic MCP Tool Planner<br/>search -> get_menu -> guardrail check -> add_to_cart -> preview_order"]
```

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

## 6. Key Engineering Trade-Offs

1. **Unified ASGI Server (`uvicorn app.main:asgi_app`)**: Mounting `/mcp` (official `mcp` v2.x `MCPServer.streamable_http_app`) directly inside FastAPI eliminates inter-service auth drift, halves deployment complexity, and keeps REST, MCP, and Genie sharing the exact same SQLAlchemy transactions and commerce service.
2. **No-Slash `/mcp` ASGI Rewrite**: Starlette mounts normally issue a `307 Temporary Redirect` from `/mcp` → `/mcp/`, which breaks strict MCP HTTP clients. `_NoSlashMCPRewriteASGI` rewrites `/mcp` internally so both `/mcp` and `/mcp/` respond `200 OK` directly.
3. **SHA-256 Hashed Opaque Bearer Tokens & Confirmation IDs**: Only SHA-256 digests are persisted in `api_tokens` and `order_confirmations`. Even a database dump cannot expose usable bearer tokens or unredeemed confirmation IDs.
4. **Dual-Engine Schema (PostgreSQL 16 + SQLite)**: Docker Compose runs PostgreSQL 16; local development/CI without Docker runs SQLite with `WAL` + `PRAGMA foreign_keys=ON` and Alembic `render_as_batch=True`.
5. **Deterministic ETA & Pricing Model**: `ETA = prep_minutes + max(5, ceil(4 + haversine_km * 3.0))`. Billing is explicit: `subtotal + delivery_fee (₹19 base + ₹4/km after 3 km, capped ₹49) + ₹5 platform_fee + 5% GST`.
6. **Conservative Unknown-Allergen Policy**: Official dataset `[]` rows carry `allergens_verified=True`. Any dish with `allergens=None` or `allergens_verified=False` is blocked for every user with at least one allergen declared.
7. **Honest Provider Abstraction**: Supports Gemini, OpenAI, Groq, and OpenRouter via OpenAI-compatible Chat Completions. When no key is supplied, Genie falls back transparently to its deterministic MCP tool planner and labels the provider in both the UI and evaluation reports (`$0.0000` measured LLM cost).
