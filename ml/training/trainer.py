"""CyberShield FL - Centralized Baseline Trainer & Evaluation Engine.

Provides disciplined training loops, validation monitoring, early stopping,
NaN/Inf checks, and checkpoint management for baseline intrusion detection models.
"""

from __future__ import annotations

import logging
import math
from pathlib import Path
import time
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
        checkpoint_name: str = "baseline_best.pt",
        decision_threshold: float = 0.5,
    ) -> None:
        self.device = torch.device(device)
        self.model = model.to(self.device)
        self.optimizer = optimizer
        self.criterion = criterion or nn.BCEWithLogitsLoss()
        self.checkpoint_dir = Path(checkpoint_dir)
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        self.checkpoint_name = checkpoint_name
        self.decision_threshold = decision_threshold

        self.best_val_loss: float = float("inf")
        self.best_epoch: int = 0
        self.best_val_metrics: dict[str, float] = {}
        self.best_checkpoint_path: Path | None = None

        self.history: dict[str, list[float]] = {
            "epoch": [],
            "train_loss": [],
            "val_loss": [],
            "val_accuracy": [],
            "val_precision": [],
            "val_recall": [],
            "val_f1": [],
            "val_roc_auc": [],
            "val_pr_auc": [],
            "epoch_time_sec": [],
        }

    @staticmethod
    def _align_target_shape(batch_y: torch.Tensor) -> torch.Tensor:
        """Ensure binary target tensor has shape (batch_size, 1)."""
        if batch_y.ndim == 1:
            return batch_y.unsqueeze(1)
        return batch_y

    def train_epoch(self, dataloader: DataLoader[Any]) -> float:
        """Execute one complete training epoch."""
        self.model.train()
        running_loss = 0.0
        total_samples = 0

        for batch_x, batch_y in dataloader:
            batch_x = batch_x.to(self.device, dtype=torch.float32)
            batch_y = self._align_target_shape(batch_y.to(self.device, dtype=torch.float32))

            self.optimizer.zero_grad()
            logits = self.model(batch_x)
            loss = self.criterion(logits, batch_y)

            if not torch.isfinite(loss):
                raise RuntimeError(f"Non-finite training loss encountered: {loss.item()}")

            loss.backward()
            self.optimizer.step()

            batch_size = batch_x.size(0)
            running_loss += float(loss.item()) * batch_size
            total_samples += batch_size

        epoch_loss = running_loss / total_samples if total_samples > 0 else 0.0
        if not math.isfinite(epoch_loss):
            raise RuntimeError(f"Non-finite epoch training loss: {epoch_loss}")
        return float(epoch_loss)

    def evaluate(
        self, dataloader: DataLoader[Any]
    ) -> tuple[float, dict[str, float]]:
        """Evaluate model on validation or test dataset."""
        self.model.eval()
        running_loss = 0.0
        total_samples = 0

        pred_chunks: list[np.ndarray] = []
        target_chunks: list[np.ndarray] = []

        with torch.no_grad():
            for batch_x, batch_y in dataloader:
                batch_x = batch_x.to(self.device, dtype=torch.float32)
                batch_y = self._align_target_shape(batch_y.to(self.device, dtype=torch.float32))

                logits = self.model(batch_x)
                loss = self.criterion(logits, batch_y)
                if not torch.isfinite(loss):
                    raise RuntimeError(f"Non-finite evaluation loss encountered: {loss.item()}")

                probs = torch.sigmoid(logits)

                batch_size = batch_x.size(0)
                running_loss += float(loss.item()) * batch_size
                total_samples += batch_size

                pred_chunks.append(probs.cpu().numpy().ravel())
                target_chunks.append(batch_y.cpu().numpy().ravel())

        eval_loss = running_loss / total_samples if total_samples > 0 else 0.0
        all_preds = np.concatenate(pred_chunks) if pred_chunks else np.array([], dtype=np.float32)
        all_targets = np.concatenate(target_chunks) if target_chunks else np.array([], dtype=np.float32)

        metrics = compute_binary_classification_metrics(
            y_true=all_targets,
            y_pred_probs=all_preds,
            threshold=self.decision_threshold,
        )
        return float(eval_loss), metrics

    def fit(
        self,
        train_loader: DataLoader[Any],
        val_loader: DataLoader[Any],
        epochs: int = 30,
        patience: int = 5,
        min_delta: float = 0.0001,
        save_best: bool = True,
        extra_checkpoint_state: dict[str, Any] | None = None,
    ) -> dict[str, list[float]]:
        """Run multi-epoch training with validation monitoring and early stopping."""
        best_val_loss = float("inf")
        patience_counter = 0

        logger.info("Starting training on device: %s for up to %d epochs", self.device, epochs)

        for epoch in range(1, epochs + 1):
            t0 = time.perf_counter()
            train_loss = self.train_epoch(train_loader)
            val_loss, val_metrics = self.evaluate(val_loader)
            elapsed = time.perf_counter() - t0

            self.history["epoch"].append(float(epoch))
            self.history["train_loss"].append(round(train_loss, 6))
            self.history["val_loss"].append(round(val_loss, 6))
            self.history["val_accuracy"].append(val_metrics["accuracy"])
            self.history["val_precision"].append(val_metrics["precision"])
            self.history["val_recall"].append(val_metrics["recall"])
            self.history["val_f1"].append(val_metrics["f1_score"])
            self.history["val_roc_auc"].append(val_metrics["roc_auc"])
            self.history["val_pr_auc"].append(val_metrics["pr_auc"])
            self.history["epoch_time_sec"].append(round(elapsed, 2))

            logger.info(
                "Epoch %02d/%02d (%.1fs) | Train Loss: %.4f | Val Loss: %.4f | "
                "Val Acc: %.4f | Val Prec: %.4f | Val Rec: %.4f | Val F1: %.4f",
                epoch,
                epochs,
                elapsed,
                train_loss,
                val_loss,
                val_metrics["accuracy"],
                val_metrics["precision"],
                val_metrics["recall"],
                val_metrics["f1_score"],
            )

            # Early stopping & best-checkpoint persistence
            if val_loss < (best_val_loss - min_delta):
                best_val_loss = val_loss
                self.best_val_loss = round(val_loss, 6)
                self.best_epoch = epoch
                self.best_val_metrics = dict(val_metrics)
                patience_counter = 0

                if save_best:
                    ckpt_path = self.checkpoint_dir / self.checkpoint_name
                    extra = dict(extra_checkpoint_state or {})
                    extra["val_loss"] = float(val_loss)
                    self.model.save_checkpoint(
                        filepath=ckpt_path,
                        optimizer=self.optimizer,
                        epoch=epoch,
                        metrics=val_metrics,
                        extra_state=extra,
                    )
                    self.best_checkpoint_path = ckpt_path
            else:
                patience_counter += 1
                if patience_counter >= patience:
                    logger.info(
                        "Early stopping triggered at epoch %d (best epoch=%d, best val_loss=%.6f)",
                        epoch,
                        self.best_epoch,
                        self.best_val_loss,
                    )
                    break

        return self.history
