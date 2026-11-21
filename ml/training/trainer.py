"""CyberShield FL - Centralized Baseline Trainer & Evaluation Engine.

Provides disciplined training loops, validation monitoring, early stopping,
and checkpoint management for baseline intrusion detection models.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

from ml.evaluation.metrics import compute_binary_classification_metrics
from ml.models.architectures.mlp import MLPClassifier

logger = logging.getLogger(__name__)


class CentralizedTrainer:
    """Orchestrates model training, validation, and checkpoint persistence."""

    def __init__(
        self,
        model: MLPClassifier,
        optimizer: torch.optim.Optimizer,
        criterion: nn.Module | None = None,
        device: str | torch.device = "cpu",
        checkpoint_dir: str | Path = "ml/models/checkpoints",
    ) -> None:
        self.device = torch.device(device)
        self.model = model.to(self.device)
        self.optimizer = optimizer
        self.criterion = criterion or nn.BCEWithLogitsLoss()
        self.checkpoint_dir = Path(checkpoint_dir)
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)

        self.history: dict[str, list[float]] = {
            "train_loss": [],
            "val_loss": [],
            "val_accuracy": [],
            "val_f1": [],
        }

    def train_epoch(self, dataloader: DataLoader[Any]) -> float:
        """Execute one complete training epoch."""
        self.model.train()
        running_loss = 0.0
        total_samples = 0

        for batch_x, batch_y in dataloader:
            batch_x = batch_x.to(self.device).float()
            batch_y = batch_y.to(self.device).float().unsqueeze(1)

            self.optimizer.zero_grad()
            logits = self.model(batch_x)
            loss = self.criterion(logits, batch_y)
            loss.backward()
            self.optimizer.step()

            batch_size = batch_x.size(0)
            running_loss += loss.item() * batch_size
            total_samples += batch_size

        epoch_loss = running_loss / total_samples if total_samples > 0 else 0.0
        return float(epoch_loss)

    def evaluate(self, dataloader: DataLoader[Any]) -> tuple[float, dict[str, float]]:
        """Evaluate model on validation or test dataset."""
        self.model.eval()
        running_loss = 0.0
        total_samples = 0

        all_preds: list[float] = []
        all_targets: list[float] = []

        with torch.no_grad():
            for batch_x, batch_y in dataloader:
                batch_x = batch_x.to(self.device).float()
                batch_y = batch_y.to(self.device).float().unsqueeze(1)

                logits = self.model(batch_x)
                loss = self.criterion(logits, batch_y)

                probs = torch.sigmoid(logits)

                batch_size = batch_x.size(0)
                running_loss += loss.item() * batch_size
                total_samples += batch_size

                all_preds.extend(probs.cpu().numpy().ravel().tolist())
                all_targets.extend(batch_y.cpu().numpy().ravel().tolist())

        eval_loss = running_loss / total_samples if total_samples > 0 else 0.0
        metrics = compute_binary_classification_metrics(
            y_true=np.array(all_targets),
            y_pred_probs=np.array(all_preds),
        )
        return float(eval_loss), metrics

    def fit(
        self,
        train_loader: DataLoader[Any],
        val_loader: DataLoader[Any],
        epochs: int = 20,
        patience: int = 5,
        save_best: bool = True,
    ) -> dict[str, list[float]]:
        """Run multi-epoch training with early stopping."""
        best_val_loss = float("inf")
        patience_counter = 0

        logger.info("Starting training on device: %s for %d epochs", self.device, epochs)

        for epoch in range(1, epochs + 1):
            train_loss = self.train_epoch(train_loader)
            val_loss, val_metrics = self.evaluate(val_loader)

            self.history["train_loss"].append(train_loss)
            self.history["val_loss"].append(val_loss)
            self.history["val_accuracy"].append(val_metrics["accuracy"])
            self.history["val_f1"].append(val_metrics["f1_score"])

            logger.info(
                "Epoch %02d/%02d - Train Loss: %.4f | Val Loss: %.4f | Val F1: %.4f | Val Acc: %.4f",
                epoch,
                epochs,
                train_loss,
                val_loss,
                val_metrics["f1_score"],
                val_metrics["accuracy"],
            )

            # Early stopping check
            if val_loss < best_val_loss:
                best_val_loss = val_loss
                patience_counter = 0
                if save_best:
                    ckpt_path = self.checkpoint_dir / "best_baseline_mlp.pt"
                    self.model.save_checkpoint(
                        filepath=ckpt_path,
                        optimizer=self.optimizer,
                        epoch=epoch,
                        metrics=val_metrics,
                    )
            else:
                patience_counter += 1
                if patience_counter >= patience:
                    logger.info("Early stopping triggered at epoch %d", epoch)
                    break

        return self.history
