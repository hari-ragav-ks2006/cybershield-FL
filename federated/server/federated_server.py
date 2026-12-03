"""CyberShield FL - Flower Server & FedAvg Orchestration Engine (Phase 3).

Runs Flower's `Server`, `SimpleClientManager`, and `CyberShieldFedAvg(FedAvg)`
with central validation on `ml/data/processed/val.pt`, best/final global
checkpointing, early stopping (`patience=4`), and reproducible global initialization.
"""

from __future__ import annotations

import argparse
import csv
from datetime import datetime, timezone
import json
from logging import INFO
import logging
from pathlib import Path
import random
import time
import timeit
from typing import Any

from flwr.common import Parameters, Scalar, ndarrays_to_parameters
from flwr.common.logger import log
from flwr.server.client_manager import SimpleClientManager
from flwr.server.history import History
from flwr.server.server import Server
import numpy as np
import torch
import torch.nn as nn
import yaml

from federated.clients.pytorch_client import (
    CyberShieldFlowerClient,
    InProcessClientProxy,
    get_model_parameters,
    set_model_parameters,
)
from federated.strategies.fedavg_strategy import CyberShieldFedAvg
from ml.evaluation.metrics import compute_binary_classification_metrics
from ml.models.architectures.mlp import MLPClassifier

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


class EarlyStoppingFlowerServer(Server):
    """Flower Server subclass supporting early stopping via CyberShieldFedAvg."""

    def fit(self, num_rounds: int, timeout: float | None) -> tuple[History, float]:
        """Run FedAvg rounds using Flower's Server engine with early stopping."""
        history = History()

        log(INFO, "[INIT]")
        self.parameters = self._get_initial_parameters(server_round=0, timeout=timeout)
        log(INFO, "Starting evaluation of initial global parameters")
        res = self.strategy.evaluate(0, parameters=self.parameters)
        if res is not None:
            log(INFO, "initial parameters (loss, other metrics): %s, %s", res[0], res[1])
            history.add_loss_centralized(server_round=0, loss=res[0])
            history.add_metrics_centralized(server_round=0, metrics=res[1])

        start_time = timeit.default_timer()

        for current_round in range(1, num_rounds + 1):
            log(INFO, "")
            log(INFO, "[ROUND %s]", current_round)
            res_fit = self.fit_round(server_round=current_round, timeout=timeout)
            if res_fit is not None:
                parameters_prime, fit_metrics, _ = res_fit
                if parameters_prime:
                    self.parameters = parameters_prime
                history.add_metrics_distributed_fit(
                    server_round=current_round, metrics=fit_metrics
                )

            res_cen = self.strategy.evaluate(current_round, parameters=self.parameters)
            if res_cen is not None:
                loss_cen, metrics_cen = res_cen
                log(
                    INFO,
                    "fit progress: (%s, %s, %s, %s)",
                    current_round,
                    loss_cen,
                    metrics_cen,
                    timeit.default_timer() - start_time,
                )
                history.add_loss_centralized(server_round=current_round, loss=loss_cen)
                history.add_metrics_centralized(server_round=current_round, metrics=metrics_cen)

            res_fed = self.evaluate_round(server_round=current_round, timeout=timeout)
            if res_fed is not None:
                loss_fed, evaluate_metrics_fed, _ = res_fed
                if loss_fed is not None:
                    history.add_loss_distributed(server_round=current_round, loss=loss_fed)
                    history.add_metrics_distributed(
                        server_round=current_round, metrics=evaluate_metrics_fed
                    )

            if getattr(self.strategy, "should_stop", False):
                log(INFO, "Early stopping requested by strategy after round %s.", current_round)
                break

        elapsed = timeit.default_timer() - start_time
        return history, elapsed


def build_initial_global_model(config: dict[str, Any]) -> MLPClassifier:
    """Create deterministic initial global MLP so IID and Non-IID start identically."""
    seed = int(config["experiment"]["random_seed"])
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)

    mcfg = config["model"]
    return MLPClassifier(
        input_dim=int(mcfg["input_dim"]),
        hidden_dims=list(mcfg["hidden_dims"]),
        dropout_rate=float(mcfg["dropout_rate"]),
        use_batch_norm=bool(mcfg["use_batch_norm"]),
        activation=str(mcfg["activation"]),
    )


def make_central_evaluate_fn(
    val_pt_path: Path | str,
    model_cfg: dict[str, Any],
    pos_weight: float,
    batch_size: int = 2048,
    threshold: float = 0.5,
    device: str = "cpu",
):
    """Build server-side validation evaluate_fn over val.pt (never shared with clients)."""
    dev = torch.device(device)
    val_data = torch.load(val_pt_path, weights_only=False)
    X_val: torch.Tensor = val_data["X"].to(dtype=torch.float32).contiguous()
    y_val: torch.Tensor = val_data["y"].to(dtype=torch.float32).contiguous()
    if y_val.ndim == 1:
        y_val = y_val.unsqueeze(1)
    val_features = list(val_data["feature_names"])
    del val_data

    eval_model = MLPClassifier(
        input_dim=int(model_cfg["input_dim"]),
        hidden_dims=list(model_cfg["hidden_dims"]),
        dropout_rate=float(model_cfg["dropout_rate"]),
        use_batch_norm=bool(model_cfg["use_batch_norm"]),
        activation=str(model_cfg["activation"]),
    ).to(dev)
    criterion = nn.BCEWithLogitsLoss(
        pos_weight=torch.tensor([float(pos_weight)], dtype=torch.float32, device=dev)
    )

    n_val = int(X_val.shape[0])

    def evaluate_fn(
        server_round: int, parameters: list[np.ndarray], config_dict: dict[str, Scalar]
    ) -> tuple[float, dict[str, Scalar]]:
        set_model_parameters(eval_model, parameters)
        eval_model.eval()

        running_loss = 0.0
        prob_chunks: list[np.ndarray] = []
        target_chunks: list[np.ndarray] = []

        with torch.no_grad():
            for start in range(0, n_val, batch_size):
                end = min(start + batch_size, n_val)
                bx = X_val[start:end].to(dev)
                by = y_val[start:end].to(dev)
                logits = eval_model(bx)
                loss = criterion(logits, by)
                probs = torch.sigmoid(logits)

                running_loss += float(loss.item()) * int(bx.size(0))
                prob_chunks.append(probs.cpu().numpy().ravel())
                target_chunks.append(by.cpu().numpy().ravel())

        val_loss = running_loss / n_val if n_val > 0 else 0.0
        y_probs = np.concatenate(prob_chunks)
        y_true = np.concatenate(target_chunks).astype(int)
        metrics = compute_binary_classification_metrics(
            y_true=y_true, y_pred_probs=y_probs, threshold=threshold
        )
        return float(val_loss), metrics

    return evaluate_fn, val_features, n_val


def run_federated_experiment(
    experiment_name: str,
    config_path: Path | str = "federated/config/federated_config.yaml",
) -> dict[str, Any]:
    """Execute an independent 5-client Flower FedAvg experiment ('iid' or 'non_iid')."""
    if experiment_name not in ("iid", "non_iid"):
        raise ValueError(f"Unsupported experiment_name '{experiment_name}'; use 'iid' or 'non_iid'.")

    with open(config_path, "r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    paths = config["paths"]
    splits_dir = Path(paths[f"{experiment_name}_splits_dir"])
    out_dir = Path(paths[f"{experiment_name}_output_dir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    fed_cfg = config["federated"]
    es_cfg = config["early_stopping"]
    model_cfg = config["model"]
    train_cfg = config["training"]
    eval_cfg = config["evaluation"]
    seed = int(config["experiment"]["random_seed"])
    device = str(config["experiment"]["device"])
    num_clients = int(fed_cfg["num_clients"])
    num_rounds = int(fed_cfg["num_rounds"])
    local_epochs = int(fed_cfg["local_epochs"])
    batch_size = int(train_cfg["batch_size"])
    pos_weight = float(train_cfg["pos_weight"])

    # Verify all 5 client files exist
    for k in range(1, num_clients + 1):
        cp = splits_dir / f"client_{k}.pt"
        if not cp.is_file():
            raise FileNotFoundError(f"Missing client partition: {cp}")

    logger.info("=== Starting Federated Experiment: %s ===", experiment_name.upper())

    # Server-side validation evaluate_fn over val.pt
    evaluate_fn, val_features, n_val = make_central_evaluate_fn(
        val_pt_path=paths["val_pt"],
        model_cfg=model_cfg,
        pos_weight=pos_weight,
        batch_size=batch_size,
        threshold=float(eval_cfg["decision_threshold"]),
        device=device,
    )

    # Verify feature names manifest consistency
    with open(Path(paths["artifacts_dir"]) / "feature_names.json", "r", encoding="utf-8") as f:
        expected_features = json.load(f)["feature_names"]
    if val_features != expected_features:
        raise RuntimeError("val.pt feature_names mismatch against feature_names.json")

    # Deterministic initial global parameters (identical across IID and Non-IID)
    init_model = build_initial_global_model(config)
    initial_ndarrays = get_model_parameters(init_model)
    initial_parameters: Parameters = ndarrays_to_parameters(initial_ndarrays)
    param_counts = init_model.get_num_parameters()

    # Build Flower SimpleClientManager and register 5 independent clients
    client_manager = SimpleClientManager()
    client_summaries: dict[str, dict[str, Any]] = {}
    for k in range(1, num_clients + 1):
        cid = f"client_{k}"
        client = CyberShieldFlowerClient(
            client_id=cid,
            partition_path=splits_dir / f"{cid}.pt",
            model_config=model_cfg,
            training_config={**train_cfg, "local_epochs": local_epochs},
            random_seed=seed,
            device=device,
        )
        if client.feature_names != expected_features:
            raise RuntimeError(f"{cid} feature_names mismatch against manifest!")

        proxy = InProcessClientProxy(cid=cid, numpy_client=client)
        assert client_manager.register(proxy), f"Failed to register {cid}"
        client_summaries[cid] = {
            "sample_count": client.num_examples,
            "benign_count": client.n_benign,
            "malicious_count": client.n_malicious,
        }

    def on_fit_config_fn(server_round: int) -> dict[str, Scalar]:
        return {
            "server_round": int(server_round),
            "local_epochs": local_epochs,
            "batch_size": batch_size,
            "learning_rate": float(train_cfg["learning_rate"]),
        }

    strategy = CyberShieldFedAvg(
        model_template=build_initial_global_model(config),
        feature_names=expected_features,
        pos_weight=pos_weight,
        output_dir=out_dir,
        patience=int(es_cfg["patience"]) if es_cfg.get("enabled", True) else num_rounds + 1,
        min_delta=float(es_cfg.get("min_delta", 0.0001)),
        extra_metadata={"experiment": experiment_name, "random_seed": seed},
        fraction_fit=float(fed_cfg["fraction_fit"]),
        fraction_evaluate=float(fed_cfg["fraction_evaluate"]),
        min_fit_clients=int(fed_cfg["min_fit_clients"]),
        min_evaluate_clients=int(fed_cfg["min_evaluate_clients"]),
        min_available_clients=int(fed_cfg["min_available_clients"]),
        accept_failures=bool(fed_cfg["accept_failures"]),
        inplace=bool(fed_cfg.get("inplace_aggregation", False)),
        evaluate_fn=evaluate_fn,
        on_fit_config_fn=on_fit_config_fn,
        initial_parameters=initial_parameters,
    )

    server = EarlyStoppingFlowerServer(client_manager=client_manager, strategy=strategy)
    server.set_max_workers(int(fed_cfg.get("max_workers", 1)))

    t_start = time.perf_counter()
    _, fl_elapsed = server.fit(num_rounds=num_rounds, timeout=None)
    total_elapsed = time.perf_counter() - t_start

    # Save round histories (CSV and JSON)
    completed_rounds = max((r["round"] for r in strategy.round_records), default=0)
    history_json_path = out_dir / "round_history.json"
    history_csv_path = out_dir / "round_history.csv"

    with open(history_json_path, "w", encoding="utf-8") as f:
        json.dump(strategy.round_records, f, indent=2)

    csv_cols = [
        "round",
        "train_loss",
        "participating_clients",
        "total_train_examples",
        "val_loss",
        "val_accuracy",
        "val_precision",
        "val_recall",
        "val_f1",
        "val_roc_auc",
        "val_pr_auc",
    ]
    with open(history_csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=csv_cols)
        writer.writeheader()
        for row in strategy.round_records:
            writer.writerow({c: row.get(c) for c in csv_cols})

    # Clean up client proxies & memory before returning
    del client_manager, server

    summary: dict[str, Any] = {
        "experiment": experiment_name,
        "execution_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "framework": f"Flower (flwr) + FedAvg",
        "config": config,
        "model_parameters": param_counts,
        "validation_samples": n_val,
        "clients": client_summaries,
        "rounds_configured": num_rounds,
        "rounds_completed": completed_rounds,
        "early_stopping_triggered": bool(strategy.should_stop),
        "best_round": strategy.best_round,
        "best_val_loss": strategy.best_val_loss,
        "best_val_metrics": strategy.best_val_metrics,
        "training_duration_sec": round(float(total_elapsed), 2),
        "flower_fit_elapsed_sec": round(float(fl_elapsed), 2),
        "checkpoints": {
            "best": str(strategy.best_checkpoint_path),
            "final": str(strategy.final_checkpoint_path),
        },
        "round_history": strategy.round_records,
    }

    summary_path = out_dir / "experiment_summary.json"
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    logger.info(
        "[%s] Complete: rounds=%d/%d | best_round=%d | best_val_loss=%.6f | duration=%.2fs",
        experiment_name.upper(),
        completed_rounds,
        num_rounds,
        strategy.best_round,
        strategy.best_val_loss,
        total_elapsed,
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Phase 3 Flower Server")
    parser.add_argument("--experiment", type=str, choices=["iid", "non_iid"], required=True)
    parser.add_argument("--config", type=str, default="federated/config/federated_config.yaml")
    args = parser.parse_args()
    run_federated_experiment(args.experiment, args.config)


if __name__ == "__main__":
    main()
