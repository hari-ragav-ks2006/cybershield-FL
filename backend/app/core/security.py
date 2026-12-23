"""CyberShield FL - Authentication, RBAC Authorization & Token Revocation Controls."""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import hmac
from threading import Lock
from typing import Callable

from fastapi import Depends, HTTPException, Request, status

from backend.app.core.config import Settings, get_settings
from backend.app.core.security_audit import audit_store

ROLE_WEIGHTS: dict[str, int] = {
    "reader": 1,
    "operator": 2,
    "admin": 3,
}


@dataclass(frozen=True)
class SecurityPrincipal:
    principal_id: str
    role: str
    token_prefix: str


class TokenRevocationStore:
    """In-memory SHA-256 token revocation registry (never retains plaintext secrets)."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._revoked_hashes: set[str] = set()

    @staticmethod
    def _digest(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def revoke(self, token: str) -> str:
        digest = self._digest(token)
        with self._lock:
            self._revoked_hashes.add(digest)
        return digest[:12]

    def is_revoked(self, token: str) -> bool:
        digest = self._digest(token)
        with self._lock:
            return digest in self._revoked_hashes

    def count(self) -> int:
        with self._lock:
            return len(self._revoked_hashes)

    def clear(self) -> None:
        with self._lock:
            self._revoked_hashes.clear()


revocation_store = TokenRevocationStore()


def extract_bearer_or_api_key(request: Request) -> str | None:
    """Extract credential cleanly from X-API-Key or Authorization: Bearer headers."""
    if len(request.headers.getlist("x-api-key")) + len(request.headers.getlist("authorization")) > 1:
        return None
    api_key = request.headers.get("X-API-Key")
    if api_key:
        return api_key.strip()
    auth = request.headers.get("Authorization")
    if auth and auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return None


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def verify_api_credential(token: str, settings: Settings) -> SecurityPrincipal | None:
    """Match token using constant-time hmac comparison and check revocation status."""
    if not token or len(token) > 512 or revocation_store.is_revoked(token):
        return None

    prefix = hashlib.sha256(token.encode("utf-8")).hexdigest()[:8]
    candidates: list[tuple[str, str | None, str]] = [
        ("admin-principal", settings.API_ADMIN_KEY, "admin"),
        ("operator-principal", settings.API_OPERATOR_KEY, "operator"),
        ("reader-principal", settings.API_READER_KEY, "reader"),
    ]
    for principal_id, configured_key, role in candidates:
        if configured_key and hmac.compare_digest(token.encode("utf-8"), configured_key.encode("utf-8")):
            return SecurityPrincipal(principal_id=principal_id, role=role, token_prefix=prefix)
    return None


def get_active_settings(request: Request) -> Settings:
    """Resolve app-scoped settings override cleanly before falling back to global singleton."""
    state_settings = getattr(request.app.state, "settings", None)
    if isinstance(state_settings, Settings):
        return state_settings
    return get_settings()


def authenticate_principal(
    request: Request,
    settings: Settings = Depends(get_active_settings),
) -> SecurityPrincipal:
    """Require valid non-revoked credential and return the authenticated principal."""
    token = extract_bearer_or_api_key(request)
    if not token:
        audit_store.record(
            event_type="AUTH_FAILED",
            severity="MEDIUM",
            client_ip=_client_ip(request),
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_401_UNAUTHORIZED,
            details={"reason": "missing_credentials"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials required.",
        )

    principal = verify_api_credential(token, settings)
    if principal is None:
        audit_store.record(
            event_type="AUTH_FAILED",
            severity="HIGH",
            client_ip=_client_ip(request),
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_401_UNAUTHORIZED,
            details={"reason": "invalid_or_revoked_token"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked authentication credentials.",
        )
    return principal


def require_role(min_role: str) -> Callable[..., SecurityPrincipal]:
    """Enforce minimum RBAC role hierarchy (`reader` < `operator` < `admin`)."""
    required_weight = ROLE_WEIGHTS[min_role]

    def _dependency(
        request: Request,
        principal: SecurityPrincipal = Depends(authenticate_principal),
    ) -> SecurityPrincipal:
        actual_weight = ROLE_WEIGHTS.get(principal.role, 0)
        if actual_weight < required_weight:
            audit_store.record(
                event_type="AUTHZ_DENIED",
                severity="HIGH",
                client_ip=_client_ip(request),
                path=request.url.path,
                method=request.method,
                status_code=status.HTTP_403_FORBIDDEN,
                principal=principal.principal_id,
                details={"required_role": min_role, "actual_role": principal.role},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions for this operation.",
            )
        return principal

    return _dependency


def enforce_optional_api_auth(min_role: str = "reader") -> Callable[..., SecurityPrincipal | None]:
    """Enforce RBAC when `effective_auth_required` is enabled (staging/production or explicit toggle)."""

    def _dependency(
        request: Request,
        settings: Settings = Depends(get_active_settings),
    ) -> SecurityPrincipal | None:
        if not settings.effective_auth_required:
            return None
        principal = authenticate_principal(request=request, settings=settings)
        required_weight = ROLE_WEIGHTS[min_role]
        if ROLE_WEIGHTS.get(principal.role, 0) < required_weight:
            audit_store.record(
                event_type="AUTHZ_DENIED",
                severity="HIGH",
                client_ip=_client_ip(request),
                path=request.url.path,
                method=request.method,
                status_code=status.HTTP_403_FORBIDDEN,
                principal=principal.principal_id,
                details={"required_role": min_role, "actual_role": principal.role},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions for this operation.",
            )
        return principal

    return _dependency
