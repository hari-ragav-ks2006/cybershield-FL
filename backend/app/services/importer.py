"""CyberShield FL - Idempotent Experiment & Model Registry Importer Service.

Imports completed Phase 2 (centralized baseline) and Phase 3 (federated IID &
Non-IID) summaries, per-round/epoch metrics, client aggregate metrics, and
model checkpoint references into PostgreSQL/SQLAlchemy without modifying source
experiment files or duplicating existing records.
"""

from __future__ import annotations

from datetime import datetime
import json
import logging
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from backend.app.core.config import PROJECT_ROOT
from backend.app.models.experiment import (
    ClientMetric,
    Experiment,
    ModelRegistry,
    RoundMetric,
)

logger = logging.getLogger(__name__)


def _parse_iso_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _load_json_strict(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise FileNotFoundError(f"Required experiment report file not found: {path.name}")
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Malformed JSON in experiment file {path.name}: {exc}") from exc
    if not isinstance(data, dict):
        raise ValueError(f"Expected JSON object in {path.name}")
    return data


def _normalize_rel_path(raw_path: str) -> str:
    """Convert stored path to normalized POSIX relative path under project root."""
    p = Path(raw_path.replace("\\", "/"))
    if p.is_absolute():
        try:
            return p.relative_to(PROJECT_ROOT).as_posix()
        except ValueError:
            return p.as_posix()
    return p.as_posix()


def import_all_experiments(
    db: Session,
    experiments_dir: Path | str | None = None,
) -> dict[str, Any]:
    """Import centralized, IID, and Non-IID results idempotently."""
    exp_root = Path(experiments_dir) if experiments_dir else (PROJECT_ROOT / "ml" / "experiments")

    baseline_path = exp_root / "baseline_training_report.json"
    comparison_path = exp_root / "federated_comparison_report.json"
    iid_summary_path = exp_root / "federated" / "iid" / "experiment_summary.json"
    iid_test_path = exp_root / "federated" / "iid" / "test_evaluation.json"
    niid_summary_path = exp_root / "federated" / "non_iid" / "experiment_summary.json"
    niid_test_path = exp_root / "federated" / "non_iid" / "test_evaluation.json"

    baseline_rep = _load_json_strict(baseline_path)
    _ = _load_json_strict(comparison_path)  # Validate comparison report presence/integrity
    iid_summary = _load_json_strict(iid_summary_path)
    iid_test = _load_json_strict(iid_test_path)
    niid_summary = _load_json_strict(niid_summary_path)
    niid_test = _load_json_strict(niid_test_path)

    imported_names: list[str] = []
    skipped_names: list[str] = []

    # 1. Import Centralized Baseline (Phase 2)
    base_name = "centralized_baseline_mlp"
    existing_base = db.query(Experiment).filter_by(experiment_name=base_name).first()
    if existing_base is None:
        _insert_centralized_experiment(db, base_name, baseline_rep)
        imported_names.append(base_name)
    else:
        skipped_names.append(base_name)

    # 2. Import Federated IID & Non-IID (Phase 3)
    for exp_name, exp_type, summary, test_res in (
        ("federated_iid_fedavg", "iid", iid_summary, iid_test),
        ("federated_non_iid_fedavg", "non_iid", niid_summary, niid_test),
    ):
        existing = db.query(Experiment).filter_by(experiment_name=exp_name).first()
        if existing is None:
            _insert_federated_experiment(db, exp_name, exp_type, summary, test_res)
            imported_names.append(exp_name)
        else:
            skipped_names.append(exp_name)

    db.commit()
    logger.info("Experiment import complete | imported=%s | skipped=%s", imported_names, skipped_names)
    return {
        "imported": imported_names,
        "skipped": skipped_names,
        "total_experiments": db.query(Experiment).count(),
        "total_round_metrics": db.query(RoundMetric).count(),
        "total_client_metrics": db.query(ClientMetric).count(),
        "total_models": db.query(ModelRegistry).count(),
    }


def _insert_centralized_experiment(
    db: Session, exp_name: str, report: dict[str, Any]
) -> Experiment:
    meta = report["metadata"]
    arch = report["model_architecture"]
    tcfg = report["training_configuration"]
    tsum = report["training_summary"]
    hist = report["training_history"]
    test_eval = report["test_evaluation"]
    tm = test_eval["metrics"]

    completed_at = _parse_iso_dt(meta.get("execution_timestamp_utc"))
    arch_str = (
        f"{arch['architecture']}({arch['input_dim']}->"
        f"{'->'.join(str(x) for x in arch['hidden_dims'])}->1)"
    )

    exp = Experiment(
        experiment_name=exp_name,
        experiment_type="centralized",
        algorithm="Centralized Adam + BCEWithLogitsLoss",
        status="completed",
        configuration={
            "model": arch,
            "training": tcfg,
            "decision_threshold": test_eval.get("decision_threshold", 0.5),
        },
        total_clients=1,
        total_rounds=int(tsum["epochs_completed"]),
        best_round=int(tsum["best_epoch"]),
        best_validation_loss=float(tsum["best_val_loss"]),
        test_loss=float(test_eval["test_loss"]),
        test_accuracy=float(tm["accuracy"]),
        test_precision=float(tm["malicious_precision"]),
        test_recall=float(tm["malicious_recall"]),
        test_f1=float(tm["malicious_f1"]),
        test_roc_auc=float(tm["roc_auc"]),
        test_pr_auc=float(tm["pr_auc"]),
        confusion_matrix=test_eval["confusion_matrix"],
        training_duration_seconds=float(tsum["training_duration_sec"]),
        started_at=completed_at,
        completed_at=completed_at,
    )
    db.add(exp)
    db.flush()

    epochs = hist["epoch"]
    for idx in range(len(epochs)):
        db.add(
            RoundMetric(
                experiment_id=exp.id,
                round_number=int(epochs[idx]),
                training_loss=float(hist["train_loss"][idx]),
                validation_loss=float(hist["val_loss"][idx]),
                accuracy=float(hist["val_accuracy"][idx]),
                precision=float(hist["val_precision"][idx]),
                recall=float(hist["val_recall"][idx]),
                f1_score=float(hist["val_f1"][idx]),
                roc_auc=float(hist["val_roc_auc"][idx]),
                pr_auc=float(hist["val_pr_auc"][idx]),
                duration_seconds=float(hist["epoch_time_sec"][idx]),
            )
        )

    db.add(
        ModelRegistry(
            experiment_id=exp.id,
            model_name="baseline_best",
            model_type="centralized",
            checkpoint_path=_normalize_rel_path(tsum["checkpoint_path"]),
            feature_count=int(arch["input_dim"]),
            architecture=arch_str,
            is_best=True,
        )
    )
    return exp


def _insert_federated_experiment(
    db: Session,
    exp_name: str,
    exp_type: str,
    summary: dict[str, Any],
    test_eval: dict[str, Any],
) -> Experiment:
    cfg = summary["config"]
    mcfg = cfg["model"]
    tm = test_eval["metrics"]
    completed_at = _parse_iso_dt(summary.get("execution_timestamp_utc"))
    arch_str = (
        f"{mcfg['architecture']}({mcfg['input_dim']}->"
        f"{'->'.join(str(x) for x in mcfg['hidden_dims'])}->1)"
    )

    exp = Experiment(
        experiment_name=exp_name,
        experiment_type=exp_type,
        algorithm="Flower FedAvg",
        status="completed",
        configuration={
            "federated": cfg["federated"],
            "early_stopping": cfg["early_stopping"],
            "model": mcfg,
            "training": cfg["training"],
            "decision_threshold": cfg["evaluation"]["decision_threshold"],
            "client_summary": summary["clients"],
        },
        total_clients=int(cfg["federated"]["num_clients"]),
        total_rounds=int(summary["rounds_completed"]),
        best_round=int(summary["best_round"]),
        best_validation_loss=float(summary["best_val_loss"]),
        test_loss=float(test_eval["test_loss"]),
        test_accuracy=float(tm["accuracy"]),
        test_precision=float(tm["malicious_precision"]),
        test_recall=float(tm["malicious_recall"]),
        test_f1=float(tm["malicious_f1"]),
        test_roc_auc=float(tm["roc_auc"]),
        test_pr_auc=float(tm["pr_auc"]),
        confusion_matrix=test_eval["confusion_matrix"],
        training_duration_seconds=float(summary["training_duration_sec"]),
        started_at=completed_at,
        completed_at=completed_at,
    )
    db.add(exp)
    db.flush()

    client_static = summary.get("clients", {})
    for rec in summary.get("round_history", []):
        rnd = int(rec["round"])
        db.add(
            RoundMetric(
                experiment_id=exp.id,
                round_number=rnd,
                training_loss=float(rec["train_loss"]) if rec.get("train_loss") is not None else None,
                validation_loss=float(rec["val_loss"]) if rec.get("val_loss") is not None else None,
                accuracy=float(rec["val_accuracy"]) if rec.get("val_accuracy") is not None else None,
                precision=float(rec["val_precision"]) if rec.get("val_precision") is not None else None,
                recall=float(rec["val_recall"]) if rec.get("val_recall") is not None else None,
                f1_score=float(rec["val_f1"]) if rec.get("val_f1") is not None else None,
                roc_auc=float(rec["val_roc_auc"]) if rec.get("val_roc_auc") is not None else None,
                pr_auc=float(rec["val_pr_auc"]) if rec.get("val_pr_auc") is not None else None,
                duration_seconds=None,
            )
        )

        for c in rec.get("clients", []):
            cid = str(c["client_id"])
            c_info = client_static.get(cid, {})
            db.add(
                ClientMetric(
                    experiment_id=exp.id,
                    round_number=rnd,
                    client_id=cid,
                    training_samples=int(c["num_examples"]),
                    aggregation_weight=float(c.get("aggregation_weight")) if c.get("aggregation_weight") is not None else None,
                    training_loss=float(c.get("local_train_loss")) if c.get("local_train_loss") is not None else None,
                    training_duration_seconds=None,
                    benign_count=c_info.get("benign_count"),
                    malicious_count=c_info.get("malicious_count"),
                )
            )

    ckpts = summary.get("checkpoints", {})
    if "best" in ckpts:
        db.add(
            ModelRegistry(
                experiment_id=exp.id,
                model_name=f"federated_{exp_type}_best",
                model_type=f"federated_{exp_type}",
                checkpoint_path=_normalize_rel_path(ckpts["best"]),
                feature_count=int(mcfg["input_dim"]),
                architecture=arch_str,
                is_best=True,
            )
        )
    if "final" in ckpts:
        db.add(
            ModelRegistry(
                experiment_id=exp.id,
                model_name=f"federated_{exp_type}_final",
                model_type=f"federated_{exp_type}",
                checkpoint_path=_normalize_rel_path(ckpts["final"]),
                feature_count=int(mcfg["input_dim"]),
                architecture=arch_str,
                is_best=False,
            )
        )
    return exp
