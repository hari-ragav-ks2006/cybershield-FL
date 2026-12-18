# CyberShield FL — Incident Response, Backup & Recovery Runbook

## 1. Database Backup & Integrity Verification

Use `database/scripts/backup_restore.py` before schema migrations or maintenance:

```powershell
# Create a SHA-256 checksummed backup (PostgreSQL pg_dump or SQLite)
.\.venv\Scripts\python.exe -m database.scripts.backup_restore backup --out-dir database/backups

# Verify backup integrity before restoring
.\.venv\Scripts\python.exe -m database.scripts.backup_restore verify database/backups/<backup_file>

# Restore from verified backup
.\.venv\Scripts\python.exe -m database.scripts.backup_restore restore database/backups/<backup_file>
```

---

## 2. Compromised Credential & API Key Recovery SOP

1. **Immediate Containment (Zero Downtime):**
   - Revoke the compromised API credential immediately via Admin RBAC endpoint:
     `POST /api/security/revoke` with `X-API-Key: <API_ADMIN_KEY>` and body `{"token": "<compromised_key>"}`.
   - Inspect `/api/security/alerts` and `/api/security/audit` for abnormal `AUTH_FAILED`, `RATE_LIMIT_EXCEEDED`, `CHECKPOINT_PATH_VIOLATION`, or `SUSPICIOUS_PROBE` events.
2. **Credential Rotation:**
   - Generate new 32+ character cryptographic keys (`python -c "import secrets; print(secrets.token_urlsafe(32))"`).
   - Rotate `API_ADMIN_KEY`, `API_OPERATOR_KEY`, `API_READER_KEY`, `SECRET_KEY`, and PostgreSQL password (`ALTER USER cybershield WITH PASSWORD '...';`).
   - Update server `.env` (never committed to Git) and restart Uvicorn cleanly so any in-flight connections re-authenticate.
3. **Post-Incident Verification:**
   - Confirm old keys return `HTTP 401`, confirm `/api/health/database` connects cleanly over TLS (`sslmode=require`), and run `.venv\Scripts\python.exe -m pytest -v backend/tests/`.

---

## 3. Dependency Vulnerability Monitoring SOP

- **Frontend:** Run `cd frontend; npm audit` regularly and patch with targeted semver updates (verified clean at **0 vulnerabilities**).
- **Python Backend/ML:** Audit virtual environment packages with `pip list --outdated` or `pip-audit` in CI before releases.
