"""CyberShield FL - Health & Database Connectivity Endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from backend.app.core.config import Settings, get_settings
from backend.app.core.database import check_database_health, get_db
from backend.app.schemas.experiment import DatabaseHealthResponse, HealthResponse

router = APIRouter(prefix="/api/health", tags=["System Health"])


@router.get("", response_model=HealthResponse, summary="Application health check")
def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
    )


@router.get(
    "/database",
    response_model=DatabaseHealthResponse,
    summary="PostgreSQL / database connectivity check",
)
def get_database_health(db: Session = Depends(get_db)) -> JSONResponse | DatabaseHealthResponse:
    ok, dialect, detail = check_database_health(db)
    payload = DatabaseHealthResponse(
        status="ok" if ok else "unavailable",
        connected=ok,
        dialect=dialect,
        detail=detail,
    )
    if not ok:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(),
        )
    return payload
