"""CyberShield FL - Hardened SQLAlchemy Engine & Session Lifecycle Management."""

from __future__ import annotations

from collections.abc import Generator
import logging

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.app.core.config import get_settings
from backend.app.core.security_audit import redact_sensitive

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base declarative class for all CyberShield FL ORM models."""


def create_db_engine(database_url: str | None = None) -> Engine:
    """Create a configured SQLAlchemy Engine with TLS support for PostgreSQL or SQLite."""
    settings = get_settings()
    url = database_url or settings.effective_database_url
    if url.startswith("sqlite"):
        return create_engine(
            url,
            connect_args={"check_same_thread": False},
            future=True,
        )

    connect_args: dict[str, object] = {}
    if url.startswith("postgresql"):
        connect_args["sslmode"] = settings.effective_sslmode

    return create_engine(
        url,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        pool_recycle=1800,
        future=True,
    )


engine = create_db_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency providing a scoped SQLAlchemy database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health(db: Session) -> tuple[bool, str, str]:
    """Execute a lightweight SELECT 1 check without leaking credentials."""
    dialect = db.bind.dialect.name if db.bind is not None else get_settings().database_dialect
    try:
        result = db.execute(text("SELECT 1")).scalar()
        if result == 1:
            return True, dialect, "Database connection healthy"
        return False, dialect, f"Unexpected health query result: {result}"
    except Exception as exc:
        logger.warning(
            "Database health check failed (%s): %s",
            dialect,
            redact_sensitive(str(exc)),
        )
        return False, dialect, "Database connection unavailable"
