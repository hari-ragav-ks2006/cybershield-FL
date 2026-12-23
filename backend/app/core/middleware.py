"""CyberShield FL - Defense-in-Depth HTTP Middleware (Headers, Body Limit, Rate Limit, Probes)."""

from __future__ import annotations

from collections import deque
import re
from threading import Lock
import time
from urllib.parse import unquote_plus

from fastapi import status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from backend.app.core.config import Settings, get_settings
from backend.app.core.security_audit import audit_store

# Detect obvious malicious path traversal, SSRF schemes, or XSS/SQLi probe payloads in URL/query
_TRAVERSAL_RE = re.compile(r"(\.\./|\.\.\\|%2e%2e|%252e)", re.IGNORECASE)
_SSRF_SCHEME_RE = re.compile(r"(file://|gopher://|dict://|169\.254\.169\.254)", re.IGNORECASE)
_PROBE_SIGNATURE_RE = re.compile(
    r"(<script\b|javascript:|union\s+all\s+select|union\s+select|\bwaitfor\s+delay\b|\bdrop\s+table\b)",
    re.IGNORECASE,
)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


class SlidingWindowRateLimiter:
    """Thread-safe 60-second sliding-window API rate limiter."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._buckets: dict[tuple[str, str], deque[float]] = {}

    def allow(self, client_ip: str, bucket: str, limit_per_minute: int) -> bool:
        now = time.monotonic()
        cutoff = now - 60.0
        key = (client_ip, bucket)
        with self._lock:
            if key not in self._buckets and len(self._buckets) >= 8192:
                # Buckets are ordered by most recent accepted request.
                oldest = next(iter(self._buckets))
                if self._buckets[oldest][-1] >= cutoff:
                    return False
                del self._buckets[oldest]
            dq = self._buckets.setdefault(key, deque())
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= limit_per_minute:
                return False
            dq.append(now)
            self._buckets[key] = self._buckets.pop(key)
            return True

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach defensive HTTP security headers & Content-Security-Policy on every response."""

    def __init__(self, app, settings_provider=get_settings) -> None:
        super().__init__(app)
        self._settings_provider = settings_provider

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        settings: Settings = self._settings_provider()
        response = await call_next(request)

        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), interest-cohort=()",
        )
        response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        response.headers.setdefault("Cross-Origin-Resource-Policy", "same-origin")
        response.headers.setdefault("X-XSS-Protection", "0")

        is_docs_route = request.url.path in {"/docs", "/redoc", "/openapi.json"}
        if is_docs_route and settings.effective_docs_enabled:
            csp = (
                "default-src 'self'; img-src 'self' data: https://fastapi.tiangolo.com; "
                "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
                "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; frame-ancestors 'none'"
            )
        else:
            csp = (
                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
            )
        response.headers.setdefault("Content-Security-Policy", csp)

        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store, max-age=0"
            response.headers["Pragma"] = "no-cache"

        if settings.is_production_like:
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=63072000; includeSubDomains",
            )

        return response


class BoundedBodyMiddleware:
    """Buffer at most the configured byte limit, including chunked JSON requests."""

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > self.max_bytes:
                audit_store.record(
                    event_type="PAYLOAD_TOO_LARGE", severity="MEDIUM",
                    client_ip=_client_ip(Request(scope)), path=scope["path"],
                    method=scope["method"], status_code=413,
                    details={"limit_bytes": self.max_bytes},
                )
                response = JSONResponse({"detail": "Request body too large."}, status_code=413)
                await response(scope, receive, send)
                return
            body.extend(chunk)
            if not message.get("more_body", False):
                break

        delivered = False

        async def replay() -> Message:
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)


class RequestGuardMiddleware(BaseHTTPMiddleware):
    """Enforce body-size limits, suspicious probe detection, and sliding-window rate limits."""

    def __init__(self, app, settings_provider=get_settings) -> None:
        super().__init__(app)
        self._settings_provider = settings_provider

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        settings: Settings = self._settings_provider()
        ip = _client_ip(request)
        path = request.url.path
        raw_target = f"{path}?{request.url.query}" if request.url.query else path
        decoded_target = unquote_plus(unquote_plus(raw_target))

        # 1. Path traversal / SSRF probe inspection in URL & query parameters
        if (
            _TRAVERSAL_RE.search(raw_target)
            or _TRAVERSAL_RE.search(decoded_target)
            or _SSRF_SCHEME_RE.search(decoded_target)
        ):
            audit_store.record(
                event_type="SUSPICIOUS_PROBE",
                severity="HIGH",
                client_ip=ip,
                path=path,
                method=request.method,
                status_code=status.HTTP_400_BAD_REQUEST,
                details={"probe_class": "path_traversal_or_ssrf"},
            )
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={"error": "bad_request", "detail": "Malicious path or scheme disallowed."},
            )

        if _PROBE_SIGNATURE_RE.search(decoded_target):
            audit_store.record(
                event_type="SUSPICIOUS_PROBE",
                severity="MEDIUM",
                client_ip=ip,
                path=path,
                method=request.method,
                status_code=status.HTTP_400_BAD_REQUEST,
                details={"probe_class": "sqli_or_xss_query"},
            )
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={"error": "bad_request", "detail": "Disallowed query syntax detected."},
            )

        # 2. Request body size cap (Content-Length check + streamed byte verification)
        max_bytes = settings.MAX_REQUEST_BODY_BYTES
        content_length = request.headers.get("content-length")
        if content_length is not None:
            if not content_length.isascii() or not content_length.isdecimal():
                return JSONResponse({"detail": "Invalid Content-Length."}, status_code=400)
            try:
                declared = int(content_length)
            except ValueError:
                return JSONResponse(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    content={"error": "bad_request", "detail": "Invalid Content-Length header."},
                )
            if declared > max_bytes:
                audit_store.record(
                    event_type="PAYLOAD_TOO_LARGE",
                    severity="MEDIUM",
                    client_ip=ip,
                    path=path,
                    method=request.method,
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    details={"declared_bytes": declared, "limit_bytes": max_bytes},
                )
                return JSONResponse(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    content={
                        "error": "payload_too_large",
                        "detail": f"Request body exceeds maximum allowed size of {max_bytes} bytes.",
                    },
                )

        if settings.ENVIRONMENT == "production" and request.url.scheme != "https":
            return JSONResponse({"detail": "HTTPS required."}, status_code=400)

        # Reject ambiguous or unsupported request bodies before parsing.
        if request.method in {"POST", "PUT", "PATCH"}:
            media = request.headers.get("content-type", "").partition(";")[0].strip().lower()
            encoding = request.headers.get("content-encoding", "identity").strip().lower()
            if media != "application/json" or encoding != "identity":
                return JSONResponse({"detail": "Send uncompressed application/json."}, status_code=415)

        # 3. Sliding-window rate limiting
        if settings.RATE_LIMIT_ENABLED and request.method != "OPTIONS":
            is_predict = path.startswith("/api/predict")
            bucket = "predict" if is_predict else "general"
            limit = (
                settings.RATE_LIMIT_PREDICT_PER_MINUTE
                if is_predict
                else settings.RATE_LIMIT_REQUESTS_PER_MINUTE
            )
            if not rate_limiter.allow(ip, bucket, limit):
                audit_store.record(
                    event_type="RATE_LIMIT_EXCEEDED",
                    severity="HIGH",
                    client_ip=ip,
                    path=path,
                    method=request.method,
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    details={"bucket": bucket, "limit_per_minute": limit},
                )
                return JSONResponse(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers={"Retry-After": "60"},
                    content={
                        "error": "rate_limit_exceeded",
                        "detail": "Too many requests; please retry after 60 seconds.",
                    },
                )

        return await call_next(request)
