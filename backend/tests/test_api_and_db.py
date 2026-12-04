"""CyberShield FL - Phase 4 FastAPI, SQLAlchemy, Alembic & Inference Tests.

Uses an isolated temporary SQLite database for automated testing while keeping
PostgreSQL configured as the production database in Settings and Alembic.
"""

from __future__ import annotations

from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from backend.app.core.config import PROJECT_ROOT
from backend.app.core.database import Base, create_db_engine, get_db
from backend.app.main import create_app
from backend.app.models.experiment import (
    ClientMetric,
    Experiment,
    ModelRegistry,
    RoundMetric,
)
from backend.app.services.importer import import_all_experiments
from backend.app.services.inference import inference_service


@pytest.fixture()
def isolated_db_session(tmp_path: Path):
    """Create an isolated SQLite database via Alembic migrations for each test."""
    db_file = tmp_path / "test_cybershield.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    engine = create_db_engine(db_url)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)
    db = TestingSessionLocal()
    try:
        yield db, alembic_cfg, engine
    finally:
        db.close()
        engine.dispose()


@pytest.fixture()
def api_client(isolated_db_session):
    """Return FastAPI TestClient wired to the isolated SQLite DB with imported experiments."""
    db, _alembic_cfg, _engine = isolated_db_session
    import_all_experiments(db)

    app = create_app()

    def _override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    inference_service.clear_cache()
    with TestClient(app) as client:
        yield client, db
    app.dependency_overrides.clear()


def test_alembic_upgrade_and_downgrade_roundtrip(isolated_db_session) -> None:
    """Verify Alembic migration creates and tears down all 4 schema tables cleanly."""
    db, alembic_cfg, engine = isolated_db_session
    summary = import_all_experiments(db)
    assert summary["total_experiments"] == 3
    db.close()

    command.downgrade(alembic_cfg, "base")
    command.upgrade(alembic_cfg, "head")

    with engine.connect() as conn:
        tables = Base.metadata.tables.keys()
        assert set(tables) == {"experiments", "round_metrics", "client_metrics", "model_registry"}


def test_import_idempotency_and_orm_relationships(isolated_db_session) -> None:
    """Verify Phase 2 & 3 import counts and idempotency on repeated execution."""
    db, _, _ = isolated_db_session

    first = import_all_experiments(db)
    assert len(first["imported"]) == 3
    assert first["skipped"] == []
    assert first["total_experiments"] == 3
    assert first["total_round_metrics"] == 12 + 11 + 10  # 12 baseline + 11 IID (0..10) + 10 Non-IID (0..9)
    assert first["total_client_metrics"] == (10 + 9) * 5
    assert first["total_models"] == 5

    second = import_all_experiments(db)
    assert second["imported"] == []
    assert len(second["skipped"]) == 3
    assert second["total_experiments"] == 3
    assert second["total_round_metrics"] == 33
    assert second["total_client_metrics"] == 95
    assert second["total_models"] == 5

    iid_exp = db.query(Experiment).filter_by(experiment_type="iid").first()
    assert iid_exp is not None
    assert len(iid_exp.rounds) == 11
    assert len(iid_exp.clients) == 50
    assert len(iid_exp.models) == 2


def test_health_and_database_endpoints(api_client) -> None:
    """Verify /api/health and /api/health/database respond cleanly."""
    client, _ = api_client
    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"

    r_db = client.get("/api/health/database")
    assert r_db.status_code == 200
    body = r_db.json()
    assert body["connected"] is True
    assert body["dialect"] == "sqlite"


def test_experiments_compare_rounds_and_clients_endpoints(api_client) -> None:
    """Verify experiment list, detail, comparison, rounds, and client endpoints."""
    client, _ = api_client

    r_list = client.get("/api/experiments?limit=10&offset=0")
    assert r_list.status_code == 200
    data = r_list.json()
    assert data["total"] == 3
    assert len(data["items"]) == 3

    r_cmp = client.get("/api/experiments/compare")
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()
    assert len(cmp_data["experiments"]) == 3
    assert "iid_vs_centralized" in cmp_data["deltas"]
    assert "non_iid_vs_iid" in cmp_data["deltas"]

    # Pick Non-IID experiment
    niid_id = next(e["id"] for e in data["items"] if e["experiment_type"] == "non_iid")
    r_det = client.get(f"/api/experiments/{niid_id}")
    assert r_det.status_code == 200
    assert r_det.json()["total_clients"] == 5

    r_rounds = client.get(f"/api/experiments/{niid_id}/rounds")
    assert r_rounds.status_code == 200
    assert r_rounds.json()["total"] == 10

    r_rnd5 = client.get(f"/api/experiments/{niid_id}/rounds/5")
    assert r_rnd5.status_code == 200
    assert r_rnd5.json()["round_number"] == 5

    r_clients = client.get(f"/api/experiments/{niid_id}/clients")
    assert r_clients.status_code == 200
    c_body = r_clients.json()
    assert len(c_body["clients"]) == 5
    # Verify no raw training data/feature vectors appear in client response
    assert "X" not in c_body and "features" not in c_body

    assert client.get("/api/experiments/9999").status_code == 404


def test_model_registry_and_prediction_endpoints(api_client) -> None:
    """Verify model registry privacy (no local paths) and /api/predict validation + inference."""
    client, db = api_client

    r_models = client.get("/api/models")
    assert r_models.status_code == 200
    m_data = r_models.json()
    assert m_data["total"] == 5
    for item in m_data["items"]:
        assert "checkpoint_path" not in item
        assert item["feature_count"] == 48
        assert item["is_available"] is True

    first_id = m_data["items"][0]["id"]
    assert client.get(f"/api/models/{first_id}").status_code == 200
    assert client.get("/api/models/9999").status_code == 404

    # Valid 48-feature prediction using real trained checkpoints
    sample_vec = [0.0] * 48
    for model_name in ("baseline_best", "federated_iid_best", "federated_non_iid_best"):
        r_pred = client.post(
            "/api/predict",
            json={"features": sample_vec, "model_name": model_name, "threshold": 0.5},
        )
        assert r_pred.status_code == 200
        p_body = r_pred.json()
        assert 0.0 <= p_body["malicious_probability"] <= 1.0
        assert p_body["predicted_class"] in (0, 1)
        assert p_body["classification_label"] in ("Benign", "Malicious")
        assert p_body["feature_count"] == 48

    # Invalid input: wrong feature count (47), non-finite (NaN), unknown model
    assert client.post("/api/predict", json={"features": [0.0] * 47}).status_code == 422
    assert client.post("/api/predict", json={"features": [0.0] * 49}).status_code == 422
    assert client.post("/api/predict", json={"features": [True] + [0.0] * 47}).status_code == 422
    assert (
        client.post("/api/predict", json={"features": sample_vec, "model_name": "nonexistent"}).status_code
        == 404
    )

    # Missing checkpoint file on disk -> clean 503 without stack trace or local path leak
    missing_rec = ModelRegistry(
        experiment_id=1,
        model_name="missing_ckpt_model",
        model_type="centralized",
        checkpoint_path="ml/models/checkpoints/does_not_exist.pt",
        feature_count=48,
        architecture="MLPClassifier(48->256->128->64->1)",
        is_best=False,
    )
    db.add(missing_rec)
    db.commit()

    r_miss = client.post(
        "/api/predict",
        json={"features": sample_vec, "model_name": "missing_ckpt_model"},
    )
    assert r_miss.status_code == 503
    assert "does_not_exist.pt" not in r_miss.text


def test_cors_configured_for_frontend_dev_origins(api_client: Any) -> None:
    client, _ = api_client

    for origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
        resp = client.options(
            "/api/health",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert resp.status_code == 200
        assert resp.headers.get("access-control-allow-origin") == origin

    disallowed = client.options(
        "/api/health",
        headers={
            "Origin": "https://unapproved.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert disallowed.headers.get("access-control-allow-origin") is None
