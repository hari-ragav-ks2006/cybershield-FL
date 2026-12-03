"""CyberShield FL - SQLAlchemy ORM Models for Experiment Metadata & Model Registry.

Stores ONLY experiment metadata, aggregated round/client metrics, and model
registry references. Raw network traffic, feature vectors, labels, and client
datasets are NEVER stored in the central database.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.core.database import Base


class Experiment(Base):
    """Centralized or Federated Learning experiment summary record."""

    __tablename__ = "experiments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    experiment_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    algorithm: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="completed")
    configuration: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    total_clients: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    total_rounds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    best_round: Mapped[int | None] = mapped_column(Integer, nullable=True)
    best_validation_loss: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Final isolated central test evaluation metrics
    test_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    test_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    test_precision: Mapped[float | None] = mapped_column(Float, nullable=True)
    test_recall: Mapped[float | None] = mapped_column(Float, nullable=True)
    test_f1: Mapped[float | None] = mapped_column(Float, nullable=True)
    test_roc_auc: Mapped[float | None] = mapped_column(Float, nullable=True)
    test_pr_auc: Mapped[float | None] = mapped_column(Float, nullable=True)
    confusion_matrix: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    training_duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)

    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    rounds: Mapped[list[RoundMetric]] = relationship(
        "RoundMetric", back_populates="experiment", cascade="all, delete-orphan"
    )
    clients: Mapped[list[ClientMetric]] = relationship(
        "ClientMetric", back_populates="experiment", cascade="all, delete-orphan"
    )
    models: Mapped[list[ModelRegistry]] = relationship(
        "ModelRegistry", back_populates="experiment", cascade="all, delete-orphan"
    )


class RoundMetric(Base):
    """Per-round (or per-epoch for centralized baseline) aggregated validation metrics."""

    __tablename__ = "round_metrics"
    __table_args__ = (
        UniqueConstraint("experiment_id", "round_number", name="uq_round_experiment_number"),
        Index("ix_round_metrics_exp_round", "experiment_id", "round_number"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    round_number: Mapped[int] = mapped_column(Integer, nullable=False)
    training_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    validation_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    precision: Mapped[float | None] = mapped_column(Float, nullable=True)
    recall: Mapped[float | None] = mapped_column(Float, nullable=True)
    f1_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    roc_auc: Mapped[float | None] = mapped_column(Float, nullable=True)
    pr_auc: Mapped[float | None] = mapped_column(Float, nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)

    experiment: Mapped[Experiment] = relationship("Experiment", back_populates="rounds")


class ClientMetric(Base):
    """Per-round client participation and aggregate local training statistics."""

    __tablename__ = "client_metrics"
    __table_args__ = (
        UniqueConstraint("experiment_id", "round_number", "client_id", name="uq_client_round_experiment"),
        Index("ix_client_metrics_exp_client", "experiment_id", "client_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    round_number: Mapped[int] = mapped_column(Integer, nullable=False)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    training_samples: Mapped[int] = mapped_column(Integer, nullable=False)
    aggregation_weight: Mapped[float | None] = mapped_column(Float, nullable=True)
    training_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    training_duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    benign_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    malicious_count: Mapped[int | None] = mapped_column(Integer, nullable=True)

    experiment: Mapped[Experiment] = relationship("Experiment", back_populates="clients")


class ModelRegistry(Base):
    """Registry of trained centralized and federated PyTorch checkpoints."""

    __tablename__ = "model_registry"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    model_name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    model_type: Mapped[str] = mapped_column(String(64), nullable=False)
    # Internal server-side reference; never exposed directly in public API responses
    checkpoint_path: Mapped[str] = mapped_column(String(512), nullable=False)
    feature_count: Mapped[int] = mapped_column(Integer, nullable=False, default=48)
    architecture: Mapped[str] = mapped_column(String(128), nullable=False)
    is_best: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    experiment: Mapped[Experiment] = relationship("Experiment", back_populates="models")
