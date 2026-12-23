# CyberShield FL — Security Architecture, Threat Model & Remediation Report

## Release safeguards

The API verifies a bounded snapshot of each checkpoint against a separate SHA-256 manifest. It loads the same bytes with PyTorch's restricted weights loader. Every prediction verifies the file even when the model is cached. The registry exposes the result as `integrity_verified`. The dashboard omits unverified files from the prediction selector. The hashes describe the original local files and require independent review when weights change.

In production the service requires authentication, distinct role credentials, rate limiting, HTTPS requests and exact HTTPS browser origins. It disables interactive docs and rejects database settings that allow plaintext PostgreSQL. Set `POSTGRES_SSLMODE=verify-full` and provision trusted certificates for hosted deployments. Only trust proxy headers from your gateway. The browser has no embedded service credentials.

JSON requests have both a declared length check and a bounded stream reader. Prediction fields must match the request schema. Responses under `/api/` use no-store caching. The audit collector bounds address history and retains limited in-process event history.

The local demonstration runs on loopback with a read-only database account. No public deployment or independent penetration test was performed. PostgreSQL backup recovery and production TLS still require separate validation.

Reference guidance includes [OWASP REST Security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [OWASP HTTP Headers](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html).

---

## 1. System Threat Model (OWASP Top 10 & API Security Top 10)

```text
  [Untrusted Browser / API Client]
         │  HTTPS (CSP / Security Headers / Restricted CORS)
         ▼
  [FastAPI Edge Guard Middleware] ──► Request Size Cap (64 KB / HTTP 413)
         │                        ──► Path Traversal & SSRF/SQLi Probe Filter (HTTP 400)
         │                        ──► Sliding-Window Rate Limiter (120/m & 30/m Predict -> HTTP 429)
         ▼
  [Auth & RBAC Layer (security.py)] ─► Constant-time HMAC key verify (X-API-Key / Bearer)
         │                         ─► Token SHA-256 Revocation Registry & Role Gate
         ▼
  [Service & ML Core]               ─► InferenceService: canonical Path.is_relative_to() check
         │                             + torch.load(..., weights_only=True) (zero pickle RCE)
         ▼
  [Database Layer (database.py)]    ─► Parameterized SQLAlchemy ORM + PostgreSQL TLS sslmode
         │
         ▼
  [Security Audit Store]            ─► JSON Logs (scrubbed tokens/passwords/raw features)
                                       + Burst Alerts -> Admin RBAC (/api/security/audit|alerts)
```

### Trust Boundaries
1. **Browser ↔ FastAPI Boundary:** All client inputs (URL path IDs, query filters, 48-element JSON vectors, headers) are untrusted. Protected via Pydantic schema bounds, middleware size/rate/probe guards, and stateless non-credentialed CORS (`allow_credentials=False`).
2. **FastAPI ↔ Disk Checkpoint Store:** Database `ModelRegistry.checkpoint_path` values are verified at load time via canonical `Path.resolve().is_relative_to(...)` against `ML_CHECKPOINTS_DIR` and `ML_EXPERIMENTS_DIR`, loaded exclusively with `torch.load(..., weights_only=True)`.
3. **Application ↔ Database:** SQLAlchemy ORM queries bind all parameters safely. Database credentials live strictly in environment variables (`.env`, excluded via `.gitignore`) and TLS `sslmode` is configurable (`require` in `production`).

---

## 2. Prioritized Vulnerability Assessment & Remediations

| Severity | Finding & OWASP Category | Exploitation Impact | Implemented Control & Code Reference |
|---|---|---|---|
| **HIGH** | Unsafe `torch.load` without `weights_only=True` & unvalidated checkpoint path traversal (`A08: Software & Data Integrity Failures`, `A01: Path Traversal`) | Arbitrary code execution if a compromised `.pt` pickle file or tampered registry path outside `ML_CHECKPOINTS_DIR` is loaded | Enforced `weights_only=True` in `MLPClassifier.load_checkpoint` (`ml/models/architectures/mlp.py`) and strict canonical directory containment (`Path.is_relative_to`) + `.pt/.pth` check in `InferenceService.resolve_checkpoint_path` (`backend/app/services/inference.py`) |
| **HIGH** | Vulnerable `react-router` / `react-router-dom` dependencies (`A06: Vulnerable Components`, `GHSA-wrjc-x8rr-h8h6`, `GHSA-7m2v-44vx-v55w`, `GHSA-337j-9hxr-rhxg`, `GHSA-x8j4-g9rr-8j87`) | Open redirect via backslash/tab paths, ReDoS on route matching, or SSR hydration constructor injection | Upgraded `react-router-dom` cleanly in `frontend/package.json` (`npm audit` now reports **0 vulnerabilities**) |
| **HIGH** | Unbounded request body size, missing rate limiting & lack of production RBAC / token revocation (`API2: Broken Authentication`, `API4: Unrestricted Resource Consumption`, `API5: Broken Function Level Authorization`) | DoS via multi-megabyte JSON payloads or GPU/CPU inference floods; unauthorized access to admin telemetry | Implemented `RequestGuardMiddleware` (64 KB cap -> HTTP `413`; 120/min & 30/min predict sliding window -> HTTP `429`), constant-time `hmac.compare_digest` RBAC (`reader < operator < admin`), token SHA-256 revocation (`POST /api/security/revoke`), and fail-closed production startup gate (`validate_production_readiness()`) |
| **MEDIUM** | Permissive CORS (`allow_credentials=True`, wildcard methods/headers) & missing Security Headers / CSP / Swagger production toggle (`A05: Security Misconfiguration`, `API8`) | Cross-origin abuse, MIME sniffing, clickjacking, cached prediction leaks, exposed schema docs in prod | Restricted CORS (`allow_credentials=False`, `GET/POST/OPTIONS`, explicit headers), added `SecurityHeadersMiddleware` (`nosniff`, `DENY`, `CSP`, `Permissions-Policy`, `no-store` on `/api/predict`, HSTS in prod), disabled `/docs`/`/redoc` in `production`, and hardened `frontend/vercel.json` headers |
| **MEDIUM** | Pydantic validation errors echoed raw `input` objects (`A03: Injection / Reflection`) | Reflected malformed input or oversized vectors returned inside `422` bodies | Sanitized `validation_exception_handler` in `backend/app/main.py` to strip `input` and raw `ctx` objects |
| **MEDIUM** | Missing security audit trail, secret redaction & anomaly alerting (`A09: Security Logging & Monitoring Failures`) | Brute-force auth failures, rate abuse, and traversal probes go undetected; stack traces risk leaking secrets | Created `SecurityAuditStore` (`backend/app/core/security_audit.py`), regex secret scrubber (`redact_sensitive`), burst critical alert rules (5 auth failures or 10 rate rejections / 60s), and Admin-only telemetry routes (`/api/security/audit`, `/api/security/alerts`) |
| **MEDIUM** | Historical placeholder string `cybershield_secret` in early `.env.example` commits & missing DB backup checksums (`A02: Cryptographic Failures`) | Potential weak dev passwords if reused; unverified DB restore artifacts | Hardened `.env.example` placeholders, added production secret rejection in `config.py`, enabled PostgreSQL `sslmode`, and built SHA-256 verified backup/restore CLI (`database/scripts/backup_restore.py`) |
| **LOW** | Broad query/path typing on `/api/experiments` and unbounded `model_name` string length | Arbitrary strings sent cleanly into ORM filters or UI routes | Enforced `experiment_type` regex (`centralized\|iid\|non_iid`), positive `ApiPath(ge=1)` IDs, `PredictRequest.model_name` length/regex + `1e6` feature magnitude bound, and frontend numeric route guard (`ExperimentDetailPage.tsx`) |

---

## 3. Security Testing Matrix (`backend/tests/test_security.py`)

Verified automated test coverage in `backend/tests/test_security.py`:
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`, `Cache-Control: no-store` on `/api/predict`)
- Restrictive CORS preflight allowlist + rejection of untrusted origins + `Access-Control-Allow-Credentials` disabled
- Broken authentication (`401`), privilege escalation / BFLA (`403` when `operator` or `reader` accesses `/api/security/audit`, `/api/security/alerts`, `/api/security/revoke`), and token revocation (`POST /api/security/revoke` immediately invalidating subsequent use with `401`)
- Production fail-closed startup enforcement rejecting weak `SECRET_KEY` / missing `API_ADMIN_KEY`
- Brute-force auth burst alert generation (`BRUTE_FORCE_AUTH_BURST`) and secret redaction guarantee (zero plaintext API keys, `DATABASE_URL` passwords, or raw 48-dim vectors in audit logs)
- Path traversal (`../`, `%2e%2e`), SSRF scheme (`file://`, `169.254.169.254`), and SQLi/XSS query blocking (`HTTP 400` + `SUSPICIOUS_PROBE` audit event)
- Oversized request body rejection (`HTTP 413`) and prediction burst rate limiting (`HTTP 429` + `Retry-After`)
- Checkpoint containment defense (`../outside.pt` blocked with `503` + `CHECKPOINT_PATH_VIOLATION`) and verified `weights_only=True` deserialization
- Database SHA-256 backup creation, tamper detection, and verified restoration round-trip (`database/scripts/backup_restore.py`)

---

## 4. Residual Risks & Future Hardening Roadmap
1. **In-Memory Rate Limit & Token Revocation:** Current stores (`SlidingWindowRateLimiter`, `TokenRevocationStore`, `SecurityAuditStore`) live per process. Multi-worker / multi-container production scaling should back these with Redis and centralized SIEM shipping.
2. **Dev Auth Default (`development` mode):** To preserve frictionless local academic workflow (`http://localhost:5173`), `API_AUTH_REQUIRED` defaults to `false` only in `development`/`test` while forcing auth (`true`) in `staging`/`production`. Deployers may enable `API_AUTH_REQUIRED=true` in `.env` at any time.
3. **Federated Learning Cryptographic Privacy:** Standard FedAvg communicates unmasked neural updates across simulated clients. Differential Privacy (DP-SGD) and Secure Aggregation remain deferred to a dedicated ML security phase.
4. **Local PostgreSQL Service:** Database backup/restore tests exercised SQLite (`sqlite3.Connection.backup`); PostgreSQL `pg_dump` / `sslmode=require` paths are implemented in code and documented, pending live PostgreSQL verification.
