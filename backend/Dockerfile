FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for psycopg2 if needed
RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev gcc curl \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.lock.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend /app/backend
COPY twiggy_genie_v1 /app/twiggy_genie_v1

WORKDIR /app/backend
ENV PYTHONPATH=/app/backend
ENV DATASET_DIR=/app/twiggy_genie_v1
ENV PYTHONUNBUFFERED=1

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD sh -c 'curl -f http://localhost:${PORT:-8000}/health || exit 1'

CMD ["sh", "-c", "alembic upgrade head && python -m app.scripts.ingest_dataset && uvicorn app.main:asgi_app --host 0.0.0.0 --port ${PORT:-8000}"]
