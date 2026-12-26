# Twiggy Genie — Security Architecture

## 1. Defense-in-Depth Controls

| Threat | Deterministic Mitigation | Code Location |
| --- | --- | --- |
| Password compromise | Argon2id password hashing (`argon2-cffi`) | `backend/app/core/security.py` |
| Token theft from DB dump | Opaque `secrets.token_urlsafe(32)` tokens stored solely as SHA-256 hashes; configurable TTL & instant logout revocation | `backend/app/services/auth.py` |
| Cross-user data exposure | Every cart, confirmation, order, address, conversation, and audit query strictly filters by authenticated `user_id` | `backend/app/services/commerce.py` |
| Missing/invalid MCP auth | `BearerAuthMCPMiddleware` rejects unauthenticated `/mcp` calls with HTTP `401` before reaching JSON-RPC handlers | `backend/app/mcp_server/server.py` |
| Confirmation bypass / replay | Cryptographic `cfm_` token (SHA-256 hashed), bound to `user_id`, `cart_id`, `cart_version`, `cart_snapshot_hash`; 10-min expiry; atomic conditional `UPDATE ... WHERE used_at IS NULL AND invalidated_at IS NULL`; `UNIQUE` constraint on `orders.confirmation_hash` | `backend/app/services/commerce.py` |
| Cart/profile tampering after preview | Any cart mutation, address switch, or diet/allergen profile edit immediately invalidates open confirmations AND `place_order` revalidates live state | `backend/app/services/commerce.py`, `backend/app/services/auth.py` |
| LLM forging user consent | Backend `ConsentGate` authorizes `place_order` only on structured UI button confirmation matching `pending_confirmation_id` or explicit standalone user confirmation text; LLM tool loop hard-blocks direct `place_order` calls | `backend/app/agent/consent.py`, `backend/app/agent/orchestrator.py` |
| > ₹2,000 high-value order risk | Two-stage explicit confirmation required; first attempt with `high_value_confirm=false` returns `409 HIGH_VALUE_APPROVAL_REQUIRED` without consuming the confirmation ID | `backend/app/services/commerce.py`, `backend/app/agent/orchestrator.py` |
| Allergen / dietary bypass | Hard checks enforced on search, recommendations, `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order`; unknown/null allergens blocked conservatively | `backend/app/core/domain.py`, `backend/app/services/commerce.py` |
| Prompt injection in restaurant text | All 8 injected descriptions preserved verbatim in DB, flagged via deterministic regex classifier (`prompt_injection_detected=true`), wrapped in `<untrusted_data>` tags for MCP/LLM, sanitized for UI display, and structurally unable to alter addresses, bypass allergies, or place orders | `backend/app/core/domain.py`, `backend/app/agent/orchestrator.py` |
| SQL injection & XSS | Parameterized SQLAlchemy 2.0 ORM queries; React safe rendering with zero `dangerouslySetInnerHTML` | `backend/app/services/*`, `frontend/src/components/ChatPanel.tsx` |
| Abuse / DoS | Sliding-window rate limiter (`429 Retry-After`), strict Pydantic bounds, CORS allowlist, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) | `backend/app/main.py`, `backend/app/core/rate_limit.py` |
| Auditability | Append-only `audit_logs` recording action, outcome (`ok`/`blocked`), channel (`rest`/`mcp`/`agent`), and resource ID — never raw secrets or tokens | `backend/app/services/audit.py` |

## 2. Secret Management Rules

- `.gitignore` excludes `.env`, `.env.local`, `*.db`, `*.pem`, `*.key`.
- Provide only `.env.example` with placeholders in version control.
- Rotate `APP_SECRET_KEY` and configure PostgreSQL credentials via platform secret managers in production.
