"""CyberShield FL - Flower FedAvg Strategy Extension (Phase 3).

Subclasses `flwr.server.strategy.FedAvg` without altering Flower's core
sample-count-weighted aggregation algorithm (`super().aggregate_fit`).
Adds:
1. Per-round client participation and weight-fraction logging.
2. Best-validation checkpoint saving (`global_best.pt`) and final checkpoint (`global_final.pt`).
3. Early-stopping tracking based on centralized validation loss.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Callable

from flwr.common import FitRes, NDArrays, Parameters, Scalar, parameters_to_ndarrays
from flwr.server.client_proxy import ClientProxy
from flwr.server.strategy import FedAvg

from federated.clients.pytorch_client import set_model_parameters
from ml.models.architectures.mlp import MLPClassifier

logger = logging.getLogger(__name__)


def weighted_fit_metrics_aggregation(
    metrics: list[tuple[int, dict[str, Scalar]]],
) -> dict[str, Scalar]:
    """Compute sample-count-weighted average of local client training losses."""
    total_examples = sum(num_examples for num_examples, _ in metrics)
    if total_examples <= 0:
        return {}
    weighted_loss = sum(
        num_examples * float(m.get("train_loss", 0.0)) for num_examples, m in metrics
    ) / float(total_examples)
    return {
        "train_loss": round(float(weighted_loss), 6),
        "total_train_examples": int(total_examples),
    }


class CyberShieldFedAvg(FedAvg):
    """Flower FedAvg subclass adding checkpoint persistence and early stopping."""

    def __init__(
        self,
        *,
        model_template: MLPClassifier,
        feature_names: list[str],
        pos_weight: float,
        output_dir: Path | str,
        patience: int = 4,
        min_delta: float = 0.0001,
        extra_metadata: dict[str, Any] | None = None,
        **fedavg_kwargs: Any,
    ) -> None:
        super().__init__(
            fit_metrics_aggregation_fn=weighted_fit_metrics_aggregation,
            **fedavg_kwargs,
        )
        self.model_template = model_template
        self.feature_names = list(feature_names)
        self.pos_weight = float(pos_weight)
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.patience = int(patience)
        self.min_delta = float(min_delta)
        self.extra_metadata = dict(extra_metadata or {})

        self.best_checkpoint_path = self.output_dir / "global_best.pt"
        self.final_checkpoint_path = self.output_dir / "global_final.pt"

        self.best_val_loss: float = float("inf")
        self.best_round: int = 0
        self.best_val_metrics: dict[str, Any] = {}
        self.patience_counter: int = 0
        self.should_stop: bool = False

        self.latest_parameters: Parameters | None = None
        self.round_records: list[dict[str, Any]] = []
        self._round_fit_logs: dict[int, dict[str, Any]] = {}

    def aggregate_fit(
        self,
        server_round: int,
        results: list[tuple[ClientProxy, FitRes]],
        failures: list[tuple[ClientProxy, FitRes] | BaseException],
    ) -> tuple[Parameters | None, dict[str, Scalar]]:
        """Delegate parameter aggregation to Flower FedAvg and record client weights."""
        if failures and not self.accept_failures:
            raise RuntimeError(f"Round {server_round} encountered {len(failures)} client failures.")

        total_examples = sum(fit_res.num_examples for _, fit_res in results)
        client_details: list[dict[str, Any]] = []
        for proxy, fit_res in sorted(results, key=lambda item: item[0].cid):
            n_k = int(fit_res.num_examples)
            weight_k = n_k / float(total_examples) if total_examples > 0 else 0.0
            client_details.append(
                {
                    "cid": proxy.cid,
                    "client_id": str(fit_res.metrics.get("client_id", proxy.cid)),
                    "num_examples": n_k,
                    "aggregation_weight": round(weight_k, 6),
                    "local_train_loss": float(fit_res.metrics.get("train_loss", 0.0)),
                }
            )

        # Call Flower's actual FedAvg aggregation
        aggregated_params, metrics_agg = super().aggregate_fit(server_round, results, failures)
        self.latest_parameters = aggregated_params

        self._round_fit_logs[server_round] = {
            "round": server_round,
            "participating_clients": len(results),
            "total_examples": int(total_examples),
            "weighted_train_loss": float(metrics_agg.get("train_loss", 0.0)),
            "clients": client_details,
        }
        return aggregated_params, metrics_agg

    def _save_global_checkpoint(
        self,
        filepath: Path,
        parameters: Parameters,
        server_round: int,
        metrics: dict[str, float],
    ) -> None:
        """Persist aggregated global Flower parameters as an MLPClassifier checkpoint."""
        ndarrays: NDArrays = parameters_to_ndarrays(parameters)
        set_model_parameters(self.model_template, ndarrays)
        self.model_template.save_checkpoint(
            filepath=filepath,
            optimizer=None,
            epoch=server_round,
            metrics=metrics,
            extra_state={
                "server_round": server_round,
                "pos_weight": self.pos_weight,
                "feature_names": self.feature_names,
                **self.extra_metadata,
            },
        )

    def evaluate(
        self, server_round: int, parameters: Parameters
    ) -> tuple[float, dict[str, Scalar]] | None:
        """Run centralized validation via evaluate_fn and manage checkpoints/early stopping."""
        res = super().evaluate(server_round, parameters)
        if res is None:
            return None

        val_loss, val_metrics_raw = res
        val_metrics = {str(k): float(v) for k, v in val_metrics_raw.items()}

        if server_round > 0:
            # Always update final checkpoint for the most recent completed FL round
            self._save_global_checkpoint(
                self.final_checkpoint_path, parameters, server_round, val_metrics
            )

            if val_loss < (self.best_val_loss - self.min_delta):
                self.best_val_loss = round(float(val_loss), 6)
                self.best_round = int(server_round)
                self.best_val_metrics = dict(val_metrics)
                self.patience_counter = 0
                self._save_global_checkpoint(
                    self.best_checkpoint_path, parameters, server_round, val_metrics
                )
            else:
                self.patience_counter += 1
                if self.patience_counter >= self.patience:
                    self.should_stop = True
                    logger.info(
                        "Early stopping triggered at round %d (best_round=%d, best_val_loss=%.6f)",
                        server_round,
                        self.best_round,
                        self.best_val_loss,
                    )

        fit_info = self._round_fit_logs.get(server_round, {})
        self.round_records.append(
            {
                "round": int(server_round),
                "train_loss": fit_info.get("weighted_train_loss"),
                "participating_clients": fit_info.get("participating_clients", 0),
                "total_train_examples": fit_info.get("total_examples", 0),
                "val_loss": round(float(val_loss), 6),
                "val_accuracy": val_metrics.get("accuracy"),
                "val_precision": val_metrics.get("precision"),
                "val_recall": val_metrics.get("recall"),
                "val_f1": val_metrics.get("f1_score"),
                "val_roc_auc": val_metrics.get("roc_auc"),
                "val_pr_auc": val_metrics.get("pr_auc"),
                "clients": fit_info.get("clients", []),
            }
        )

        return float(val_loss), val_metrics_raw
