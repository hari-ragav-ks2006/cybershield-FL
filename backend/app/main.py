"""CyberShield FL - Hardened FastAPI Application Entry Point."""

from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.api.experiments import router as experiments_router
from backend.app.api.health import router as health_router
from backend.app.api.models import router as models_router
from backend.app.api.predict import router as predict_router
from backend.app.api.security import router as security_router
from backend.app.core.config import Settings, get_settings
from backend.app.core.middleware import BoundedBodyMiddleware, RequestGuardMiddleware, SecurityHeadersMiddleware
from backend.app.core.security_audit import redact_sensitive

logger = logging.getLogger("cybershield.api")


def _configure_logging(log_level: str) -> None:
    logging.basicConfig(
        level=getattr(logging, log_level.upper(), logging.INFO),
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    active_settings = custom_settings or get_settings()
    _configure_logging(active_settings.LOG_LEVEL)
    active_settings.validate_production_readiness()

    settings_provider = (lambda: custom_settings) if custom_settings is not None else get_settings

    app = FastAPI(
        title=active_settings.APP_NAME,
        version=active_settings.APP_VERSION,
        description=(
            "Privacy-Preserving Collaborative Intrusion Detection Backend API. "
            "Exposes experiment telemetry, Flower FedAvg round/client metrics, "
            "model registry metadata, security operations telemetry, and PyTorch MLP "
            "inference over 48 preprocessed features."
        ),
        docs_url="/docs" if active_settings.effective_docs_enabled else None,
        redoc_url="/redoc" if active_settings.effective_docs_enabled else None,
        openapi_url="/openapi.json" if active_settings.effective_docs_enabled else None,
    )
    app.state.settings = active_settings

    # Layer 2 & 3: Request body-size cap, probe detection, rate limit & security headers
    app.add_middleware(BoundedBodyMiddleware, max_bytes=active_settings.MAX_REQUEST_BODY_BYTES)
    app.add_middleware(RequestGuardMiddleware, settings_provider=settings_provider)
    app.add_middleware(SecurityHeadersMiddleware, settings_provider=settings_provider)

    # Layer 1 (outermost in Starlette LIFO stack): Restrictive CORS even on guard error responses
    app.add_middleware(
        CORSMiddleware,
        allow_origins=active_settings.CORS_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-API-Key", "X-Request-ID"],
    )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": "http_error", "detail": str(exc.detail)},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # Sanitize validation errors: strip reflected `input` / raw ctx objects
        safe_errors = [
            {
                "loc": list(err.get("loc", ()))[:1],
                "msg": err.get("msg"),
                "type": err.get("type"),
            }
            for err in exc.errors()[:8]
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={"error": "validation_error", "detail": str(safe_errors)},
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.error("Unhandled backend exception: %s", redact_sensitive(str(exc)))
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": "internal_server_error", "detail": "An internal error occurred."},
        )

    app.include_router(health_router)
    app.include_router(experiments_router)
    app.include_router(models_router)
    app.include_router(predict_router)
    app.include_router(security_router)

    return app


app = create_app()
