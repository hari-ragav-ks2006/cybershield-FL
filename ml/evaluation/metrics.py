"""CyberShield FL - Evaluation Metrics for Binary Intrusion Detection.

Computes Accuracy, Precision, Recall, F1-Score, ROC-AUC, PR-AUC, and Confusion Matrix.
"""

from __future__ import annotations

import numpy as np


def _roc_auc_numpy(y_true: np.ndarray, y_scores: np.ndarray) -> float:
    """Compute exact ROC-AUC via rank statistics (tie-safe) without external overhead."""
    pos_mask = y_true == 1
    n_pos = int(pos_mask.sum())
    n_neg = int(len(y_true) - n_pos)
    if n_pos == 0 or n_neg == 0:
        return 0.5

    order = np.argsort(y_scores, kind="mergesort")
    sorted_scores = y_scores[order]
    sorted_pos = pos_mask[order]

    # Compute average ranks (1-based) handling ties accurately
    ranks = np.empty(len(y_scores), dtype=np.float64)
    i = 0
    n = len(sorted_scores)
    while i < n:
        j = i + 1
        while j < n and sorted_scores[j] == sorted_scores[i]:
            j += 1
        avg_rank = 0.5 * ((i + 1) + j)
        ranks[i:j] = avg_rank
        i = j

    pos_rank_sum = float(ranks[sorted_pos].sum())
    auc = (pos_rank_sum - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)
    return float(auc)


def _pr_auc_numpy(y_true: np.ndarray, y_scores: np.ndarray) -> float:
    """Compute Average Precision (PR-AUC) matching sklearn.metrics.average_precision_score."""
    pos_mask = y_true == 1
    n_pos = int(pos_mask.sum())
    if n_pos == 0:
        return 0.0

    # Sort descending by predicted score
    order = np.argsort(-y_scores, kind="mergesort")
    sorted_scores = y_scores[order]
    sorted_pos = pos_mask[order].astype(np.float64)

    # Collapse ties cleanly so precision/recall steps occur at distinct thresholds
    distinct_mask = np.r_[np.diff(sorted_scores) != 0, True]
    tps = np.cumsum(sorted_pos)[distinct_mask]
    fps = np.cumsum(1.0 - sorted_pos)[distinct_mask]

    precisions = tps / (tps + fps)
    recalls = tps / float(n_pos)

    recalls_prev = np.r_[0.0, recalls[:-1]]
    ap = float(np.sum((recalls - recalls_prev) * precisions))
    return ap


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
        pr_auc, and confusion matrix counts (tp, fp, tn, fn).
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

    try:
        from sklearn.metrics import average_precision_score, roc_auc_score  # type: ignore

        if len(np.unique(y_true_flat)) > 1:
            roc_auc = float(roc_auc_score(y_true_flat, y_probs_flat))
            pr_auc = float(average_precision_score(y_true_flat, y_probs_flat))
        else:
            roc_auc = 0.5
            pr_auc = 0.0
    except (ImportError, ValueError):
        roc_auc = _roc_auc_numpy(y_true_flat, y_probs_flat)
        pr_auc = _pr_auc_numpy(y_true_flat, y_probs_flat)

    return {
        "accuracy": round(float(accuracy), 6),
        "precision": round(float(precision), 6),
        "recall": round(float(recall), 6),
        "f1_score": round(float(f1), 6),
        "roc_auc": round(float(roc_auc), 6),
        "pr_auc": round(float(pr_auc), 6),
        "true_positives": float(tp),
        "true_negatives": float(tn),
        "false_positives": float(fp),
        "false_negatives": float(fn),
    }
