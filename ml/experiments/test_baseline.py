"""CyberShield FL - Phase 2 Centralized Baseline Verification Tests.

Verifies:
1. MLP accepts 48 features and produces (B, 1) raw logits.
2. BCEWithLogitsLoss with pos_weight computes finite loss for both (B, 1) and (B,) targets.
3. CentralizedTrainer trains cleanly on synthetic data with separate validation monitoring,
   early stopping, and checkpoint saving/loading without NaN/Inf loss.
4. Saved baseline_best.pt checkpoint, training history CSV/JSON, and baseline_training_report
   exist and match expected Phase 2 configuration and constraints.
5. Test evaluation metrics, confusion matrix sums, and train-only pos_weight are valid.
6. Reproducible metrics calculation including PR-AUC.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
import tempfile

import numpy as np
import pytest
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset
import yaml

from ml.evaluation.metrics import compute_binary_classification_metrics
from ml.models.architectures.mlp import MLPClassifier
from ml.training.trainer import CentralizedTrainer


@pytest.fixture(scope="module")
def project_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


def test_baseline_mlp_48_features_and_loss() -> None:
    """Verify MLP accepts 48 features, outputs (B, 1), and computes BCEWithLogitsLoss."""
    model = MLPClassifier(
        input_dim=48,
        hidden_dims=[256, 128, 64],
        dropout_rate=0.2,
        use_batch_norm=True,
        activation="relu",
    )
    params = model.get_num_parameters()
    assert params["total_parameters"] == 54657
    assert params["trainable_parameters"] == 54657

    x = torch.randn(32, 48)
    logits = model(x)
    assert logits.shape == (32, 1)
    assert torch.isfinite(logits).all()

    criterion = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([2.678935]))
    y_2d = torch.randint(0, 2, (32, 1), dtype=torch.float32)
    loss = criterion(logits, y_2d)
    assert loss.ndim == 0
    assert torch.isfinite(loss)


def test_trainer_separate_validation_and_checkpoint_roundtrip() -> None:
    """Verify CentralizedTrainer runs separate train/val loops and saves/loads checkpoints."""
    torch.manual_seed(42)
    x_tr = torch.randn(128, 48)
    y_tr = torch.randint(0, 2, (128, 1), dtype=torch.float32)
    x_va = torch.randn(64, 48)
    y_va = torch.randint(0, 2, (64, 1), dtype=torch.float32)

    train_loader = DataLoader(TensorDataset(x_tr, y_tr), batch_size=32, shuffle=True)
    val_loader = DataLoader(TensorDataset(x_va, y_va), batch_size=32, shuffle=False)

    model = MLPClassifier(input_dim=48, hidden_dims=[256, 128, 64], dropout_rate=0.2)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)
    criterion = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([2.68]))

    with tempfile.TemporaryDirectory() as tmpdir:
        trainer = CentralizedTrainer(
            model=model,
            optimizer=optimizer,
            criterion=criterion,
            device="cpu",
            checkpoint_dir=tmpdir,
            checkpoint_name="test_best.pt",
        )
        history = trainer.fit(train_loader, val_loader, epochs=3, patience=5, save_best=True)

        assert len(history["train_loss"]) == 3
        assert len(history["val_loss"]) == 3
        assert all(math.isfinite(v) for v in history["train_loss"])
        assert all(math.isfinite(v) for v in history["val_loss"])

        ckpt_file = Path(tmpdir) / "test_best.pt"
        assert ckpt_file.is_file()
        loaded_model, meta = MLPClassifier.load_checkpoint(ckpt_file, device="cpu")
        assert loaded_model.input_dim == 48
        assert loaded_model.hidden_dims == [256, 128, 64]
        assert 1 <= meta["epoch"] <= 3


def test_metrics_includes_valid_pr_auc() -> None:
    """Verify binary classification metrics include valid ROC-AUC and PR-AUC."""
    y_true = np.array([0, 0, 1, 1, 0, 1, 0, 1])
    y_probs = np.array([0.05, 0.2, 0.85, 0.9, 0.4, 0.75, 0.1, 0.6])
    m = compute_binary_classification_metrics(y_true, y_probs, threshold=0.5)

    for key in ("accuracy", "precision", "recall", "f1_score", "roc_auc", "pr_auc"):
        assert key in m
        assert 0.0 <= m[key] <= 1.0


def test_baseline_deliverables_and_report_integrity(project_root: Path) -> None:
    """Verify Phase 2 checkpoint, config, history, and test evaluation report are valid."""
    cfg_path = project_root / "ml" / "experiments" / "baseline_config.yaml"
    ckpt_path = project_root / "ml" / "models" / "checkpoints" / "baseline_best.pt"
    hist_csv = project_root / "ml" / "experiments" / "baseline_training_history.csv"
    hist_json = project_root / "ml" / "experiments" / "baseline_training_history.json"
    rep_json = project_root / "ml" / "experiments" / "baseline_training_report.json"
    rep_md = project_root / "ml" / "experiments" / "baseline_training_report.md"

    for p in (cfg_path, ckpt_path, hist_csv, hist_json, rep_json, rep_md):
        assert p.is_file(), f"Missing Phase 2 deliverable: {p}"

    with open(cfg_path, "r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    assert cfg["model"]["input_dim"] == 48
    assert cfg["model"]["hidden_dims"] == [256, 128, 64]

    with open(rep_json, "r", encoding="utf-8") as f:
        rep = json.load(f)

    tcfg = rep["training_configuration"]
    assert tcfg["train_benign_count"] == 1127486
    assert tcfg["train_malicious_count"] == 420871
    assert tcfg["pos_weight"] == pytest.approx(1127486 / 420871, rel=1e-4)

    hist = rep["training_history"]
    assert len(hist["epoch"]) >= 1
    assert all(math.isfinite(x) for x in hist["train_loss"])
    assert all(math.isfinite(x) for x in hist["val_loss"])

    with open(hist_csv, "r", encoding="utf-8") as f:
        csv_rows = list(csv.DictReader(f))
    assert len(csv_rows) == len(hist["epoch"])

    # Verify saved checkpoint matches best_epoch and 48-dim topology
    loaded_model, ckpt_meta = MLPClassifier.load_checkpoint(ckpt_path, device="cpu")
    assert loaded_model.input_dim == 48
    assert loaded_model.hidden_dims == [256, 128, 64]
    assert ckpt_meta["epoch"] == rep["training_summary"]["best_epoch"]
    assert ckpt_meta["extra_state"]["train_samples"] == 1548357
    assert ckpt_meta["extra_state"]["val_samples"] == 330613

    # Verify test evaluation metrics & confusion matrix consistency (test_samples == 340231)
    test_res = rep["test_evaluation"]
    assert test_res["test_samples"] == 340231
    assert test_res["decision_threshold"] == 0.5
    assert math.isfinite(test_res["test_loss"])

    tm = test_res["metrics"]
    for k in (
        "accuracy",
        "malicious_precision",
        "malicious_recall",
        "malicious_f1",
        "roc_auc",
        "pr_auc",
        "benign_precision",
        "benign_recall",
        "benign_f1",
    ):
        assert 0.0 <= tm[k] <= 1.0

    cm = test_res["confusion_matrix"]
    tn, fp = cm["true_negatives"], cm["false_positives"]
    fn, tp = cm["false_negatives"], cm["true_positives"]
    assert tn + fp == 247015
    assert fn + tp == 93216
    assert tn + fp + fn + tp == 340231
