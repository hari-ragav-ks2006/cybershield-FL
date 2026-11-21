"""CyberShield FL - Evaluation Metrics for Binary Intrusion Detection.

Computes Accuracy, Precision, Recall, F1-Score, ROC-AUC, and Confusion Matrix.
"""

from __future__ import annotations

from typing import Any
import numpy as np


def compute_binary_classification_metrics(
    y_true: np.ndarray,
    y_pred_probs: np.ndarray,
    threshold: float = 0.5,
) -> dict[str, float]:
    """Compute comprehensive classification metrics for binary IDS.

    Args:
        y_true: Ground truth binary labels (0 or 1), shape (N,) or (N, 1).
        y_pred_probs: Predicted probabilities for class 1 (Attack), shape (N,) or (N, 1).
        threshold: Decision threshold for classification.

    Returns:
        Dictionary containing accuracy, precision, recall, f1_score, roc_auc,
        and confusion matrix counts (tp, fp, tn, fn).
    """
    y_true_flat = np.asarray(y_true).ravel().astype(int)
    y_probs_flat = np.asarray(y_pred_probs).ravel().astype(float)
    y_pred = (y_probs_flat >= threshold).astype(int)

    tp = int(np.sum((y_true_flat == 1) & (y_pred == 1)))
    tn = int(np.sum((y_true_flat == 0) & (y_pred == 0)))
    fp = int(np.sum((y_true_flat == 0) & (y_pred == 1)))
    fn = int(np.sum((y_true_flat == 1) & (y_pred == 0)))

    total = len(y_true_flat)
    accuracy = (tp + tn) / total if total > 0 else 0.0
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (
        2 * (precision * recall) / (precision + recall)
        if (precision + recall) > 0
        else 0.0
    )

    # ROC-AUC calculation
    roc_auc = 0.5
    try:
        from sklearn.metrics import roc_auc_score  # type: ignore

        if len(np.unique(y_true_flat)) > 1:
            roc_auc = float(roc_auc_score(y_true_flat, y_probs_flat))
    except (ImportError, ValueError):
        pass

    return {
        "accuracy": round(float(accuracy), 4),
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1_score": round(float(f1), 4),
        "roc_auc": round(float(roc_auc), 4),
        "true_positives": float(tp),
        "true_negatives": float(tn),
        "false_positives": float(fp),
        "false_negatives": float(fn),
    }
