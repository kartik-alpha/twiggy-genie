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

## 3. Cloud Deployment Recommendations

- **Backend + MCP (`backend/Dockerfile`)**: Deploy to Railway, Render, Fly.io, or AWS ECS with a managed **PostgreSQL 16** database (`DATABASE_URL=postgresql+psycopg2://...`). Ensure sticky sessions are not needed because MCP uses `stateless_http=True`.
- **Frontend (`frontend/Dockerfile` or Vercel)**: Set `NEXT_PUBLIC_API_URL` to your deployed HTTPS backend URL (e.g., `https://api.your-domain.com`), and add your frontend origin to `ALLOWED_ORIGINS` on the backend.
- **Required Production Env Vars**:
  - `APP_ENV=production`
  - `APP_SECRET_KEY=<32+ random bytes>`
  - `DATABASE_URL=<postgres connection string>`
  - `ALLOWED_ORIGINS=<https://frontend-origin>`
  - `DEMO_ENABLE_MANUAL_ADVANCE=false` (optional for strict assessment)
  - Optional LLM key: `GEMINI_API_KEY` / `OPENAI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`

## 4. Troubleshooting

- **`401 Unauthorized` on `/mcp`**: Verify header is exact `Authorization: Bearer <token>` and token hasn't been revoked or expired.
- **CORS error from browser**: Ensure frontend URL is included in `ALLOWED_ORIGINS`.
- **Empty catalog**: Run `python -m app.scripts.ingest_dataset` (also runs automatically on cold start if `restaurants` table is empty).
