"""CyberShield FL - Backend Application Configuration."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent


class Settings(BaseSettings):
    """Environment-driven settings for FastAPI, PostgreSQL, and ML inference."""

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    APP_NAME: str = "CyberShield FL API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    BACKEND_HOST: str = "127.0.0.1"
    BACKEND_PORT: int = 8000
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Database (PostgreSQL by default in production; overridable via DATABASE_URL)
    POSTGRES_USER: str = "cybershield"
    POSTGRES_PASSWORD: str = ""
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str = "cybershield_db"
    DATABASE_URL: str | None = None

    # ML Artifacts & Experiments
    ML_EXPERIMENTS_DIR: str = str(PROJECT_ROOT / "ml" / "experiments")
    ML_CHECKPOINTS_DIR: str = str(PROJECT_ROOT / "ml" / "models" / "checkpoints")
    FEATURE_NAMES_PATH: str = str(
        PROJECT_ROOT / "ml" / "preprocessing" / "artifacts" / "feature_names.json"
    )
    PREDICTION_THRESHOLD: float = 0.5
    EXPECTED_FEATURE_COUNT: int = 48

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: Any) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                import json

                return list(json.loads(stripped))
            return [item.strip() for item in stripped.split(",") if item.strip()]
        return list(value)

    @property
    def effective_database_url(self) -> str:
        """Return configured DATABASE_URL or construct PostgreSQL psycopg3 URL."""
        if self.DATABASE_URL:
            return self.DATABASE_URL
        return (
            f"postgresql+psycopg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    @property
    def database_dialect(self) -> str:
        """Return safe database dialect name without exposing credentials."""
        url = self.effective_database_url
        return url.split(":", 1)[0].split("+", 1)[0]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application Settings instance."""
    return Settings()
