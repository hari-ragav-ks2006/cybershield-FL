"""CyberShield FL - Federated Global Model Evaluation & Comparison Engine (Phase 3).

Evaluates the best global checkpoints (`global_best.pt`) from both the IID and
Non-IID Flower FedAvg experiments once on the isolated central test dataset
(`ml/data/processed/test.pt`), compares them against the untouched Phase 2
centralized baseline, and exports JSON & Markdown comparison reports.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from typing import Any

import yaml

from ml.evaluation.evaluate_baseline import evaluate_checkpoint

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def evaluate_federated_experiment(
    experiment_name: str,
    config_path: Path | str = "federated/config/federated_config.yaml",
) -> dict[str, Any]:
    """Evaluate a single federated experiment's global_best.pt once on test.pt."""
    with open(config_path, "r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    paths = config["paths"]
    out_dir = Path(paths[f"{experiment_name}_output_dir"])
    best_ckpt = out_dir / "global_best.pt"
    if not best_ckpt.is_file():
        raise FileNotFoundError(f"Missing global_best.pt for {experiment_name}: {best_ckpt}")

    res = evaluate_checkpoint(
        checkpoint_path=best_ckpt,
        test_pt_path=paths["test_pt"],
        batch_size=int(config["training"]["batch_size"]),
        threshold=float(config["evaluation"]["decision_threshold"]),
        device=str(config["experiment"]["device"]),
    )

    test_out_path = out_dir / "test_evaluation.json"
    with open(test_out_path, "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    logger.info("Saved %s test evaluation to %s", experiment_name.upper(), test_out_path)
    return res


def generate_comparison_reports(
    config_path: Path | str = "federated/config/federated_config.yaml",
) -> dict[str, Any]:
    """Evaluate IID & Non-IID best checkpoints on test.pt and build comparison reports."""
    with open(config_path, "r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    paths = config["paths"]
    baseline_path = Path(paths["baseline_report_json"])
    if not baseline_path.is_file():
        raise FileNotFoundError(f"Missing Phase 2 baseline report: {baseline_path}")

    with open(baseline_path, "r", encoding="utf-8") as f:
        baseline_rep = json.load(f)

    iid_summary_path = Path(paths["iid_output_dir"]) / "experiment_summary.json"
    niid_summary_path = Path(paths["non_iid_output_dir"]) / "experiment_summary.json"
    with open(iid_summary_path, "r", encoding="utf-8") as f:
        iid_summary = json.load(f)
    with open(niid_summary_path, "r", encoding="utf-8") as f:
        niid_summary = json.load(f)

    iid_test = evaluate_federated_experiment("iid", config_path)
    niid_test = evaluate_federated_experiment("non_iid", config_path)

    base_test = baseline_rep["test_evaluation"]
    base_tsum = baseline_rep["training_summary"]

    def _row(name: str, t_res: dict[str, Any], duration: float, steps_str: str) -> dict[str, Any]:
        m = t_res["metrics"]
        return {
            "model": name,
            "accuracy": m["accuracy"],
            "malicious_precision": m["malicious_precision"],
            "malicious_recall": m["malicious_recall"],
            "malicious_f1": m["malicious_f1"],
            "roc_auc": m["roc_auc"],
            "pr_auc": m["pr_auc"],
            "test_loss": t_res["test_loss"],
            "training_duration_sec": duration,
            "completed_steps": steps_str,
            "confusion_matrix": t_res["confusion_matrix"],
        }

    comparison_table = [
        _row(
            "Centralized Baseline MLP",
            base_test,
            base_tsum["training_duration_sec"],
            f"{base_tsum['epochs_completed']} epochs (best={base_tsum['best_epoch']})",
        ),
        _row(
            "Federated IID + FedAvg",
            iid_test,
            iid_summary["training_duration_sec"],
            f"{iid_summary['rounds_completed']} rounds (best={iid_summary['best_round']})",
        ),
        _row(
            "Federated Non-IID + FedAvg",
            niid_test,
            niid_summary["training_duration_sec"],
            f"{niid_summary['rounds_completed']} rounds (best={niid_summary['best_round']})",
        ),
    ]

    bm = base_test["metrics"]
    im = iid_test["metrics"]
    nm = niid_test["metrics"]

    comparison_data: dict[str, Any] = {
        "metadata": {
            "phase": "Phase 3 – Federated Learning Comparison Report",
            "execution_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "flower_strategy": "FedAvg (sample-count-weighted)",
            "decision_threshold": float(config["evaluation"]["decision_threshold"]),
            "test_samples": int(base_test["test_samples"]),
        },
        "comparison_table": comparison_table,
        "deltas": {
            "iid_vs_centralized": {
                "accuracy_diff": round(im["accuracy"] - bm["accuracy"], 6),
                "malicious_f1_diff": round(im["malicious_f1"] - bm["malicious_f1"], 6),
                "malicious_recall_diff": round(im["malicious_recall"] - bm["malicious_recall"], 6),
                "roc_auc_diff": round(im["roc_auc"] - bm["roc_auc"], 6),
                "pr_auc_diff": round(im["pr_auc"] - bm["pr_auc"], 6),
            },
            "non_iid_vs_iid": {
                "accuracy_diff": round(nm["accuracy"] - im["accuracy"], 6),
                "malicious_f1_diff": round(nm["malicious_f1"] - im["malicious_f1"], 6),
                "malicious_recall_diff": round(nm["malicious_recall"] - im["malicious_recall"], 6),
                "roc_auc_diff": round(nm["roc_auc"] - im["roc_auc"], 6),
                "pr_auc_diff": round(nm["pr_auc"] - im["pr_auc"], 6),
            },
            "non_iid_vs_centralized": {
                "accuracy_diff": round(nm["accuracy"] - bm["accuracy"], 6),
                "malicious_f1_diff": round(nm["malicious_f1"] - bm["malicious_f1"], 6),
                "malicious_recall_diff": round(nm["malicious_recall"] - bm["malicious_recall"], 6),
                "roc_auc_diff": round(nm["roc_auc"] - bm["roc_auc"], 6),
                "pr_auc_diff": round(nm["pr_auc"] - bm["pr_auc"], 6),
            },
        },
        "client_distributions": {
            "iid": iid_summary["clients"],
            "non_iid": niid_summary["clients"],
        },
        "experiments": {
            "centralized_baseline": {
                "checkpoint": base_test["checkpoint_path"],
                "best_epoch": base_tsum["best_epoch"],
                "best_val_loss": base_tsum["best_val_loss"],
                "test_evaluation": base_test,
            },
            "federated_iid": {
                "summary": iid_summary,
                "test_evaluation": iid_test,
            },
            "federated_non_iid": {
                "summary": niid_summary,
                "test_evaluation": niid_test,
            },
        },
        "privacy_and_security_limitations": [
            "Raw network traffic records remain strictly on client partitions and are never uploaded.",
            "Ordinary FedAvg transmits raw model parameter updates (weights, biases, BatchNorm running stats) to the server.",
            "Transmitted parameter updates can still leak information via gradient inversion or membership inference.",
            "Differential privacy (DP-SGD / Gaussian mechanism) is NOT yet implemented in Phase 3.",
            "Secure aggregation (cryptographic masking of updates) is NOT yet implemented in Phase 3.",
            "Poisoning-resistant / Byzantine-robust aggregation (Krum, Trimmed Mean, Median) is NOT yet implemented in Phase 3.",
        ],
    }

    j_out = Path(paths["comparison_report_json"])
    m_out = Path(paths["comparison_report_md"])
    j_out.parent.mkdir(parents=True, exist_ok=True)
    with open(j_out, "w", encoding="utf-8") as f:
        json.dump(comparison_data, f, indent=2)

    # Render Markdown comparison report
    md: list[str] = []
    md.append("# CyberShield FL – Centralized vs. Federated (IID & Non-IID) Comparison Report\n")
    md.append(f"**Execution Timestamp (UTC)**: `{comparison_data['metadata']['execution_timestamp_utc']}`  ")
    md.append(f"**Evaluation Dataset**: `ml/data/processed/test.pt` (`{base_test['test_samples']:,}` isolated samples, threshold = `{config['evaluation']['decision_threshold']}`)  ")
    md.append("**Model**: `MLPClassifier` (`48 -> 256 -> 128 -> 64 -> 1`, `54,657` parameters)\n")
    md.append("---\n")

    md.append("## 1. Master Test Performance Comparison\n")
    md.append("| Model | Accuracy | Precision (Mal) | Recall (Mal) | F1 (Mal) | ROC-AUC | PR-AUC | Test Loss | Duration (s) | Steps Completed |")
    md.append("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |")
    for r in comparison_table:
        md.append(
            f"| **{r['model']}** | {r['accuracy']:.4f} | {r['malicious_precision']:.4f} | "
            f"{r['malicious_recall']:.4f} | {r['malicious_f1']:.4f} | {r['roc_auc']:.4f} | "
            f"{r['pr_auc']:.4f} | {r['test_loss']:.4f} | {r['training_duration_sec']:.2f} | {r['completed_steps']} |"
        )
    md.append("")

    md.append("## 2. Confusion Matrices (`test.pt`)\n")
    for r in comparison_table:
        cm = r["confusion_matrix"]
        md.append(f"### {r['model']}")
        md.append(
            f"- **TN**: `{cm['true_negatives']:,}` | **FP**: `{cm['false_positives']:,}` | "
            f"**FN**: `{cm['false_negatives']:,}` | **TP**: `{cm['true_positives']:,}`"
        )
    md.append("")

    md.append("## 3. Client Data-Size & FedAvg Weight Distribution\n")
    md.append("| Client | IID Samples | IID Weight | Non-IID Samples | Non-IID Weight | Non-IID Benign % |")
    md.append("| :--- | :---: | :---: | :---: | :---: | :---: |")
    iid_total = sum(c["sample_count"] for c in iid_summary["clients"].values())
    niid_total = sum(c["sample_count"] for c in niid_summary["clients"].values())
    for k in range(1, 6):
        cid = f"client_{k}"
        ic = iid_summary["clients"][cid]
        nc = niid_summary["clients"][cid]
        nb_pct = (nc["benign_count"] / nc["sample_count"]) * 100.0
        md.append(
            f"| `{cid}` | {ic['sample_count']:,} | {ic['sample_count']/iid_total:.4f} | "
            f"{nc['sample_count']:,} | {nc['sample_count']/niid_total:.4f} | {nb_pct:.2f}% |"
        )
    md.append("")

    def _render_val_rounds(title: str, records: list[dict[str, Any]]) -> None:
        md.append(f"### {title}\n")
        md.append("| Round | Train Loss (Weighted) | Val Loss | Val Acc | Val Precision | Val Recall | Val F1 | Val ROC-AUC | Val PR-AUC |")
        md.append("| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |")
        for rec in records:
            tl = f"{rec['train_loss']:.4f}" if rec.get("train_loss") is not None else "—"
            md.append(
                f"| {rec['round']} | {tl} | {rec['val_loss']:.4f} | {rec['val_accuracy']:.4f} | "
                f"{rec['val_precision']:.4f} | {rec['val_recall']:.4f} | {rec['val_f1']:.4f} | "
                f"{rec['val_roc_auc']:.4f} | {rec['val_pr_auc']:.4f} |"
            )
        md.append("")

    md.append("## 4. Per-Round Validation Performance\n")
    _render_val_rounds("Experiment A — IID Federated Learning", iid_summary["round_history"])
    _render_val_rounds("Experiment B — Non-IID Federated Learning (Dirichlet α = 0.5)", niid_summary["round_history"])

    md.append("## 5. IID vs. Non-IID Performance Analysis & Limitations\n")
    d_iid = comparison_data["deltas"]["iid_vs_centralized"]
    d_niid = comparison_data["deltas"]["non_iid_vs_iid"]
    md.append(
        f"- **IID FedAvg vs. Centralized Baseline**: Δ Accuracy = `{d_iid['accuracy_diff']:+.4f}`, "
        f"Δ Malicious F1 = `{d_iid['malicious_f1_diff']:+.4f}`, Δ ROC-AUC = `{d_iid['roc_auc_diff']:+.4f}`."
    )
    md.append(
        f"- **Non-IID (α=0.5) vs. IID FedAvg**: Δ Accuracy = `{d_niid['accuracy_diff']:+.4f}`, "
        f"Δ Malicious F1 = `{d_niid['malicious_f1_diff']:+.4f}`, Δ ROC-AUC = `{d_niid['roc_auc_diff']:+.4f}`."
    )
    md.append("- **BatchNorm Handling**: All `float32` weights, biases, and BatchNorm `running_mean`/`running_var` buffers (20 tensors) are aggregated using sample-count-weighted FedAvg, while `int64` `num_batches_tracked` counters are excluded from parameter averaging to prevent integer truncation/corruption.\n")

    md.append("## 6. Privacy and Security Limitations\n")
    for item in comparison_data["privacy_and_security_limitations"]:
        md.append(f"- {item}")
    md.append("")

    with open(m_out, "w", encoding="utf-8") as f:
        f.write("\n".join(md))

    logger.info("Saved comparison reports to %s and %s", j_out, m_out)
    return comparison_data


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Phase 3 Federated Evaluator")
    parser.add_argument("--config", type=str, default="federated/config/federated_config.yaml")
    args = parser.parse_args()
    generate_comparison_reports(args.config)


if __name__ == "__main__":
    main()
