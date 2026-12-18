"""CyberShield FL - Configurable PyTorch Multi-Layer Perceptron (MLP) Classifier.

Designed for tabular network intrusion detection on Edge-IIoTset.
Supports configurable input dimensions, variable hidden layer topologies,
dropout regularization, batch normalization, and binary classification logits.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Sequence

import torch
import torch.nn as nn

logger = logging.getLogger(__name__)


class MLPClassifier(nn.Module):
    """Configurable Multi-Layer Perceptron for Binary Intrusion Detection.

    Attributes:
        input_dim: Number of input features extracted from tabular network flow.
        hidden_dims: Dimensions of successive hidden dense layers.
        dropout_rate: Probability of dropout regularization between dense layers.
        use_batch_norm: Whether to apply 1D Batch Normalization after linear layers.
        activation: Non-linear activation function name ('relu', 'leaky_relu', 'gelu').
    """

    def __init__(
        self,
        input_dim: int,
        hidden_dims: Sequence[int] = (128, 64, 32),
        dropout_rate: float = 0.2,
        use_batch_norm: bool = True,
        activation: str = "relu",
    ) -> None:
        super().__init__()
        self.input_dim = input_dim
        self.hidden_dims = list(hidden_dims)
        self.dropout_rate = dropout_rate
        self.use_batch_norm = use_batch_norm
        self.activation_name = activation.lower()

        # Build feed-forward network layers
        layers: list[nn.Module] = []
        prev_dim = input_dim

        for dim in self.hidden_dims:
            layers.append(nn.Linear(prev_dim, dim))
            if self.use_batch_norm:
                layers.append(nn.BatchNorm1d(dim))

            if self.activation_name == "relu":
                layers.append(nn.ReLU())
            elif self.activation_name == "leaky_relu":
                layers.append(nn.LeakyReLU(negative_slope=0.01))
            elif self.activation_name == "gelu":
                layers.append(nn.GELU())
            else:
                raise ValueError(
                    f"Unsupported activation '{activation}'. Choose 'relu', 'leaky_relu', or 'gelu'."
                )

            if self.dropout_rate > 0.0:
                layers.append(nn.Dropout(p=self.dropout_rate))

            prev_dim = dim

        # Binary classification output layer (1 logit unit)
        layers.append(nn.Linear(prev_dim, 1))
        self.network = nn.Sequential(*layers)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """Compute forward pass and return raw binary logits.

        Args:
            x: Input tensor of shape (batch_size, input_dim).

        Returns:
            Logits tensor of shape (batch_size, 1).
        """
        return self.network(x)

    def predict_proba(self, x: torch.Tensor) -> torch.Tensor:
        """Compute predicted probabilities for class 1 (Malicious / Attack).

        Applies standard sigmoid activation to logits.

        Args:
            x: Input tensor of shape (batch_size, input_dim).

        Returns:
            Probabilities tensor of shape (batch_size, 1) in [0.0, 1.0].
        """
        self.eval()
        with torch.no_grad():
            logits = self.forward(x)
            return torch.sigmoid(logits)

    def predict(self, x: torch.Tensor, threshold: float = 0.5) -> torch.Tensor:
        """Predict discrete binary class labels (0: Benign, 1: Attack).

        Args:
            x: Input tensor of shape (batch_size, input_dim).
            threshold: Probability decision threshold.

        Returns:
            Binary long tensor of shape (batch_size, 1) containing {0, 1}.
        """
        probs = self.predict_proba(x)
        return (probs >= threshold).long()

    def get_num_parameters(self) -> dict[str, int]:
        """Return total and trainable parameter counts."""
        total = sum(p.numel() for p in self.parameters())
        trainable = sum(p.numel() for p in self.parameters() if p.requires_grad)
        return {"total_parameters": total, "trainable_parameters": trainable}

    def save_checkpoint(
        self,
        filepath: str | Path,
        optimizer: torch.optim.Optimizer | None = None,
        epoch: int | None = None,
        metrics: dict[str, float] | None = None,
        extra_state: dict[str, Any] | None = None,
    ) -> Path:
        """Save model state dictionary and metadata to disk.

        Args:
            filepath: Destination file path (e.g. 'checkpoint_epoch_10.pt').
            optimizer: Optional PyTorch optimizer to save state dict.
            epoch: Optional training epoch number.
            metrics: Optional dictionary of evaluation metrics (e.g. val_loss, val_f1).
            extra_state: Optional dictionary with custom metadata.

        Returns:
            Resolved Path object where the checkpoint was written.
        """
        dest_path = Path(filepath)
        dest_path.parent.mkdir(parents=True, exist_ok=True)

        payload: dict[str, Any] = {
            "model_architecture": "MLPClassifier",
            "model_config": {
                "input_dim": self.input_dim,
                "hidden_dims": self.hidden_dims,
                "dropout_rate": self.dropout_rate,
                "use_batch_norm": self.use_batch_norm,
                "activation": self.activation_name,
            },
            "model_state_dict": self.state_dict(),
            "epoch": epoch,
            "metrics": metrics or {},
            "extra_state": extra_state or {},
        }

        if optimizer is not None:
            payload["optimizer_state_dict"] = optimizer.state_dict()

        torch.save(payload, dest_path)
        logger.info("Saved model checkpoint to: %s", dest_path)
        return dest_path

    @classmethod
    def load_checkpoint(
        cls,
        filepath: str | Path,
        optimizer: torch.optim.Optimizer | None = None,
        device: str | torch.device = "cpu",
        weights_only: bool = True,
    ) -> tuple[MLPClassifier, dict[str, Any]]:
        """Instantiate and load model from a saved checkpoint file.

        Args:
            filepath: Path to the .pt or .pth checkpoint file.
            optimizer: Optional optimizer to restore state into.
            device: Target device for loaded weights ('cpu' or torch.device).
            weights_only: Enforce safe tensor/primitive deserialization without arbitrary pickle.

        Returns:
            Tuple of (loaded_model, checkpoint_metadata_dict).
        """
        path = Path(filepath)
        if not path.is_file():
            raise FileNotFoundError(f"Checkpoint file not found: {path}")

        checkpoint = torch.load(path, map_location=device, weights_only=weights_only)
        config = checkpoint.get("model_config", {})

        model = cls(
            input_dim=config["input_dim"],
            hidden_dims=config.get("hidden_dims", [128, 64, 32]),
            dropout_rate=config.get("dropout_rate", 0.2),
            use_batch_norm=config.get("use_batch_norm", True),
            activation=config.get("activation", "relu"),
        )
        model.load_state_dict(checkpoint["model_state_dict"])
        model.to(device)

        if optimizer is not None and "optimizer_state_dict" in checkpoint:
            optimizer.load_state_dict(checkpoint["optimizer_state_dict"])

        logger.info("Loaded model from %s (Epoch: %s)", path, checkpoint.get("epoch"))
        return model, checkpoint
