"""CyberShield FL - Federated Training Orchestrator (Phase 3).

Runs Experiment A (IID) and Experiment B (Non-IID) independently from identical
initial weights using Flower + FedAvg, then evaluates each best global checkpoint
on the isolated central test set and produces the Phase 3 comparison reports.
"""

from __future__ import annotations

import argparse
import gc
import json
import logging
from pathlib import Path
from typing import Any

import yaml

from federated.server.federated_server import run_federated_experiment
from ml.evaluation.evaluate_federated import generate_comparison_reports

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def run_all_phase3_experiments(
    config_path: Path | str = "federated/config/federated_config.yaml",
) -> dict[str, Any]:
    """Execute preflight verification, IID FedAvg, Non-IID FedAvg, and test comparison."""
    with open(config_path, "r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    paths = config["paths"]
    for req in (
        paths["val_pt"],
        paths["test_pt"],
        paths["baseline_report_json"],
        Path(paths["artifacts_dir"]) / "feature_names.json",
    ):
        if not Path(req).is_file():
            raise FileNotFoundError(f"Phase 3 preflight missing required file: {req}")

    # 1. Independent Experiment A: IID
    iid_summary = run_federated_experiment("iid", config_path=config_path)
    gc.collect()

    # 2. Independent Experiment B: Non-IID (Dirichlet alpha=0.5)
    non_iid_summary = run_federated_experiment("non_iid", config_path=config_path)
    gc.collect()

    # 3. Isolated central test evaluation & comparison reports
    comparison = generate_comparison_reports(config_path=config_path)
    return {
        "iid": iid_summary,
        "non_iid": non_iid_summary,
        "comparison": comparison,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Phase 3 Orchestrator")
    parser.add_argument("--config", type=str, default="federated/config/federated_config.yaml")
    args = parser.parse_args()
    run_all_phase3_experiments(args.config)
    print("\nPhase 3 Federated Learning Experiments & Comparison Reports completed successfully!")


if __name__ == "__main__":
    main()
