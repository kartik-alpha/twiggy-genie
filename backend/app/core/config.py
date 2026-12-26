"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_ROOT.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_env: str = "development"
    app_name: str = "Twiggy Genie"
    app_secret_key: str = "dev-only-change-in-production-twiggy-genie"
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Database
    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'twiggy_genie.db').as_posix()}"

    # Dataset
    dataset_dir: str = str(PROJECT_ROOT / "twiggy_genie_v1")

    # Auth / TTL
    access_token_ttl_minutes: int = 1440
    eval_token_ttl_minutes: int = 240
    confirmation_ttl_minutes: int = 10
    rate_limit_requests_per_minute: int = 180
    demo_enable_manual_advance: bool = True

    # Order simulator
    simulator_enabled: bool = True
    simulator_interval_seconds: int = 15

    # Commerce pricing & ETA
    high_value_threshold_inr: int = 2000
    base_delivery_fee_inr: int = 19
    extra_km_fee_inr: int = 4
    free_extra_km_limit: float = 3.0
    max_delivery_fee_inr: int = 49
    platform_fee_inr: int = 5
    gst_rate: float = 0.05
    travel_minutes_base: int = 4
    travel_minutes_per_km: float = 3.0

    # AI Provider
    llm_provider: str = "auto"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    openrouter_api_key: str = ""
    openrouter_model: str = "google/gemini-2.0-flash-001"
    mcp_server_url: str = ""

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg2://" + url[len("postgresql://") :]
        return url

    @property
    def is_sqlite(self) -> bool:
        return self.normalized_database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
