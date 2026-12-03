"""CyberShield FL - Centralized Baseline MLP Training Script (Phase 2).

Executes Step 0 preflight checks, trains the centralized PyTorch MLPClassifier
on `ml/data/processed/train.pt` with validation/early stopping on `val.pt`,
saves `baseline_best.pt` and training history, evaluates the best checkpoint once
on `test.pt`, and exports JSON and Markdown reports.
"""

from __future__ import annotations

import argparse
import csv
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import random
import time
from typing import Any

import numpy as np
import torch
import torch.nn as nn
import yaml

from ml.evaluation.evaluate_baseline import evaluate_checkpoint
from ml.models.architectures.mlp import MLPClassifier
from ml.training.trainer import CentralizedTrainer

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


class FastTensorBatchLoader:
    """Memory-efficient vectorized mini-batch loader avoiding per-sample Python indexing."""

    def __init__(
        self,
        X: torch.Tensor,
        y: torch.Tensor,
        batch_size: int = 2048,
        shuffle: bool = False,
        generator: torch.Generator | None = None,
    ) -> None:
        self.X = X
        self.y = y
        self.batch_size = batch_size
        self.shuffle = shuffle
        self.generator = generator
        self.n_samples = int(X.shape[0])

    def __len__(self) -> int:
        return (self.n_samples + self.batch_size - 1) // self.batch_size

    def __iter__(self):
        if self.shuffle:
            perm = torch.randperm(self.n_samples, generator=self.generator)
            for start in range(0, self.n_samples, self.batch_size):
                idx = perm[start : start + self.batch_size]
                yield self.X[idx], self.y[idx]
        else:
            for start in range(0, self.n_samples, self.batch_size):
                end = min(start + self.batch_size, self.n_samples)
                yield self.X[start:end], self.y[start:end]


def set_reproducible_seed(seed: int) -> None:
    """Fix random seeds across Python, NumPy, and PyTorch CPU execution."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def run_step0_preflight(config: dict[str, Any]) -> dict[str, Any]:
    """Verify Phase 1B & 1C prerequisites before centralized baseline training."""
    logger.info("Step 0: Running preflight checks on Phase 1B and Phase 1C outputs...")

    data_cfg = config["data"]
    artifacts_dir = Path(data_cfg["artifacts_dir"])
    splits_dir = Path(data_cfg["splits_dir"])

    # 1. Verify reports exist
    prep_md = Path("ml/experiments/preprocessing_report.md")
    part_md = Path("ml/experiments/partition_report.md")
    meta_json = Path(data_cfg["processed_data_dir"]) / "processed_metadata.json"
    feat_json = artifacts_dir / "feature_names.json"

    for req in (prep_md, part_md, meta_json, feat_json):
        if not req.is_file():
            raise FileNotFoundError(f"Preflight failed: missing {req}")

    # 2. Verify Phase 1B cross-split overlap was resolved to 0
    with open(meta_json, "r", encoding="utf-8") as f:
        prep_meta = json.load(f)
    ov = prep_meta.get("duplicate_handling_and_grouping", {}).get(
        "transformed_cross_split_overlap", {}
    )
    if any(ov.get(k, -1) != 0 for k in ("train_val", "train_test", "val_test")):
        raise RuntimeError(f"Preflight failed: unresolved cross-split overlap in metadata: {ov}")

    # 3. Verify Phase 1C IID and Non-IID client partitions exist and validated
    for exp in ("iid", "non_iid"):
        exp_dir = splits_dir / exp
        if not (exp_dir / "partition_metadata.json").is_file():
            raise FileNotFoundError(f"Missing Phase 1C metadata: {exp_dir / 'partition_metadata.json'}")
        for k in range(1, 6):
            cp = exp_dir / f"client_{k}.pt"
            if not cp.is_file():
                raise FileNotFoundError(f"Missing Phase 1C client partition: {cp}")

    # 4. Verify feature_names.json has 48 features
    with open(feat_json, "r", encoding="utf-8") as f:
        expected_features = json.load(f)["feature_names"]
    if len(expected_features) != config["model"]["input_dim"]:
        raise RuntimeError(
            f"Feature dim mismatch: config={config['model']['input_dim']}, manifest={len(expected_features)}"
        )

    # 5. Verify train.pt, val.pt, test.pt availability, shape, and feature order
    split_shapes: dict[str, list[int]] = {}
    for sp_key in ("train_pt", "val_pt", "test_pt"):
        p = Path(data_cfg[sp_key])
        if not p.is_file():
            raise FileNotFoundError(f"Missing processed split: {p}")
        d = torch.load(p, weights_only=False)
        if d["feature_names"] != expected_features:
            raise RuntimeError(f"Feature name/order mismatch in {p}")
        if d["X"].ndim != 2 or d["X"].shape[1] != len(expected_features):
            raise RuntimeError(f"Invalid X shape in {p}: {tuple(d['X'].shape)}")
        if "Attack_type" in d["feature_names"] or "Attack_label" in d["feature_names"]:
            raise RuntimeError(f"Target metadata leaked into features in {p}")
        split_shapes[sp_key] = list(d["X"].shape)
        del d

    logger.info(
        "Step 0 Preflight PASSED | Shapes: train=%s, val=%s, test=%s | Cross-split overlap=(0,0,0) | Phase 1C partitions present",
        split_shapes["train_pt"],
        split_shapes["val_pt"],
        split_shapes["test_pt"],
    )
    return {
        "status": "PASSED",
        "feature_dim": len(expected_features),
        "feature_names": expected_features,
        "cross_split_overlap": ov,
        "split_shapes": split_shapes,
        "phase_1c_verified": True,
    }


def save_training_history(
    history: dict[str, list[float]],
    csv_path: Path | str,
    json_path: Path | str,
) -> tuple[Path, Path]:
    """Persist epoch-by-epoch training/validation history to CSV and JSON."""
    c_path = Path(csv_path)
    j_path = Path(json_path)
    c_path.parent.mkdir(parents=True, exist_ok=True)
    j_path.parent.mkdir(parents=True, exist_ok=True)

    keys = list(history.keys())
    n_rows = len(history["epoch"]) if keys else 0

    with open(c_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(keys)
        for i in range(n_rows):
            writer.writerow([
                int(history[k][i]) if k == "epoch" else history[k][i]
                for k in keys
            ])

    with open(j_path, "w", encoding="utf-8") as f:
        json.dump(history, f, indent=2)

    logger.info("Saved training history to %s and %s", c_path, j_path)
    return c_path, j_path


def export_baseline_reports(
    report_data: dict[str, Any],
    json_out: Path | str,
    md_out: Path | str,
) -> tuple[Path, Path]:
    """Export comprehensive Phase 2 training and test evaluation reports."""
    j_path = Path(json_out)
    m_path = Path(md_out)
    j_path.parent.mkdir(parents=True, exist_ok=True)
    m_path.parent.mkdir(parents=True, exist_ok=True)

    with open(j_path, "w", encoding="utf-8") as f:
        json.dump(report_data, f, indent=2)

    meta = report_data["metadata"]
    arch = report_data["model_architecture"]
    tcfg = report_data["training_configuration"]
    tsum = report_data["training_summary"]
    hist = report_data["training_history"]
    test_res = report_data["test_evaluation"]
    tm = test_res["metrics"]
    cm = test_res["confusion_matrix"]

    md: list[str] = []
    md.append("# CyberShield FL – Centralized Baseline MLP Training Report (Phase 2)\n")
    md.append(f"**Execution Timestamp (UTC)**: `{meta['execution_timestamp_utc']}`  ")
    md.append(f"**Experiment**: `{meta['experiment_name']}`  ")
    md.append(f"**Device**: `{tcfg['device']}` | **Seed**: `{tcfg['random_seed']}`\n")
    md.append("---\n")

    md.append("## 1. Model Architecture & Parameter Count\n")
    md.append(f"- **Class**: `{arch['architecture']}`")
    md.append(f"- **Topology**: `{arch['input_dim']} -> {' -> '.join(str(x) for x in arch['hidden_dims'])} -> 1`")
    md.append(f"- **Activation**: `{arch['activation']}` | **BatchNorm1d**: `{arch['use_batch_norm']}` | **Dropout**: `{arch['dropout_rate']}`")
    md.append(f"- **Total Parameters**: `{arch['total_parameters']:,}` (`{arch['trainable_parameters']:,}` trainable)\n")

    md.append("## 2. Training Configuration\n")
    md.append(f"- **Optimizer**: `{tcfg['optimizer']}` (`lr = {tcfg['learning_rate']}`)")
    md.append(f"- **Loss**: `BCEWithLogitsLoss(pos_weight={tcfg['pos_weight']})` (computed strictly from training labels: `{tcfg['train_benign_count']:,} / {tcfg['train_malicious_count']:,}`)")
    md.append(f"- **Batch Size**: `{tcfg['batch_size']:,}` | **Max Epochs**: `{tcfg['max_epochs']}` | **Early Stopping Patience**: `{tcfg['early_stopping_patience']}` (monitor=`val_loss`)\n")

    md.append("## 3. Training Progress Summary\n")
    md.append(f"- **Epochs Completed**: `{tsum['epochs_completed']}`")
    md.append(f"- **Best Epoch**: `{tsum['best_epoch']}` | **Best Validation Loss**: `{tsum['best_val_loss']:.6f}`")
    md.append(f"- **Total Training Duration**: `{tsum['training_duration_sec']:.2f}s`")
    md.append(f"- **Saved Best Checkpoint**: `{tsum['checkpoint_path']}`\n")

    md.append("### Epoch History\n")
    md.append("| Epoch | Train Loss | Val Loss | Val Acc | Val Precision | Val Recall | Val F1 | Val ROC-AUC | Val PR-AUC | Time (s) |")
    md.append("| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |")
    for i in range(len(hist["epoch"])):
        md.append(
            f"| {int(hist['epoch'][i])} | {hist['train_loss'][i]:.6f} | {hist['val_loss'][i]:.6f} | "
            f"{hist['val_accuracy'][i]:.4f} | {hist['val_precision'][i]:.4f} | {hist['val_recall'][i]:.4f} | "
            f"{hist['val_f1'][i]:.4f} | {hist['val_roc_auc'][i]:.4f} | {hist['val_pr_auc'][i]:.4f} | "
            f"{hist['epoch_time_sec'][i]:.2f} |"
        )
    md.append("")

    md.append("## 4. Final Isolated Central Test Evaluation\n")
    md.append(f"- **Evaluated Checkpoint**: `{test_res['checkpoint_path']}` (Epoch `{test_res['checkpoint_epoch']}`)")
    md.append(f"- **Test Dataset**: `{test_res['test_dataset_path']}` (`{test_res['test_samples']:,}` samples, threshold = `{test_res['decision_threshold']}`)")
    md.append(f"- **Test Loss**: `{test_res['test_loss']:.6f}`\n")
    md.append("| Metric | Value |")
    md.append("| :--- | :---: |")
    md.append(f"| **Accuracy** | `{tm['accuracy']:.4f}` |")
    md.append(f"| **Malicious Precision (Class 1)** | `{tm['malicious_precision']:.4f}` |")
    md.append(f"| **Malicious Recall (Class 1)** | `{tm['malicious_recall']:.4f}` |")
    md.append(f"| **Malicious F1-Score (Class 1)** | `{tm['malicious_f1']:.4f}` |")
    md.append(f"| **ROC-AUC** | `{tm['roc_auc']:.4f}` |")
    md.append(f"| **PR-AUC (Average Precision)** | `{tm['pr_auc']:.4f}` |")
    md.append(f"| Benign Precision (Class 0) | `{tm['benign_precision']:.4f}` |")
    md.append(f"| Benign Recall / Specificity (Class 0) | `{tm['benign_recall']:.4f}` |")
    md.append(f"| Benign F1-Score (Class 0) | `{tm['benign_f1']:.4f}` |\n")

    md.append("### Confusion Matrix (`test.pt`)\n")
    md.append("| Actual \\ Predicted | Predicted Benign (0) | Predicted Malicious (1) |")
    md.append("| :--- | :---: | :---: |")
    md.append(f"| **Actual Benign (0)** | **TN = {cm['true_negatives']:,}** | FP = {cm['false_positives']:,} |")
    md.append(f"| **Actual Malicious (1)** | FN = {cm['false_negatives']:,} | **TP = {cm['true_positives']:,}** |\n")

    with open(m_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md))

    logger.info("Saved Phase 2 reports to %s and %s", j_path, m_path)
    return j_path, m_path


def run_baseline_training(config_path: Path | str = "ml/experiments/baseline_config.yaml") -> dict[str, Any]:
    """Execute complete Phase 2 centralized baseline training and test evaluation."""
    with open(config_path, "r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    preflight = run_step0_preflight(config)

    seed = int(config["experiment"]["random_seed"])
    set_reproducible_seed(seed)
    device = str(config["experiment"]["device"])

    data_cfg = config["data"]
    model_cfg = config["model"]
    train_cfg = config["training"]
    eval_cfg = config["evaluation"]
    rep_cfg = config["reports"]

    batch_size = int(data_cfg["batch_size"])
    num_workers = int(data_cfg.get("num_workers", 0))

    # Load ONLY train.pt and val.pt during training & model selection
    logger.info("Loading train.pt and val.pt (test.pt remains isolated)...")
    train_data = torch.load(data_cfg["train_pt"], weights_only=False)
    val_data = torch.load(data_cfg["val_pt"], weights_only=False)

    X_train = train_data["X"]
    y_train = train_data["y"]
    X_val = val_data["X"]
    y_val = val_data["y"]
    feature_names = list(train_data["feature_names"])

    n_benign_train = int((y_train == 0.0).sum().item())
    n_malicious_train = int((y_train == 1.0).sum().item())
    pos_weight_val = n_benign_train / float(n_malicious_train)
    logger.info(
        "Computed training pos_weight = %d / %d = %.6f",
        n_benign_train,
        n_malicious_train,
        pos_weight_val,
    )

    n_train_samples = int(X_train.shape[0])
    n_val_samples = int(X_val.shape[0])

    dl_gen = torch.Generator()
    dl_gen.manual_seed(seed)

    train_loader = FastTensorBatchLoader(
        X_train,
        y_train,
        batch_size=batch_size,
        shuffle=True,
        generator=dl_gen,
    )
    val_loader = FastTensorBatchLoader(
        X_val,
        y_val,
        batch_size=batch_size,
        shuffle=False,
    )

    model = MLPClassifier(
        input_dim=int(model_cfg["input_dim"]),
        hidden_dims=list(model_cfg["hidden_dims"]),
        dropout_rate=float(model_cfg["dropout_rate"]),
        use_batch_norm=bool(model_cfg["use_batch_norm"]),
        activation=str(model_cfg["activation"]),
    )
    param_counts = model.get_num_parameters()
    logger.info(
        "Initialized MLPClassifier (%d -> %s -> 1) | Parameters: %d total (%d trainable)",
        model.input_dim,
        model.hidden_dims,
        param_counts["total_parameters"],
        param_counts["trainable_parameters"],
    )

    optimizer = torch.optim.Adam(
        model.parameters(),
        lr=float(train_cfg["learning_rate"]),
        weight_decay=float(train_cfg.get("weight_decay", 0.0)),
    )
    criterion = nn.BCEWithLogitsLoss(
        pos_weight=torch.tensor([pos_weight_val], dtype=torch.float32, device=device)
    )

    trainer = CentralizedTrainer(
        model=model,
        optimizer=optimizer,
        criterion=criterion,
        device=device,
        checkpoint_dir=train_cfg["checkpoint_dir"],
        checkpoint_name=train_cfg["checkpoint_name"],
        decision_threshold=float(eval_cfg["decision_threshold"]),
    )

    t_start = time.perf_counter()
    history = trainer.fit(
        train_loader=train_loader,
        val_loader=val_loader,
        epochs=int(train_cfg["epochs"]),
        patience=int(train_cfg["early_stopping"]["patience"]),
        min_delta=float(train_cfg["early_stopping"].get("min_delta", 0.0001)),
        save_best=True,
        extra_checkpoint_state={
            "pos_weight": float(pos_weight_val),
            "feature_names": feature_names,
            "random_seed": seed,
            "train_samples": n_train_samples,
            "val_samples": n_val_samples,
        },
    )
    training_duration = time.perf_counter() - t_start

    save_training_history(history, rep_cfg["history_csv"], rep_cfg["history_json"])

    best_ckpt_path = trainer.best_checkpoint_path or (
        Path(train_cfg["checkpoint_dir"]) / train_cfg["checkpoint_name"]
    )

    # Free train/val data before loading central test set
    del train_data, val_data, X_train, y_train, X_val, y_val, train_loader, val_loader

    # Evaluate selected best checkpoint strictly ONCE on isolated central test.pt
    logger.info("Evaluating best checkpoint (%s) on isolated test.pt...", best_ckpt_path)
    test_evaluation = evaluate_checkpoint(
        checkpoint_path=best_ckpt_path,
        test_pt_path=data_cfg["test_pt"],
        batch_size=batch_size,
        threshold=float(eval_cfg["decision_threshold"]),
        device=device,
    )

    report_data: dict[str, Any] = {
        "metadata": {
            "phase": config["experiment"]["phase"],
            "experiment_name": config["experiment"]["name"],
            "execution_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "config_path": str(config_path),
        },
        "preflight_verification": {
            "status": preflight["status"],
            "feature_dim": preflight["feature_dim"],
            "cross_split_overlap": preflight["cross_split_overlap"],
            "split_shapes": preflight["split_shapes"],
            "phase_1c_verified": preflight["phase_1c_verified"],
        },
        "model_architecture": {
            "architecture": "MLPClassifier",
            "input_dim": int(model_cfg["input_dim"]),
            "hidden_dims": list(model_cfg["hidden_dims"]),
            "dropout_rate": float(model_cfg["dropout_rate"]),
            "use_batch_norm": bool(model_cfg["use_batch_norm"]),
            "activation": str(model_cfg["activation"]),
            **param_counts,
        },
        "training_configuration": {
            "optimizer": "Adam",
            "learning_rate": float(train_cfg["learning_rate"]),
            "weight_decay": float(train_cfg.get("weight_decay", 0.0)),
            "batch_size": batch_size,
            "max_epochs": int(train_cfg["epochs"]),
            "early_stopping_patience": int(train_cfg["early_stopping"]["patience"]),
            "early_stopping_min_delta": float(train_cfg["early_stopping"].get("min_delta", 0.0001)),
            "loss_function": "BCEWithLogitsLoss",
            "pos_weight": round(float(pos_weight_val), 6),
            "train_benign_count": n_benign_train,
            "train_malicious_count": n_malicious_train,
            "random_seed": seed,
            "device": device,
            "dtype": "float32",
        },
        "training_summary": {
            "epochs_completed": len(history["epoch"]),
            "best_epoch": trainer.best_epoch,
            "best_val_loss": trainer.best_val_loss,
            "best_val_metrics": trainer.best_val_metrics,
            "training_duration_sec": round(float(training_duration), 2),
            "checkpoint_path": str(best_ckpt_path),
            "history_csv": rep_cfg["history_csv"],
            "history_json": rep_cfg["history_json"],
        },
        "training_history": history,
        "test_evaluation": test_evaluation,
    }

    export_baseline_reports(report_data, rep_cfg["report_json"], rep_cfg["report_md"])
    return report_data


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Phase 2 Baseline Training")
    parser.add_argument(
        "--config",
        type=str,
        default="ml/experiments/baseline_config.yaml",
        help="Path to baseline YAML configuration",
    )
    args = parser.parse_args()
    run_baseline_training(args.config)
    print("\nPhase 2 Centralized Baseline Training & Evaluation completed successfully!")


if __name__ == "__main__":
    main()
