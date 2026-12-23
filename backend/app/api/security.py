"""CyberShield FL - RBAC Security Telemetry, Alerting & Token Revocation Endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field

from backend.app.core.security import (
    SecurityPrincipal,
    require_role,
    revocation_store,
)
from backend.app.core.security_audit import audit_store

router = APIRouter(prefix="/api/security", tags=["Security Operations"])


class RevokeTokenRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(..., min_length=8, max_length=512)


class RevokeTokenResponse(BaseModel):
    status: str
    revoked_hash_prefix: str
    total_revoked: int


@router.get("/audit", summary="Inspect recent sanitized security audit events (Admin RBAC)")
def get_security_audit_log(
    limit: int = Query(default=50, ge=1, le=200),
    principal: SecurityPrincipal = Depends(require_role("admin")),
) -> dict[str, object]:
    return {
        "total_returned": len(events := audit_store.list_events(limit=limit)),
        "requested_by": principal.principal_id,
        "events": events,
    }


@router.get("/alerts", summary="Inspect triggered critical security alerts (Admin RBAC)")
def get_security_alerts(
    limit: int = Query(default=25, ge=1, le=100),
    principal: SecurityPrincipal = Depends(require_role("admin")),
) -> dict[str, object]:
    alerts = audit_store.list_alerts(limit=limit)
    return {
        "total_returned": len(alerts),
        "requested_by": principal.principal_id,
        "alerts": alerts,
    }


@router.post(
    "/revoke",
    response_model=RevokeTokenResponse,
    summary="Immediately revoke an API credential hash (Admin RBAC)",
)
def revoke_api_credential(
    payload: RevokeTokenRequest,
    request: Request,
    principal: SecurityPrincipal = Depends(require_role("admin")),
) -> RevokeTokenResponse:
    if not payload.token.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Token must not be blank.",
        )

    prefix = revocation_store.revoke(payload.token.strip())
    audit_store.record(
        event_type="TOKEN_REVOKED",
        severity="HIGH",
        client_ip=request.client.host if request.client else "unknown",
        path=request.url.path,
        method=request.method,
        status_code=status.HTTP_200_OK,
        principal=principal.principal_id,
        details={"revoked_hash_prefix": prefix},
    )
    return RevokeTokenResponse(
        status="revoked",
        revoked_hash_prefix=prefix,
        total_revoked=revocation_store.count(),
    )
