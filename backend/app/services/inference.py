"""CyberShield FL - PyTorch Model Inference Service (Phase 4).

Loads trained PyTorch MLP checkpoints from the ModelRegistry and runs
binary intrusion detection inference on preprocessed 48-dimensional vectors.
Never retrains models and never leaks filesystem paths to API clients.
"""

from __future__ import annotations

import logging
from pathlib import Path

from sqlalchemy.orm import Session
import torch

from backend.app.core.config import PROJECT_ROOT, get_settings
from backend.app.models.experiment import ModelRegistry
from ml.models.architectures.mlp import MLPClassifier

logger = logging.getLogger(__name__)


class CheckpointUnavailableError(Exception):
    """Raised when a requested model or its checkpoint file cannot be loaded."""


class ModelNotFoundError(Exception):
    """Raised when the requested model name does not exist in ModelRegistry."""


class InferenceService:
    """Thread-safe lazy loader and evaluator for registered MLP checkpoints."""

    def __init__(self) -> None:
        self._cache: dict[tuple[str, str], MLPClassifier] = {}

    def resolve_checkpoint_path(self, stored_path: str) -> Path:
        p = Path(stored_path)
        if not p.is_absolute():
            p = PROJECT_ROOT / p
        return p

    def _get_or_load_model(self, record: ModelRegistry) -> MLPClassifier:
        ckpt_path = self.resolve_checkpoint_path(record.checkpoint_path)
        if not ckpt_path.is_file():
            raise CheckpointUnavailableError(
                f"Trained checkpoint for model '{record.model_name}' is unavailable."
            )

        cache_key = (record.model_name, str(ckpt_path))
        if cache_key not in self._cache:
            model, _ = MLPClassifier.load_checkpoint(ckpt_path, device="cpu")
            model.eval()
            expected_dim = get_settings().EXPECTED_FEATURE_COUNT
            if model.input_dim != expected_dim:
                raise CheckpointUnavailableError(
                    f"Model '{record.model_name}' expects {model.input_dim} features, expected {expected_dim}."
                )
            self._cache[cache_key] = model
            logger.info("Loaded inference checkpoint for model '%s'", record.model_name)

        return self._cache[cache_key]

    def predict(
        self,
        db: Session,
        features: list[float],
        model_name: str | None = None,
        threshold: float = 0.5,
    ) -> dict[str, object]:
        """Run binary intrusion detection inference on 48 preprocessed features."""
        if model_name:
            record = db.query(ModelRegistry).filter_by(model_name=model_name).first()
            if record is None:
                raise ModelNotFoundError(f"Model '{model_name}' is not registered.")
        else:
            # Prefer best baseline/federated model deterministically
            record = (
                db.query(ModelRegistry)
                .filter_by(is_best=True)
                .order_by(ModelRegistry.id.asc())
                .first()
            )
            if record is None:
                raise CheckpointUnavailableError("No registered models are available for inference.")

        model = self._get_or_load_model(record)
        tensor_x = torch.tensor([features], dtype=torch.float32)

        with torch.no_grad():
            probs = model.predict_proba(tensor_x)
            mal_prob = float(probs.item())

        pred_class = 1 if mal_prob >= threshold else 0
        label = "Malicious" if pred_class == 1 else "Benign"

        return {
            "malicious_probability": round(mal_prob, 6),
            "predicted_class": pred_class,
            "classification_label": label,
            "threshold_used": threshold,
            "model_name": record.model_name,
            "model_type": record.model_type,
            "feature_count": record.feature_count,
        }

    def clear_cache(self) -> None:
        self._cache.clear()


inference_service = InferenceService()
