"""CyberShield FL - Verification Test Suite for MLP Architecture and Metrics.

Validates forward pass, activation shapes, checkpoint persistence,
and evaluation metric computations.
"""

from __future__ import annotations

import tempfile
from pathlib import Path

import numpy as np
import pytest
import torch

from ml.evaluation.metrics import compute_binary_classification_metrics
from ml.models.architectures.mlp import MLPClassifier


def test_mlp_forward_and_shapes() -> None:
    batch_size = 16
    input_dim = 42

    model = MLPClassifier(
        input_dim=input_dim,
        hidden_dims=[64, 32],
        dropout_rate=0.1,
        use_batch_norm=True,
        activation="relu",
    )

    x = torch.randn(batch_size, input_dim)
    logits = model(x)

    assert logits.shape == (batch_size, 1), f"Unexpected shape {logits.shape}"
    assert not torch.isnan(logits).any(), "Logits contain NaN"

    probs = model.predict_proba(x)
    assert probs.shape == (batch_size, 1)
    assert (probs >= 0.0).all() and (probs <= 1.0).all(), "Probabilities outside [0, 1]"

    preds = model.predict(x, threshold=0.5)
    assert preds.shape == (batch_size, 1)
    assert set(preds.unique().tolist()).issubset({0, 1})


def test_mlp_checkpoint_save_and_load() -> None:
    input_dim = 20
    model = MLPClassifier(input_dim=input_dim, hidden_dims=[32, 16])
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)

    with tempfile.TemporaryDirectory() as tmpdir:
        ckpt_path = Path(tmpdir) / "test_checkpoint.pt"

        saved_path = model.save_checkpoint(
            filepath=ckpt_path,
            optimizer=optimizer,
            epoch=5,
            metrics={"val_loss": 0.25, "val_f1": 0.94},
        )
        assert saved_path.is_file(), "Checkpoint file was not created"

        # Load back
        loaded_model, ckpt_meta = MLPClassifier.load_checkpoint(
            filepath=ckpt_path,
            device="cpu",
        )

        assert loaded_model.input_dim == input_dim
        assert ckpt_meta["epoch"] == 5
        assert ckpt_meta["metrics"]["val_f1"] == 0.94

        # Compare weights
        for p1, p2 in zip(model.parameters(), loaded_model.parameters()):
            assert torch.equal(p1, p2), "Loaded weights do not match original model"


def test_metrics_calculation() -> None:
    y_true = np.array([0, 0, 1, 1, 1, 0, 1, 0])
    y_probs = np.array([0.1, 0.2, 0.8, 0.9, 0.7, 0.6, 0.95, 0.05])

    metrics = compute_binary_classification_metrics(y_true, y_probs, threshold=0.5)

    assert "accuracy" in metrics
    assert "precision" in metrics
    assert "recall" in metrics
    assert "f1_score" in metrics
    assert "roc_auc" in metrics
    assert 0.0 <= metrics["accuracy"] <= 1.0
    assert 0.0 <= metrics["f1_score"] <= 1.0


if __name__ == "__main__":
    print("Running verification tests directly...")
    test_mlp_forward_and_shapes()
    print("  [PASS] test_mlp_forward_and_shapes")
    test_mlp_checkpoint_save_and_load()
    print("  [PASS] test_mlp_checkpoint_save_and_load")
    test_metrics_calculation()
    print("  [PASS] test_metrics_calculation")
    print("All architecture tests passed successfully!")
