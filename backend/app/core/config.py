"""CyberShield FL - Hardened Application Configuration & Production Guardrails."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy.engine import make_url

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
_WEAK_SECRET_MARKERS = (
    "change_this",
    "change_me",
    "changeme",
    "dev-only",
    "replace_with",
    "cybershield_secret",
    "your_strong_local_password",
    "placeholder",
)


class Settings(BaseSettings):
    """Environment-driven settings for FastAPI, PostgreSQL, Security, and ML inference."""

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    # Application
    APP_NAME: str = "CyberShield FL API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    BACKEND_HOST: str = "127.0.0.1"
    BACKEND_PORT: int = 8000
    ENABLE_DOCS: bool | None = None
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Security & Authentication
    SECRET_KEY: str = "dev-only-ephemeral-signing-key-override-in-env"
    API_AUTH_REQUIRED: bool | None = None
    API_ADMIN_KEY: str | None = None
    API_OPERATOR_KEY: str | None = None
    API_READER_KEY: str | None = None
    MAX_REQUEST_BODY_BYTES: int = Field(default=65536, ge=1, le=1048576)
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_REQUESTS_PER_MINUTE: int = Field(default=120, ge=1, le=10000)
    RATE_LIMIT_PREDICT_PER_MINUTE: int = Field(default=30, ge=1, le=10000)

    # Database (PostgreSQL by default in production; overridable via DATABASE_URL)
    POSTGRES_USER: str = "cybershield"
    POSTGRES_PASSWORD: str = ""
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str = "cybershield_db"
    POSTGRES_SSLMODE: str = "prefer"
    DATABASE_URL: str | None = None

    # ML Artifacts & Experiments
    ML_EXPERIMENTS_DIR: str = str(PROJECT_ROOT / "ml" / "experiments")
    ML_CHECKPOINTS_DIR: str = str(PROJECT_ROOT / "ml" / "models" / "checkpoints")
    FEATURE_NAMES_PATH: str = str(
        PROJECT_ROOT / "ml" / "preprocessing" / "artifacts" / "feature_names.json"
    )
    PREDICTION_THRESHOLD: float = 0.5
    EXPECTED_FEATURE_COUNT: int = 48

    @field_validator("ENVIRONMENT")
    @classmethod
    def _validate_environment(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in {"development", "test", "staging", "production"}:
            raise ValueError("ENVIRONMENT must be one of: development, test, staging, production.")
        return normalized

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: Any) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                return list(json.loads(stripped))
            return [item.strip() for item in stripped.split(",") if item.strip()]
        return list(value)

    @property
    def is_production_like(self) -> bool:
        return self.ENVIRONMENT in {"staging", "production"}

    @property
    def effective_docs_enabled(self) -> bool:
        if self.ENABLE_DOCS is not None:
            return self.ENABLE_DOCS
        return self.ENVIRONMENT != "production"

    @property
    def effective_auth_required(self) -> bool:
        if self.API_AUTH_REQUIRED is not None:
            return self.API_AUTH_REQUIRED
        return self.is_production_like

    @property
    def effective_sslmode(self) -> str:
        if self.ENVIRONMENT == "production" and self.POSTGRES_SSLMODE == "prefer":
            return "require"
        return self.POSTGRES_SSLMODE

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

    def validate_production_readiness(self) -> None:
        """Fail closed when staging/production runs with weak or missing security controls."""
        if "*" in self.CORS_ORIGINS:
            raise ValueError("Wildcard '*' CORS_ORIGINS is prohibited; specify exact origins.")

        if not self.is_production_like:
            return

        if not self.API_ADMIN_KEY or len(self.API_ADMIN_KEY) < 24:
            raise ValueError(
                "API_ADMIN_KEY (>= 24 chars) is mandatory in staging/production environments."
            )

        lowered_secret = self.SECRET_KEY.lower()
        if len(self.SECRET_KEY) < 32 or any(m in lowered_secret for m in _WEAK_SECRET_MARKERS):
            raise ValueError(
                "SECRET_KEY must be a strong (>= 32 chars) non-placeholder random secret in staging/production."
            )

        if not self.DATABASE_URL and (
            not self.POSTGRES_PASSWORD
            or any(m in self.POSTGRES_PASSWORD.lower() for m in _WEAK_SECRET_MARKERS)
        ):
            raise ValueError(
                "POSTGRES_PASSWORD must be a strong non-placeholder credential in staging/production."
            )

        if not self.effective_auth_required:
            raise ValueError("API authentication is mandatory in staging and production.")
        credentials = [key for key in (
            self.API_ADMIN_KEY, self.API_OPERATOR_KEY, self.API_READER_KEY
        ) if key is not None]
        for key in credentials:
            if (not 24 <= len(key) <= 512 or not key.isascii() or not key.isprintable()
                    or " " in key or any(m in key.lower() for m in _WEAK_SECRET_MARKERS)):
                raise ValueError("Use non-placeholder, printable API keys of 24 to 512 characters.")
        if len(set(credentials + [self.SECRET_KEY])) != len(credentials) + 1:
            raise ValueError("Each role and the application secret require distinct credentials.")

        if self.ENVIRONMENT == "production":
            if not self.RATE_LIMIT_ENABLED:
                raise ValueError("Rate limiting is required in production.")
            if self.effective_docs_enabled:
                raise ValueError("Disable interactive API documentation in production.")
            for origin in self.CORS_ORIGINS:
                parsed = urlsplit(origin)
                if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
                        or parsed.path or parsed.query or parsed.fragment or "*" in origin):
                    raise ValueError("Configure exact HTTPS origins in production.")
            if self.database_dialect != "postgresql" or self.effective_sslmode not in {
                "require", "verify-ca", "verify-full"
            }:
                raise ValueError("Production requires PostgreSQL with TLS.")
            if self.DATABASE_URL:
                url = make_url(self.DATABASE_URL)
                password = url.password
                if (not password or len(password) < 16
                        or any(m in password.lower() for m in _WEAK_SECRET_MARKERS)):
                    raise ValueError("Configure a unique database credential of at least 16 characters.")
                if "sslmode" in url.query and url.query["sslmode"] != self.effective_sslmode:
                    raise ValueError("DATABASE_URL and POSTGRES_SSLMODE must agree.")
            elif len(self.POSTGRES_PASSWORD) < 16:
                raise ValueError("Configure a database credential of at least 16 characters.")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application Settings instance."""
    return Settings()
