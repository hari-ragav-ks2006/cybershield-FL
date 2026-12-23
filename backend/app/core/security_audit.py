"""CyberShield FL - Structured Security Audit Logging, Secret Redaction & Alerting."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
import json
import logging
import re
from threading import Lock
import time
from typing import Any

security_logger = logging.getLogger("cybershield.security")

_URL_CREDS_RE = re.compile(r"([a-zA-Z0-9_+.-]+://[^:/\s]+:)([^@/\s]+)(@)")
_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)
_KV_SECRET_RE = re.compile(
    r"((?:password|secret|api[_-]?key|token)\s*[=:]\s*)([^\s,;'\"]+)",
    re.IGNORECASE,
)


def redact_sensitive(text: str) -> str:
    """Mask embedded database credentials, bearer tokens, and secret key/value pairs."""
    if not text:
        return text
    masked = _URL_CREDS_RE.sub(r"\1[REDACTED]\3", text)
    masked = _BEARER_RE.sub(r"\1[REDACTED]", masked)
    masked = _KV_SECRET_RE.sub(r"\1[REDACTED]", masked)
    return masked


def sanitize_details(details: dict[str, Any] | None) -> dict[str, Any]:
    """Strip disallowed secret keys and redact values before audit emission."""
    if not details:
        return {}
    forbidden = {"password", "secret", "token", "api_key", "authorization", "features", "raw_payload"}
    cleaned: dict[str, Any] = {}
    for key, val in details.items():
        if key.lower() in forbidden:
            cleaned[key] = "[REDACTED]"
        elif isinstance(val, str):
            cleaned[key] = redact_sensitive(val)[:256]
        else:
            cleaned[key] = val
    return cleaned


@dataclass(frozen=True)
class SecurityEvent:
    timestamp: str
    event_type: str
    severity: str
    client_ip: str
    path: str
    method: str
    status_code: int
    principal: str
    details: dict[str, Any]


@dataclass(frozen=True)
class SecurityAlert:
    timestamp: str
    alert_type: str
    severity: str
    client_ip: str
    count_in_window: int
    message: str


def _recent_window(windows: dict[str, deque[float]], client_ip: str) -> deque[float]:
    # Bound both the number of tracked addresses and the events per address.
    window = windows.pop(client_ip, None)
    if window is None:
        if len(windows) >= 4096:
            del windows[next(iter(windows))]
        window = deque(maxlen=101)
    windows[client_ip] = window
    return window


class SecurityAuditStore:
    """Thread-safe bounded ring buffer for security telemetry and anomaly alerts."""

    def __init__(self, max_events: int = 500, max_alerts: int = 100) -> None:
        self._lock = Lock()
        self._events: deque[SecurityEvent] = deque(maxlen=max_events)
        self._alerts: deque[SecurityAlert] = deque(maxlen=max_alerts)
        self._auth_failures_by_ip: dict[str, deque[float]] = {}
        self._rate_hits_by_ip: dict[str, deque[float]] = {}

    def record(
        self,
        *,
        event_type: str,
        severity: str,
        client_ip: str,
        path: str,
        method: str,
        status_code: int,
        principal: str = "anonymous",
        details: dict[str, Any] | None = None,
    ) -> SecurityEvent:
        now_iso = datetime.now(timezone.utc).isoformat()
        safe_details = sanitize_details(details)
        event = SecurityEvent(
            timestamp=now_iso,
            event_type=event_type,
            severity=severity,
            client_ip=client_ip,
            path=path[:128],
            method=method[:16],
            status_code=status_code,
            principal=principal[:64],
            details=safe_details,
        )

        now_ts = time.monotonic()
        with self._lock:
            self._events.append(event)
            self._evaluate_alerts_locked(event_type, client_ip, now_ts, now_iso)

        log_payload = json.dumps(asdict(event), ensure_ascii=True)
        if severity in {"HIGH", "CRITICAL"}:
            security_logger.warning("SECURITY_EVENT %s", log_payload)
        else:
            security_logger.info("SECURITY_EVENT %s", log_payload)

        return event

    def _evaluate_alerts_locked(
        self,
        event_type: str,
        client_ip: str,
        now_ts: float,
        now_iso: str,
    ) -> None:
        cutoff = now_ts - 60.0
        if event_type == "AUTH_FAILED":
            dq = _recent_window(self._auth_failures_by_ip, client_ip)
            dq.append(now_ts)
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) == 5 or (len(dq) > 5 and len(dq) % 5 == 0):
                alert = SecurityAlert(
                    timestamp=now_iso,
                    alert_type="BRUTE_FORCE_AUTH_BURST",
                    severity="CRITICAL",
                    client_ip=client_ip,
                    count_in_window=len(dq),
                    message=f"Detected {len(dq)} failed authentication attempts within 60s.",
                )
                self._alerts.append(alert)
                security_logger.error("CRITICAL_ALERT %s", json.dumps(asdict(alert)))

        elif event_type == "RATE_LIMIT_EXCEEDED":
            dq = _recent_window(self._rate_hits_by_ip, client_ip)
            dq.append(now_ts)
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) == 10 or (len(dq) > 10 and len(dq) % 10 == 0):
                alert = SecurityAlert(
                    timestamp=now_iso,
                    alert_type="API_ABUSE_RATE_BURST",
                    severity="HIGH",
                    client_ip=client_ip,
                    count_in_window=len(dq),
                    message=f"Detected {len(dq)} rate-limit rejections within 60s.",
                )
                self._alerts.append(alert)
                security_logger.error("CRITICAL_ALERT %s", json.dumps(asdict(alert)))

    def list_events(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._events)[-limit:]
        return [asdict(e) for e in reversed(items)]

    def list_alerts(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._alerts)[-limit:]
        return [asdict(a) for a in reversed(items)]

    def clear(self) -> None:
        with self._lock:
            self._events.clear()
            self._alerts.clear()
            self._auth_failures_by_ip.clear()
            self._rate_hits_by_ip.clear()


audit_store = SecurityAuditStore()
