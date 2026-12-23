"""CyberShield FL - Pydantic Request & Response Schemas."""

from __future__ import annotations

from datetime import datetime
import math
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    environment: str


class DatabaseHealthResponse(BaseModel):
    status: str
    connected: bool
    dialect: str
    detail: str


class ExperimentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    experiment_name: str
    experiment_type: str
    algorithm: str
    status: str
    total_clients: int
    total_rounds: int
    best_round: int | None = None
    best_validation_loss: float | None = None
    test_loss: float | None = None
    test_accuracy: float | None = None
    test_precision: float | None = None
    test_recall: float | None = None
    test_f1: float | None = None
    test_roc_auc: float | None = None
    test_pr_auc: float | None = None
    training_duration_seconds: float | None = None
    completed_at: datetime | None = None
    created_at: datetime


class ExperimentDetail(ExperimentSummary):
    configuration: dict[str, Any] = Field(default_factory=dict)
    confusion_matrix: dict[str, Any] | None = None
    started_at: datetime | None = None


class ExperimentListResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[ExperimentSummary]


class ComparisonRow(BaseModel):
    experiment_id: int
    experiment_name: str
    experiment_type: str
    algorithm: str
    total_clients: int
    total_rounds: int
    best_round: int | None = None
    best_validation_loss: float | None = None
    test_loss: float | None = None
    test_accuracy: float | None = None
    test_precision: float | None = None
    test_recall: float | None = None
    test_f1: float | None = None
    test_roc_auc: float | None = None
    test_pr_auc: float | None = None
    confusion_matrix: dict[str, Any] | None = None
    training_duration_seconds: float | None = None


class ExperimentComparisonResponse(BaseModel):
    experiments: list[ComparisonRow]
    deltas: dict[str, dict[str, float]] = Field(default_factory=dict)
    privacy_notes: list[str] = Field(default_factory=list)


class RoundMetricResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    experiment_id: int
    round_number: int
    training_loss: float | None = None
    validation_loss: float | None = None
    accuracy: float | None = None
    precision: float | None = None
    recall: float | None = None
    f1_score: float | None = None
    roc_auc: float | None = None
    pr_auc: float | None = None
    duration_seconds: float | None = None


class RoundMetricListResponse(BaseModel):
    experiment_id: int
    total: int
    limit: int
    offset: int
    items: list[RoundMetricResponse]


class ClientMetricResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    experiment_id: int
    round_number: int
    client_id: str
    training_samples: int
    aggregation_weight: float | None = None
    training_loss: float | None = None
    training_duration_seconds: float | None = None
    benign_count: int | None = None
    malicious_count: int | None = None


class ClientAggregateSummary(BaseModel):
    client_id: str
    training_samples: int
    benign_count: int | None = None
    malicious_count: int | None = None
    rounds_participated: int
    latest_aggregation_weight: float | None = None
    latest_training_loss: float | None = None
    mean_training_loss: float | None = None


class ClientListResponse(BaseModel):
    experiment_id: int
    experiment_name: str
    experiment_type: str
    total_clients: int
    clients: list[ClientAggregateSummary]
    round_metrics_total: int
    round_metrics: list[ClientMetricResponse]


class ModelRegistryResponse(BaseModel):
    """Public model registry metadata (omits internal server checkpoint paths)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    experiment_id: int
    model_name: str
    model_type: str
    feature_count: int
    architecture: str
    is_best: bool
    is_available: bool = False
    integrity_verified: bool = False
    created_at: datetime


class ModelRegistryListResponse(BaseModel):
    total: int
    items: list[ModelRegistryResponse]


class PredictRequest(BaseModel):
    """Preprocessed 48-dimensional numerical input for binary intrusion detection."""

    model_config = ConfigDict(extra="forbid")

    features: list[float] = Field(
        ...,
        description=(
            "Exactly 48 preprocessed numerical features in the exact order defined by "
            "ml/preprocessing/artifacts/feature_names.json."
        ),
    )
    model_name: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        pattern=r"^[a-zA-Z0-9_.-]+$",
        description="Optional registered model name (defaults to best federated/baseline model).",
    )
    threshold: float = Field(default=0.5, ge=0.0, le=1.0, strict=True, allow_inf_nan=False)

    @field_validator("features", mode="before")
    @classmethod
    def _validate_features(cls, values: Any) -> list[float]:
        if not isinstance(values, list):
            raise ValueError("features must be a list of 48 finite numbers.")
        if len(values) != 48:
            raise ValueError(f"Expected exactly 48 preprocessed features, received {len(values)}.")
        cleaned: list[float] = []
        for idx, val in enumerate(values):
            if isinstance(val, bool) or not isinstance(val, (int, float)):
                raise ValueError(f"Feature at index {idx} must be a finite numeric value.")
            if abs(val) > 1_000_000:
                raise ValueError(f"Feature at index {idx} exceeds maximum allowed magnitude (1e6).")
            fval = float(val)
            if not math.isfinite(fval):
                raise ValueError(f"Feature at index {idx} must be finite (NaN/Inf disallowed).")
            cleaned.append(fval)
        return cleaned


class PredictResponse(BaseModel):
    malicious_probability: float
    predicted_class: int
    classification_label: str
    threshold_used: float
    model_name: str
    model_type: str
    feature_count: int


class ErrorResponse(BaseModel):
    error: str
    detail: str
