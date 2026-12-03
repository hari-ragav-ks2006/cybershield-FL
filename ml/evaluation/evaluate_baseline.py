"""CyberShield FL - Centralized Baseline Test Evaluation (Phase 2).

Loads the best selected baseline checkpoint (`baseline_best.pt`) and evaluates
it exactly once on the isolated central test split (`ml/data/processed/test.pt`).
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from ml.evaluation.metrics import compute_binary_classification_metrics
from ml.models.architectures.mlp import MLPClassifier

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def evaluate_checkpoint(
    checkpoint_path: Path | str = "ml/models/checkpoints/baseline_best.pt",
    test_pt_path: Path | str = "ml/data/processed/test.pt",
    batch_size: int = 2048,
    threshold: float = 0.5,
    device: str = "cpu",
) -> dict[str, Any]:
    """Evaluate a saved MLP checkpoint on an isolated processed dataset split."""
    ckpt_p = Path(checkpoint_path)
    test_p = Path(test_pt_path)

    if not ckpt_p.is_file():
        raise FileNotFoundError(f"Checkpoint not found: {ckpt_p}")
    if not test_p.is_file():
        raise FileNotFoundError(f"Test tensor file not found: {test_p}")

    dev = torch.device(device)
    model, ckpt_meta = MLPClassifier.load_checkpoint(ckpt_p, device=dev)
    model.eval()

    extra_state = ckpt_meta.get("extra_state", {})
    pos_weight_val = extra_state.get("pos_weight")
    if pos_weight_val is not None:
        criterion = nn.BCEWithLogitsLoss(
            pos_weight=torch.tensor([float(pos_weight_val)], dtype=torch.float32, device=dev)
        )
    else:
        criterion = nn.BCEWithLogitsLoss()

    test_data = torch.load(test_p, weights_only=False)
    X_test: torch.Tensor = test_data["X"]
    y_test: torch.Tensor = test_data["y"]
    attack_types: list[str] = list(test_data["attack_type"])
    feature_names: list[str] = list(test_data["feature_names"])

    ckpt_features = extra_state.get("feature_names")
    if ckpt_features is not None and ckpt_features != feature_names:
        raise RuntimeError("Feature name/order mismatch between checkpoint and test.pt!")

    if X_test.shape[1] != model.input_dim:
        raise RuntimeError(
            f"Feature dimension mismatch: test.pt has {X_test.shape[1]}, model expects {model.input_dim}"
        )

    dataset = TensorDataset(X_test, y_test)
    loader = DataLoader(dataset, batch_size=batch_size, shuffle=False, num_workers=0)

    running_loss = 0.0
    total_samples = 0
    prob_chunks: list[np.ndarray] = []
    target_chunks: list[np.ndarray] = []

    with torch.no_grad():
        for bx, by in loader:
            bx = bx.to(dev, dtype=torch.float32)
            by = by.to(dev, dtype=torch.float32)
            if by.ndim == 1:
                by = by.unsqueeze(1)

            logits = model(bx)
            loss = criterion(logits, by)
            probs = torch.sigmoid(logits)

            bs = bx.size(0)
            running_loss += float(loss.item()) * bs
            total_samples += bs
            prob_chunks.append(probs.cpu().numpy().ravel())
            target_chunks.append(by.cpu().numpy().ravel())

    test_loss = running_loss / total_samples if total_samples > 0 else 0.0
    y_probs = np.concatenate(prob_chunks)
    y_true = np.concatenate(target_chunks).astype(int)
    y_pred = (y_probs >= threshold).astype(int)

    metrics = compute_binary_classification_metrics(
        y_true=y_true,
        y_pred_probs=y_probs,
        threshold=threshold,
    )

    tp = int(metrics["true_positives"])
    tn = int(metrics["true_negatives"])
    fp = int(metrics["false_positives"])
    fn = int(metrics["false_negatives"])

    benign_prec = tn / (tn + fn) if (tn + fn) > 0 else 0.0
    benign_rec = tn / (tn + fp) if (tn + fp) > 0 else 0.0
    benign_f1 = (
        2 * benign_prec * benign_rec / (benign_prec + benign_rec)
        if (benign_prec + benign_rec) > 0
        else 0.0
    )

    # Per-Attack_type recall summary (analysis metadata only)
    at_arr = np.asarray(attack_types, dtype=object)
    per_attack_recall: dict[str, dict[str, Any]] = {}
    for cls_name in sorted(np.unique(at_arr).tolist()):
        mask = at_arr == cls_name
        cnt = int(mask.sum())
        if cls_name == "Normal":
            correct = int((y_pred[mask] == 0).sum())
        else:
            correct = int((y_pred[mask] == 1).sum())
        per_attack_recall[cls_name] = {
            "support": cnt,
            "correctly_classified": correct,
            "detection_rate": round(correct / cnt, 4) if cnt > 0 else 0.0,
        }

    del test_data, X_test, y_test, dataset, loader

    result = {
        "checkpoint_path": str(ckpt_p),
        "checkpoint_epoch": int(ckpt_meta.get("epoch", 0)),
        "test_dataset_path": str(test_p),
        "test_samples": total_samples,
        "decision_threshold": threshold,
        "test_loss": round(float(test_loss), 6),
        "metrics": {
            "accuracy": metrics["accuracy"],
            "malicious_precision": metrics["precision"],
            "malicious_recall": metrics["recall"],
            "malicious_f1": metrics["f1_score"],
            "roc_auc": metrics["roc_auc"],
            "pr_auc": metrics["pr_auc"],
            "benign_precision": round(float(benign_prec), 6),
            "benign_recall": round(float(benign_rec), 6),
            "benign_f1": round(float(benign_f1), 6),
        },
        "confusion_matrix": {
            "true_negatives": tn,
            "false_positives": fp,
            "false_negatives": fn,
            "true_positives": tp,
            "matrix_2x2_actual_rows_pred_cols": [
                [tn, fp],
                [fn, tp],
            ],
        },
        "per_attack_type_analysis": per_attack_recall,
    }

    logger.info(
        "Test Evaluation Complete (%d samples) | Loss: %.4f | Acc: %.4f | "
        "Malicious Prec: %.4f | Rec: %.4f | F1: %.4f | ROC-AUC: %.4f | PR-AUC: %.4f",
        total_samples,
        result["test_loss"],
        result["metrics"]["accuracy"],
        result["metrics"]["malicious_precision"],
        result["metrics"]["malicious_recall"],
        result["metrics"]["malicious_f1"],
        result["metrics"]["roc_auc"],
        result["metrics"]["pr_auc"],
    )
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Phase 2 Baseline Test Evaluator")
    parser.add_argument("--checkpoint", type=str, default="ml/models/checkpoints/baseline_best.pt")
    parser.add_argument("--test-pt", type=str, default="ml/data/processed/test.pt")
    parser.add_argument("--batch-size", type=int, default=2048)
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--device", type=str, default="cpu")
    parser.add_argument("--out-json", type=str, default="")
    args = parser.parse_args()

    res = evaluate_checkpoint(
        checkpoint_path=args.checkpoint,
        test_pt_path=args.test_pt,
        batch_size=args.batch_size,
        threshold=args.threshold,
        device=args.device,
    )
    if args.out_json:
        p = Path(args.out_json)
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(res, f, indent=2)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
