"""CyberShield FL - Hardened PyTorch Model Inference Service.

Loads trained PyTorch MLP checkpoints using weights_only=True and strict
checkpoint-directory containment to prevent pickle deserialization RCE and
filesystem path traversal. Never leaks internal paths to API clients.
"""

from __future__ import annotations

import logging
from pathlib import Path

from sqlalchemy.orm import Session
import torch

from backend.app.core.config import PROJECT_ROOT, get_settings
from backend.app.core.security_audit import audit_store
from backend.app.models.experiment import ModelRegistry
from ml.models.architectures.mlp import MLPClassifier

logger = logging.getLogger(__name__)


class CheckpointUnavailableError(Exception):
    """Raised when a requested model or its checkpoint file cannot be loaded safely."""


class ModelNotFoundError(Exception):
    """Raised when the requested model name does not exist in ModelRegistry."""


class InferenceService:
    """Thread-safe lazy loader and evaluator for registered MLP checkpoints."""

    def __init__(self) -> None:
        self._cache: dict[tuple[str, str], MLPClassifier] = {}

    @staticmethod
    def _allowed_checkpoint_roots() -> tuple[Path, ...]:
        settings = get_settings()
        return (
            Path(settings.ML_CHECKPOINTS_DIR).resolve(),
            Path(settings.ML_EXPERIMENTS_DIR).resolve(),
        )

    def resolve_checkpoint_path(self, stored_path: str) -> Path:
        """Resolve stored checkpoint path and strictly enforce allowed directory boundaries."""
        raw = Path(stored_path)
        candidate = (raw if raw.is_absolute() else PROJECT_ROOT / raw).resolve()
        roots = self._allowed_checkpoint_roots()
        if not any(candidate.is_relative_to(root) for root in roots):
            audit_store.record(
                event_type="CHECKPOINT_PATH_VIOLATION",
                severity="CRITICAL",
                client_ip="internal",
                path="/api/predict",
                method="INTERNAL",
                status_code=503,
                details={"reason": "path_outside_trusted_checkpoint_roots"},
            )
            raise CheckpointUnavailableError(
                "Requested model checkpoint failed trusted directory verification."
            )
        if candidate.suffix.lower() not in {".pt", ".pth"}:
            raise CheckpointUnavailableError(
                "Requested model checkpoint has an unsupported file extension."
            )
        return candidate

    def _get_or_load_model(self, record: ModelRegistry) -> MLPClassifier:
        ckpt_path = self.resolve_checkpoint_path(record.checkpoint_path)
        if not ckpt_path.is_file():
            raise CheckpointUnavailableError(
                f"Trained checkpoint for model '{record.model_name}' is unavailable."
            )

        cache_key = (record.model_name, str(ckpt_path))
        if cache_key not in self._cache:
            model, _ = MLPClassifier.load_checkpoint(ckpt_path, device="cpu", weights_only=True)
            model.eval()
            expected_dim = get_settings().EXPECTED_FEATURE_COUNT
            if model.input_dim != expected_dim:
                raise CheckpointUnavailableError(
                    f"Model '{record.model_name}' expects {model.input_dim} features, expected {expected_dim}."
                )
            self._cache[cache_key] = model
            logger.info("Loaded verified inference checkpoint for model '%s'", record.model_name)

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
