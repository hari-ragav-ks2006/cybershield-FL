"""Initial CyberShield FL PostgreSQL schema.

Revision ID: 20261203_0001
Revises:
Create Date: 2026-12-03 09:10:00
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "20261203_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "experiments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("experiment_name", sa.String(length=128), nullable=False),
        sa.Column("experiment_type", sa.String(length=32), nullable=False),
        sa.Column("algorithm", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("configuration", sa.JSON(), nullable=False),
        sa.Column("total_clients", sa.Integer(), nullable=False),
        sa.Column("total_rounds", sa.Integer(), nullable=False),
        sa.Column("best_round", sa.Integer(), nullable=True),
        sa.Column("best_validation_loss", sa.Float(), nullable=True),
        sa.Column("test_loss", sa.Float(), nullable=True),
        sa.Column("test_accuracy", sa.Float(), nullable=True),
        sa.Column("test_precision", sa.Float(), nullable=True),
        sa.Column("test_recall", sa.Float(), nullable=True),
        sa.Column("test_f1", sa.Float(), nullable=True),
        sa.Column("test_roc_auc", sa.Float(), nullable=True),
        sa.Column("test_pr_auc", sa.Float(), nullable=True),
        sa.Column("confusion_matrix", sa.JSON(), nullable=True),
        sa.Column("training_duration_seconds", sa.Float(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_experiments_experiment_name", "experiments", ["experiment_name"], unique=True)
    op.create_index("ix_experiments_experiment_type", "experiments", ["experiment_type"], unique=False)

    op.create_table(
        "round_metrics",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("experiment_id", sa.Integer(), nullable=False),
        sa.Column("round_number", sa.Integer(), nullable=False),
        sa.Column("training_loss", sa.Float(), nullable=True),
        sa.Column("validation_loss", sa.Float(), nullable=True),
        sa.Column("accuracy", sa.Float(), nullable=True),
        sa.Column("precision", sa.Float(), nullable=True),
        sa.Column("recall", sa.Float(), nullable=True),
        sa.Column("f1_score", sa.Float(), nullable=True),
        sa.Column("roc_auc", sa.Float(), nullable=True),
        sa.Column("pr_auc", sa.Float(), nullable=True),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(["experiment_id"], ["experiments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("experiment_id", "round_number", name="uq_round_experiment_number"),
    )
    op.create_index("ix_round_metrics_experiment_id", "round_metrics", ["experiment_id"], unique=False)
    op.create_index("ix_round_metrics_exp_round", "round_metrics", ["experiment_id", "round_number"], unique=False)

    op.create_table(
        "client_metrics",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("experiment_id", sa.Integer(), nullable=False),
        sa.Column("round_number", sa.Integer(), nullable=False),
        sa.Column("client_id", sa.String(length=64), nullable=False),
        sa.Column("training_samples", sa.Integer(), nullable=False),
        sa.Column("aggregation_weight", sa.Float(), nullable=True),
        sa.Column("training_loss", sa.Float(), nullable=True),
        sa.Column("training_duration_seconds", sa.Float(), nullable=True),
        sa.Column("benign_count", sa.Integer(), nullable=True),
        sa.Column("malicious_count", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["experiment_id"], ["experiments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "experiment_id", "round_number", "client_id", name="uq_client_round_experiment"
        ),
    )
    op.create_index("ix_client_metrics_experiment_id", "client_metrics", ["experiment_id"], unique=False)
    op.create_index("ix_client_metrics_client_id", "client_metrics", ["client_id"], unique=False)
    op.create_index("ix_client_metrics_exp_client", "client_metrics", ["experiment_id", "client_id"], unique=False)

    op.create_table(
        "model_registry",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("experiment_id", sa.Integer(), nullable=False),
        sa.Column("model_name", sa.String(length=128), nullable=False),
        sa.Column("model_type", sa.String(length=64), nullable=False),
        sa.Column("checkpoint_path", sa.String(length=512), nullable=False),
        sa.Column("feature_count", sa.Integer(), nullable=False),
        sa.Column("architecture", sa.String(length=128), nullable=False),
        sa.Column("is_best", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["experiment_id"], ["experiments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_model_registry_experiment_id", "model_registry", ["experiment_id"], unique=False)
    op.create_index("ix_model_registry_model_name", "model_registry", ["model_name"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_model_registry_model_name", table_name="model_registry")
    op.drop_index("ix_model_registry_experiment_id", table_name="model_registry")
    op.drop_table("model_registry")

    op.drop_index("ix_client_metrics_exp_client", table_name="client_metrics")
    op.drop_index("ix_client_metrics_client_id", table_name="client_metrics")
    op.drop_index("ix_client_metrics_experiment_id", table_name="client_metrics")
    op.drop_table("client_metrics")

    op.drop_index("ix_round_metrics_exp_round", table_name="round_metrics")
    op.drop_index("ix_round_metrics_experiment_id", table_name="round_metrics")
    op.drop_table("round_metrics")

    op.drop_index("ix_experiments_experiment_type", table_name="experiments")
    op.drop_index("ix_experiments_experiment_name", table_name="experiments")
    op.drop_table("experiments")
