"""CyberShield FL - Automated Phase 5 Security & Defense-in-Depth Test Suite.

Verifies security headers, restrictive CORS, RBAC & token revocation, fail-closed
production guardrails, path-traversal/SSRF/SQLi probe blocking, body size &
rate-limit controls, safe weights_only=True checkpoint containment, secret redaction,
and verified SHA-256 database backup/restore.
"""

from __future__ import annotations

import json
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from backend.app.core.config import PROJECT_ROOT, Settings
from backend.app.core.database import create_db_engine, get_db
from backend.app.core.middleware import rate_limiter
from backend.app.core.security import revocation_store
from backend.app.core.security_audit import audit_store, redact_sensitive
from backend.app.main import create_app
from backend.app.models.experiment import ModelRegistry
from backend.app.services.importer import import_all_experiments
from backend.app.services.inference import inference_service
from database.scripts.backup_restore import create_backup, restore_backup, verify_backup


@pytest.fixture()
def sec_client(tmp_path: Path):
    """Build an isolated hardened FastAPI TestClient with predictable dev/test limits."""
    db_file = tmp_path / "sec_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    engine = create_db_engine(db_url)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)
    db = TestingSession()
    import_all_experiments(db)

    custom_settings = Settings(
        ENVIRONMENT="test",
        DATABASE_URL=db_url,
        API_AUTH_REQUIRED=False,
        API_ADMIN_KEY="admin-super-secure-test-key-24plus",
        API_OPERATOR_KEY="operator-super-secure-test-key-24",
        API_READER_KEY="reader-super-secure-test-key-24plus",
        SECRET_KEY="9f8e7d6c5b4a32109f8e7d6c5b4a32109f8e7d6c5b4a3210",
        MAX_REQUEST_BODY_BYTES=8192,
        RATE_LIMIT_ENABLED=True,
        RATE_LIMIT_REQUESTS_PER_MINUTE=60,
        RATE_LIMIT_PREDICT_PER_MINUTE=5,
    )

    audit_store.clear()
    revocation_store.clear()
    rate_limiter.clear()
    inference_service.clear_cache()

    app = create_app(custom_settings=custom_settings)

    def _override_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = _override_db

    with TestClient(app) as client:
        yield client, db, custom_settings, tmp_path

    app.dependency_overrides.clear()
    db.close()
    engine.dispose()


def test_security_headers_and_strict_cors(sec_client) -> None:
    """Verify CSP, anti-clickjacking, nosniff, no-store on inference, and strict CORS."""
    client, _db, _cfg, _tmp = sec_client

    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert r.headers.get("x-frame-options") == "DENY"
    assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert r.headers.get("cross-origin-opener-policy") == "same-origin"
    assert "frame-ancestors 'none'" in (r.headers.get("content-security-policy") or "")

    pred = client.post("/api/predict", json={"features": [0.0] * 48})
    assert pred.status_code == 200
    assert "no-store" in (pred.headers.get("cache-control") or "")

    # Disallowed origin must never receive CORS allow-origin or allow-credentials=true
    cors_bad = client.options(
        "/api/health",
        headers={"Origin": "https://attacker.example", "Access-Control-Request-Method": "POST"},
    )
    assert cors_bad.headers.get("access-control-allow-origin") is None
    assert cors_bad.headers.get("access-control-allow-credentials") != "true"


def test_rbac_privilege_escalation_and_token_revocation(sec_client) -> None:
    """Verify unauthenticated 401, non-admin 403 BFLA/IDOR, and live credential revocation."""
    client, _db, cfg, _tmp = sec_client

    # Missing auth on admin audit endpoints -> 401
    assert client.get("/api/security/audit").status_code == 401
    assert client.get("/api/security/alerts").status_code == 401
    assert client.post("/api/security/revoke", json={"token": "some-dummy-token-value"}).status_code == 401

    # Privilege escalation attempt by reader & operator -> 403
    assert (
        client.get("/api/security/audit", headers={"X-API-Key": cfg.API_READER_KEY}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/security/revoke",
            headers={"Authorization": f"Bearer {cfg.API_OPERATOR_KEY}"},
            json={"token": cfg.API_READER_KEY},
        ).status_code
        == 403
    )

    # Admin key succeeds
    r_audit = client.get("/api/security/audit", headers={"X-API-Key": cfg.API_ADMIN_KEY})
    assert r_audit.status_code == 200
    events_text = json.dumps(r_audit.json())
    assert cfg.API_ADMIN_KEY not in events_text
    assert cfg.API_OPERATOR_KEY not in events_text

    # Revoke operator key and verify subsequent usage is blocked
    r_rev = client.post(
        "/api/security/revoke",
        headers={"X-API-Key": cfg.API_ADMIN_KEY},
        json={"token": cfg.API_OPERATOR_KEY},
    )
    assert r_rev.status_code == 200
    assert r_rev.json()["status"] == "revoked"

    # With auth enforcement turned on in a dedicated protected app, revoked token fails with 401
    protected_cfg = Settings(
        ENVIRONMENT="staging",
        DATABASE_URL=cfg.DATABASE_URL,
        API_ADMIN_KEY=cfg.API_ADMIN_KEY,
        API_OPERATOR_KEY=cfg.API_OPERATOR_KEY,
        SECRET_KEY=cfg.SECRET_KEY,
        RATE_LIMIT_ENABLED=False,
    )
    protected_app = create_app(custom_settings=protected_cfg)
    with TestClient(protected_app) as p_client:
        assert (
            p_client.post(
                "/api/predict",
                headers={"X-API-Key": cfg.API_OPERATOR_KEY},
                json={"features": [0.0] * 48},
            ).status_code
            == 401
        )
        assert p_client.get("/api/experiments").status_code == 401


def test_fail_closed_production_config() -> None:
    """Verify staging/production refuses startup with placeholder secrets or missing admin key."""
    with pytest.raises(ValueError, match="API_ADMIN_KEY"):
        create_app(
            Settings(
                ENVIRONMENT="production",
                SECRET_KEY="a_very_strong_random_key_at_least_32_characters_long",
                POSTGRES_PASSWORD="StrongUniqueDbPassword!99",
            )
        )

    with pytest.raises(ValueError, match="SECRET_KEY"):
        create_app(
            Settings(
                ENVIRONMENT="production",
                API_ADMIN_KEY="admin-key-longer-than-twenty-four-chars",
                SECRET_KEY="change_this_placeholder",
                POSTGRES_PASSWORD="StrongUniqueDbPassword!99",
            )
        )

    with pytest.raises(ValueError, match="Wildcard"):
        create_app(
            Settings(
                ENVIRONMENT="development",
                CORS_ORIGINS=["*"],
            )
        )


def test_probe_detection_sqli_xss_ssrf_and_path_traversal(sec_client) -> None:
    """Verify URL/query SQLi, XSS, SSRF, and path traversal probes are blocked & logged."""
    client, _db, cfg, _tmp = sec_client

    for probe_url in (
        "/api/experiments?experiment_type=../../etc/passwd",
        "/api/experiments?next=http://169.254.169.254/latest/meta-data",
        "/api/experiments?q=%3Cscript%3Ealert(1)%3C/script%3E",
        "/api/experiments?q=1%20UNION%20SELECT%20password%20FROM%20users",
        "/api/experiments/1/rounds?filter=file:///etc/shadow",
    ):
        resp = client.get(probe_url)
        assert resp.status_code == 400

    # Strict validation on experiment_type & PredictRequest model_name blocks SQL/path noise cleanly
    assert client.get("/api/experiments?experiment_type=invalid_regime").status_code == 422
    assert (
        client.post(
            "/api/predict",
            json={"features": [0.0] * 48, "model_name": "bad/model;drop"},
        ).status_code
        == 422
    )

    audit = client.get("/api/security/audit", headers={"X-API-Key": cfg.API_ADMIN_KEY}).json()
    assert any(ev["event_type"] == "SUSPICIOUS_PROBE" for ev in audit["events"])


def test_oversized_payload_and_rate_limiting_and_alerts(sec_client) -> None:
    """Verify HTTP 413 body limit, HTTP 429 burst throttling, and critical brute-force alerting."""
    client, _db, cfg, _tmp = sec_client

    # Exceed MAX_REQUEST_BODY_BYTES (8192) -> 413
    giant_payload = {"features": [0.0] * 48, "extra_padding": "A" * 12000}
    r_big = client.post("/api/predict", json=giant_payload)
    assert r_big.status_code == 413

    # Burst /api/predict past RATE_LIMIT_PREDICT_PER_MINUTE=5 -> 429
    for _ in range(5):
        ok_resp = client.post("/api/predict", json={"features": [0.0] * 48})
        assert ok_resp.status_code == 200
    r_limited = client.post("/api/predict", json={"features": [0.0] * 48})
    assert r_limited.status_code == 429
    assert r_limited.headers.get("retry-after") == "60"

    # Trigger 5 failed admin auth attempts -> BRUTE_FORCE_AUTH_BURST alert
    for _ in range(5):
        assert client.get("/api/security/audit", headers={"X-API-Key": "wrong-key-attempt"}).status_code == 401

    r_alerts = client.get("/api/security/alerts", headers={"X-API-Key": cfg.API_ADMIN_KEY})
    assert r_alerts.status_code == 200
    assert any(a["alert_type"] == "BRUTE_FORCE_AUTH_BURST" for a in r_alerts.json()["alerts"])


def test_checkpoint_path_traversal_containment_and_redaction(sec_client) -> None:
    """Verify out-of-bounds checkpoint paths are blocked and sensitive data never leaks."""
    client, db, cfg, _tmp = sec_client

    #Tamper a registry record to attempt path traversal outside ML_CHECKPOINTS_DIR
    evil_rec = ModelRegistry(
        experiment_id=1,
        model_name="traversal_model",
        model_type="centralized",
        checkpoint_path="../../Windows/System32/drivers/etc/hosts.pt",
        feature_count=48,
        architecture="MLPClassifier(48->256->128->64->1)",
        is_best=False,
    )
    db.add(evil_rec)
    db.commit()

    r_pred = client.post(
        "/api/predict",
        json={"features": [1.2345] + [0.0] * 47, "model_name": "traversal_model"},
    )
    assert r_pred.status_code == 503
    assert "System32" not in r_pred.text

    # Audit log must never expose secret keys or raw 48-feature vectors
    audit_json = json.dumps(
        client.get("/api/security/audit", headers={"X-API-Key": cfg.API_ADMIN_KEY}).json()
    )
    assert "1.2345" not in audit_json
    assert cfg.SECRET_KEY not in audit_json

    masked = redact_sensitive("postgresql+psycopg://cybershield:MyRealPass99@db.host:5432/prod Bearer tok123")
    assert "MyRealPass99" not in masked
    assert "tok123" not in masked
    assert "[REDACTED]" in masked


def test_database_backup_sha256_verification_and_restore(sec_client) -> None:
    """Verify database backup creation, tamper detection, and verified restore round-trip."""
    _client, _db, cfg, tmp_path = sec_client

    backup_dir = tmp_path / "backups"
    info = create_backup(backup_dir, database_url=cfg.DATABASE_URL)
    bkp_path = Path(info["backup_file"])
    assert bkp_path.is_file()
    assert verify_backup(bkp_path) is True

    # Verify restored database works cleanly
    target_url = f"sqlite:///{(tmp_path / 'restored.db').as_posix()}"
    res = restore_backup(bkp_path, database_url=target_url)
    assert res["status"] == "restored"
    assert (tmp_path / "restored.db").is_file()

    # Corrupt 1 byte -> verification and restore must reject cleanly
    data = bytearray(bkp_path.read_bytes())
    data[0] ^= 0xFF
    bkp_path.write_bytes(bytes(data))
    assert verify_backup(bkp_path) is False
    with pytest.raises(ValueError, match="integrity verification failed"):
        restore_backup(bkp_path, database_url=target_url)

def test_release_integrity_and_cached_prediction(sec_client, monkeypatch) -> None:
    """Verify a temporary copy, then ensure a changed copy cannot use the warm cache."""
    client, _, _, tmp_path = sec_client
    rows = client.get("/api/models").json()["items"]
    assert len(rows) == 5 and all(row["integrity_verified"] for row in rows)
    original = PROJECT_ROOT / "ml" / "models" / "checkpoints" / "baseline_best.pt"
    isolated = tmp_path / "baseline_best.pt"
    isolated.write_bytes(original.read_bytes())
    monkeypatch.setattr(inference_service, "resolve_checkpoint_path", lambda _: isolated)
    payload = {"model_name": "baseline_best", "features": [0.0] * 48}
    assert client.post("/api/predict", json=payload).status_code == 200
    isolated.write_bytes(b"test-only replacement")
    response = client.post("/api/predict", json=payload)
    assert response.status_code == 503
    assert str(tmp_path) not in response.text
    assert all(not row["is_available"] and not row["integrity_verified"]
               for row in client.get("/api/models").json()["items"])


def test_body_limits_and_content_type(sec_client) -> None:
    client, _, _, _ = sec_client
    assert client.post("/api/predict", content=b"{}",
                       headers={"content-type": "text/plain"}).status_code == 415
    oversized = iter([b" " * 4096, b" " * 4096, b" "])
    response = client.post("/api/predict", content=oversized,
                           headers={"content-type": "application/json"})
    assert response.status_code == 413
    assert "no-store" in response.headers["cache-control"]
    assert "no-store" in client.get("/api/models").headers["cache-control"]


def test_strict_prediction_contract(sec_client) -> None:
    client, _, _, _ = sec_client
    valid = {"features": [0] * 48}
    for payload in (
        {**valid, "threshold": True},
        {**valid, "threshold": "0.2"},
        {**valid, "unexpected_field": 123},
        {"features": [10**400] + [0] * 47},
    ):
        response = client.post("/api/predict", json=payload)
        assert response.status_code == 422
        assert "unexpected_field" not in response.text


def test_ambiguous_authentication_headers_are_rejected(sec_client) -> None:
    client, _, cfg, _ = sec_client
    response = client.get("/api/security/audit", headers={
        "X-API-Key": cfg.API_ADMIN_KEY, "Authorization": "Bearer " + cfg.API_READER_KEY,
    })
    assert response.status_code == 401


def test_production_policy() -> None:
    import secrets

    config = dict(
        ENVIRONMENT="production", CORS_ORIGINS=["https://demo.example.org"],
        SECRET_KEY=secrets.token_hex(32), API_ADMIN_KEY=secrets.token_hex(32),
        API_OPERATOR_KEY=secrets.token_hex(32), API_READER_KEY=secrets.token_hex(32),
        POSTGRES_PASSWORD=secrets.token_hex(32), DATABASE_URL=None,
        ENABLE_DOCS=False, RATE_LIMIT_ENABLED=True, API_AUTH_REQUIRED=True,
        POSTGRES_SSLMODE="verify-full",
    )
    for change in (
        {"API_AUTH_REQUIRED": False}, {"RATE_LIMIT_ENABLED": False},
        {"API_READER_KEY": config["API_ADMIN_KEY"]}, {"API_OPERATOR_KEY": "short"},
        {"CORS_ORIGINS": ["http://demo.example.org"]}, {"ENABLE_DOCS": True},
        {"POSTGRES_SSLMODE": "disable"}, {"MAX_REQUEST_BODY_BYTES": 0},
    ):
        with pytest.raises(ValueError):
            create_app(Settings(_env_file=None, **{**config, **change}))

    app = create_app(Settings(_env_file=None, **config))
    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 400
        assert client.get("https://testserver/api/health").status_code == 200
        assert client.get("https://testserver/docs").status_code == 404
        assert client.get("https://testserver/api/models").status_code == 401
