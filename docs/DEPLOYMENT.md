# Twiggy Genie — Deployment Guide

## 1. Local Development (Zero External Setup)

### Backend + MCP Server (SQLite)
```powershell
cd backend
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.scripts.ingest_dataset
.\.venv\Scripts\uvicorn.exe app.main:asgi_app --host 0.0.0.0 --port 8000 --reload
```
- REST API: `http://localhost:8000`
- OpenAPI Docs: `http://localhost:8000/docs`
- MCP Streamable HTTP: `http://localhost:8000/mcp`
- Health Check: `http://localhost:8000/health`

### Frontend
```powershell
cd frontend
npm run dev
```
- Web UI: `http://localhost:3000`

## 2. Docker Compose (Production-Like Stack with PostgreSQL 16)

> Note: Docker is not installed on the local build workstation used for this run; Dockerfiles and `docker-compose.yml` are prepared for deployment on any Docker-enabled host or cloud platform.

```bash
cp .env.example .env
# Edit .env: set strong APP_SECRET_KEY, POSTGRES_PASSWORD, and optional LLM API key
docker compose up --build -d
```

Check health:
```bash
curl http://localhost:8000/health
```

## 3. Cloud Deployment (Netlify Frontend + Render / Railway Backend)

### Live Production Deployment (Active)
- **Frontend (Netlify):** `https://twiggy-genie-wbze.netlify.app` (`NEXT_PUBLIC_API_URL=https://twiggy-genie-api-production-01e55ec8.up.railway.app`)
- **Backend + MCP (Railway):** `https://twiggy-genie-api-production-01e55ec8.up.railway.app` (project `twiggy-genie`, env `production`, attached PostgreSQL service with persistent 500 MB volume)
- **Remote MCP URL:** `https://twiggy-genie-api-production-01e55ec8.up.railway.app/mcp` (Streamable HTTP, Bearer token from `/api/eval/token` or `/api/auth/login`)

### Frontend — Netlify (`netlify.toml`)
- **Live Netlify site**: `https://twiggy-genie-wbze.netlify.app` (project: `twiggy-genie-wbze`)
- `netlify.toml` at repo root configures:
  - `base = "frontend"`
  - `command = "npm run build"`
  - `publish = ".next"`
  - `NODE_VERSION = "20"`
  - Netlify automatically detects Next.js 15 and runs the Next.js Runtime v5 (`@netlify/plugin-nextjs`).
- **Required Netlify Environment Variable (UI / CLI / API — NOT `netlify.toml`):**
  - `NEXT_PUBLIC_API_URL`: set to your deployed HTTPS backend URL (e.g., `https://twiggy-genie-api.onrender.com`) with **Builds** scope, then **redeploy** so Next.js inlines the URL into the client bundle.
  - Never put secrets in `NEXT_PUBLIC_*` variables.

### Backend + MCP + PostgreSQL 16 (`render.yaml` / `backend/Dockerfile`)
- Because Netlify hosts the Next.js frontend and does not run a continuous Python ASGI process with the background order simulator, deploy `backend/` to a persistent Python host such as **Render**, **Railway**, **Fly.io**, or **Google Cloud Run**.
- `render.yaml` at repo root is a ready-to-use Render Blueprint provisioning:
  - `twiggy-genie-db` (managed PostgreSQL)
  - `twiggy-genie-api` (Docker service using `backend/Dockerfile`, `$PORT` support, automatic Alembic migration + dataset seed on boot, `/health` check, and `ALLOWED_ORIGINS=https://twiggy-genie-wbze.netlify.app`).
- `backend/app/core/config.py` normalizes `postgres://` and `postgresql://` URLs to `postgresql+psycopg2://` automatically.
- Ensure sticky sessions are not needed because MCP uses `stateless_http=True`.
- **Required Production Env Vars**:
  - `APP_ENV=production`
  - `APP_SECRET_KEY=<32+ random bytes>`
  - `DATABASE_URL=<postgres connection string>`
  - `ALLOWED_ORIGINS=https://twiggy-genie-wbze.netlify.app`
  - `DEMO_ENABLE_MANUAL_ADVANCE=false` (optional for strict assessment)
  - Optional LLM key: `GEMINI_API_KEY` / `OPENAI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`

## 4. Troubleshooting

- **`401 Unauthorized` on `/mcp`**: Verify header is exact `Authorization: Bearer <token>` and token hasn't been revoked or expired.
- **CORS error from browser**: Ensure frontend URL is included in `ALLOWED_ORIGINS`.
- **Empty catalog**: Run `python -m app.scripts.ingest_dataset` (also runs automatically on cold start if `restaurants` table is empty).
