"""CyberShield FL - Hardened PyTorch Model Inference Service.

Loads trained PyTorch MLP checkpoints using weights_only=True and strict
checkpoint-directory containment to prevent pickle deserialization RCE and
filesystem path traversal. Never leaks internal paths to API clients.
"""

from __future__ import annotations

from io import BytesIO
import logging
from threading import Lock
from pathlib import Path

from sqlalchemy.orm import Session
import torch

from backend.app.core.config import PROJECT_ROOT, get_settings
from backend.app.core.security_audit import audit_store
from backend.app.models.experiment import ModelRegistry
from backend.app.services.checkpoint_integrity import CheckpointUnavailableError, verified_bytes
from ml.models.architectures.mlp import MLPClassifier

logger = logging.getLogger(__name__)


class ModelNotFoundError(Exception):
    """Raised when the requested model name does not exist in ModelRegistry."""


class InferenceService:
    """Thread-safe lazy loader and evaluator for registered MLP checkpoints."""

    def __init__(self) -> None:
        self._cache: dict[str, MLPClassifier] = {}
        self._lock = Lock()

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

    def verified_snapshot(self, record: ModelRegistry) -> bytes:
        try:
            path = self.resolve_checkpoint_path(record.checkpoint_path)
            return verified_bytes(record.model_name, path)
        except (OSError, RuntimeError, ValueError):
            raise CheckpointUnavailableError("Checkpoint path is unavailable.") from None

    def _get_or_load_model(self, record: ModelRegistry) -> MLPClassifier:
        # Check every prediction, even on cache hits. Never reopen the path after validation.
        data = self.verified_snapshot(record)
        with self._lock:
            cached = self._cache.get(record.model_name)
            if cached is not None:
                return cached

            checkpoint = torch.load(BytesIO(data), map_location="cpu", weights_only=True)
            config = checkpoint["model_config"]
            model = MLPClassifier(
                input_dim=config["input_dim"],
                hidden_dims=config["hidden_dims"],
                dropout_rate=config["dropout_rate"],
                use_batch_norm=config["use_batch_norm"],
                activation=config["activation"],
            )
            model.load_state_dict(checkpoint["model_state_dict"])
            model.eval()
            if model.input_dim != get_settings().EXPECTED_FEATURE_COUNT:
                raise CheckpointUnavailableError("Unexpected checkpoint feature count.")
            self._cache[record.model_name] = model
            logger.info("Loaded verified inference checkpoint for model '%s'", record.model_name)
            return model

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
        with self._lock:
            self._cache.clear()


inference_service = InferenceService()
