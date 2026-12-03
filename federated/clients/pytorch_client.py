"""CyberShield FL - Flower PyTorch Client & Parameter Serialization (Phase 3).

Implements:
1. Consistent BatchNorm-aware parameter serialization/deserialization:
   - Floating-point weights, biases, and BatchNorm running_mean/running_var (20 tensors)
     are serialized as float32 NDArrays and aggregated via Flower FedAvg.
   - Integer buffers (`num_batches_tracked`, torch.int64) are excluded from FedAvg
     serialization so integer counters are never corrupted by floating-point averaging.
2. `CyberShieldFlowerClient(flwr.client.NumPyClient)`:
   - Loads ONLY its assigned local training partition (`client_k.pt`).
   - Never accesses `val.pt`, `test.pt`, or `Attack_type` during training.
   - Trains locally using vectorized mini-batches and returns updated weights + `n_k`.
3. `InProcessClientProxy(flwr.server.client_proxy.ClientProxy)`:
   - Bridges Flower's `Server` and `SimpleClientManager` directly to `NumPyClient.to_client()`
     in-process without requiring Ray on Windows CPU.
"""

from __future__ import annotations

import logging
import math
from pathlib import Path
import random
from typing import Any

import flwr as fl
from flwr.common import (
    Code,
    DisconnectRes,
    EvaluateIns,
    EvaluateRes,
    FitIns,
    FitRes,
    GetParametersIns,
    GetParametersRes,
    GetPropertiesIns,
    GetPropertiesRes,
    NDArrays,
    ReconnectIns,
    Scalar,
    Status,
    ndarrays_to_parameters,
    parameters_to_ndarrays,
)
from flwr.server.client_proxy import ClientProxy
import numpy as np
import torch
import torch.nn as nn

from ml.models.architectures.mlp import MLPClassifier

logger = logging.getLogger(__name__)


def get_federated_state_keys(model: nn.Module) -> list[str]:
    """Return ordered state_dict keys eligible for FedAvg (excludes int64 buffers)."""
    keys: list[str] = []
    for k, tensor in model.state_dict().items():
        if k.endswith("num_batches_tracked") or not tensor.is_floating_point():
            continue
        keys.append(k)
    return keys


def get_model_parameters(model: nn.Module) -> NDArrays:
    """Serialize all floating-point parameters and BatchNorm running stats as float32 NDArrays."""
    state = model.state_dict()
    keys = get_federated_state_keys(model)
    return [state[k].detach().cpu().numpy().astype(np.float32, copy=True) for k in keys]


def set_model_parameters(model: nn.Module, parameters: NDArrays) -> None:
    """Load serialized float32 NDArrays into floating-point state_dict entries cleanly."""
    keys = get_federated_state_keys(model)
    if len(parameters) != len(keys):
        raise ValueError(
            f"Parameter count mismatch: expected {len(keys)} floating-point tensors, got {len(parameters)}"
        )

    current_state = model.state_dict()
    for k, arr in zip(keys, parameters):
        target_tensor = current_state[k]
        new_tensor = torch.as_tensor(np.asarray(arr, dtype=np.float32), dtype=target_tensor.dtype)
        if tuple(new_tensor.shape) != tuple(target_tensor.shape):
            raise ValueError(
                f"Shape mismatch for '{k}': expected {tuple(target_tensor.shape)}, got {tuple(new_tensor.shape)}"
            )
        target_tensor.copy_(new_tensor)


class CyberShieldFlowerClient(fl.client.NumPyClient):
    """Flower NumPyClient operating strictly on a single organization's local partition."""

    def __init__(
        self,
        client_id: str,
        partition_path: Path | str,
        model_config: dict[str, Any],
        training_config: dict[str, Any],
        random_seed: int = 42,
        device: str = "cpu",
    ) -> None:
        self.client_id = client_id
        self.partition_path = Path(partition_path)
        if not self.partition_path.is_file():
            raise FileNotFoundError(f"Client partition not found: {self.partition_path}")

        self.model_config = dict(model_config)
        self.training_config = dict(training_config)
        self.random_seed = int(random_seed)
        self.device = torch.device(device)

        # Load ONLY this client's local training partition; never touch val.pt, test.pt, or Attack_type
        data = torch.load(self.partition_path, weights_only=False)
        self.X_train: torch.Tensor = data["X"].to(dtype=torch.float32).contiguous()
        self.y_train: torch.Tensor = data["y"].to(dtype=torch.float32).contiguous()
        self.feature_names: list[str] = list(data["feature_names"])
        del data

        expected_dim = int(self.model_config["input_dim"])
        if self.X_train.ndim != 2 or self.X_train.shape[1] != expected_dim:
            raise ValueError(
                f"{self.client_id} feature dim mismatch: {tuple(self.X_train.shape)} vs {expected_dim}"
            )
        if self.y_train.ndim == 1:
            self.y_train = self.y_train.unsqueeze(1)
        if not set(torch.unique(self.y_train).tolist()).issubset({0.0, 1.0}):
            raise ValueError(f"{self.client_id} contains invalid binary labels")

        self.num_examples = int(self.X_train.shape[0])
        self.n_benign = int((self.y_train == 0.0).sum().item())
        self.n_malicious = int((self.y_train == 1.0).sum().item())

        self.model = MLPClassifier(
            input_dim=expected_dim,
            hidden_dims=list(self.model_config["hidden_dims"]),
            dropout_rate=float(self.model_config["dropout_rate"]),
            use_batch_norm=bool(self.model_config["use_batch_norm"]),
            activation=str(self.model_config["activation"]),
        ).to(self.device)

        pos_weight = float(self.training_config["pos_weight"])
        self.criterion = nn.BCEWithLogitsLoss(
            pos_weight=torch.tensor([pos_weight], dtype=torch.float32, device=self.device)
        )

    def get_parameters(self, config: dict[str, Scalar]) -> NDArrays:
        """Return floating-point parameters and BatchNorm running statistics."""
        return get_model_parameters(self.model)

    def fit(
        self, parameters: NDArrays, config: dict[str, Scalar]
    ) -> tuple[NDArrays, int, dict[str, Scalar]]:
        """Train local MLP on client's private partition and return updated parameters."""
        set_model_parameters(self.model, parameters)

        server_round = int(config.get("server_round", 1))
        local_epochs = int(config.get("local_epochs", self.training_config.get("local_epochs", 1)))
        batch_size = int(config.get("batch_size", self.training_config.get("batch_size", 2048)))
        lr = float(config.get("learning_rate", self.training_config.get("learning_rate", 0.001)))
        weight_decay = float(self.training_config.get("weight_decay", 0.0))

        # Deterministic per-(seed, client, round) mini-batch shuffling
        client_num = int("".join(ch for ch in self.client_id if ch.isdigit()) or "0")
        round_seed = self.random_seed + server_round * 100 + client_num
        gen = torch.Generator()
        gen.manual_seed(round_seed)
        random.seed(round_seed)
        np.random.seed(round_seed)
        torch.manual_seed(round_seed)

        optimizer = torch.optim.Adam(self.model.parameters(), lr=lr, weight_decay=weight_decay)

        self.model.train()
        total_loss = 0.0
        total_seen = 0

        for _ in range(local_epochs):
            perm = torch.randperm(self.num_examples, generator=gen)
            epoch_loss = 0.0
            epoch_seen = 0

            for start in range(0, self.num_examples, batch_size):
                idx = perm[start : start + batch_size]
                bx = self.X_train[idx].to(self.device)
                by = self.y_train[idx].to(self.device)

                # Guard against size-1 final batch breaking BatchNorm1d during training
                if bx.size(0) < 2 and bool(self.model_config.get("use_batch_norm", True)):
                    continue

                optimizer.zero_grad()
                logits = self.model(bx)
                loss = self.criterion(logits, by)
                if not torch.isfinite(loss):
                    raise RuntimeError(
                        f"Non-finite local loss on {self.client_id} round {server_round}: {loss.item()}"
                    )
                loss.backward()
                optimizer.step()

                bs = int(bx.size(0))
                epoch_loss += float(loss.item()) * bs
                epoch_seen += bs

            total_loss += epoch_loss
            total_seen += epoch_seen

        avg_loss = total_loss / total_seen if total_seen > 0 else 0.0
        if not math.isfinite(avg_loss):
            raise RuntimeError(f"Non-finite average training loss on {self.client_id}: {avg_loss}")

        updated_params = get_model_parameters(self.model)
        metrics: dict[str, Scalar] = {
            "client_id": self.client_id,
            "train_loss": round(float(avg_loss), 6),
            "benign_count": self.n_benign,
            "malicious_count": self.n_malicious,
        }
        return updated_params, self.num_examples, metrics

    def evaluate(
        self, parameters: NDArrays, config: dict[str, Scalar]
    ) -> tuple[float, int, dict[str, Scalar]]:
        """Evaluate global model parameters on client's own local partition only."""
        set_model_parameters(self.model, parameters)
        batch_size = int(config.get("batch_size", self.training_config.get("batch_size", 2048)))

        self.model.eval()
        running_loss = 0.0
        with torch.no_grad():
            for start in range(0, self.num_examples, batch_size):
                end = min(start + batch_size, self.num_examples)
                bx = self.X_train[start:end].to(self.device)
                by = self.y_train[start:end].to(self.device)
                logits = self.model(bx)
                loss = self.criterion(logits, by)
                running_loss += float(loss.item()) * int(bx.size(0))

        avg_loss = running_loss / self.num_examples if self.num_examples > 0 else 0.0
        return float(avg_loss), self.num_examples, {"client_id": self.client_id}


class InProcessClientProxy(ClientProxy):
    """Flower ClientProxy wrapping a local Flower Client without requiring Ray/gRPC."""

    def __init__(self, cid: str, numpy_client: fl.client.NumPyClient) -> None:
        super().__init__(cid=cid)
        self._client = numpy_client.to_client()

    def get_properties(
        self, ins: GetPropertiesIns, timeout: float | None, group_id: int | None
    ) -> GetPropertiesRes:
        return self._client.get_properties(ins)

    def get_parameters(
        self, ins: GetParametersIns, timeout: float | None, group_id: int | None
    ) -> GetParametersRes:
        return self._client.get_parameters(ins)

    def fit(self, ins: FitIns, timeout: float | None, group_id: int | None) -> FitRes:
        return self._client.fit(ins)

    def evaluate(
        self, ins: EvaluateIns, timeout: float | None, group_id: int | None
    ) -> EvaluateRes:
        return self._client.evaluate(ins)

    def reconnect(
        self, ins: ReconnectIns, timeout: float | None, group_id: int | None
    ) -> DisconnectRes:
        return DisconnectRes(reason="in-process session completed")


def verify_parameters_equal(params_a: NDArrays, params_b: NDArrays) -> bool:
    """Utility verifying two NDArray parameter lists are identical."""
    if len(params_a) != len(params_b):
        return False
    return all(np.array_equal(a, b) for a, b in zip(params_a, params_b))
