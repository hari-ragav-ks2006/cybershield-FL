"""CyberShield FL - Experiments, Rounds, Clients & Comparison Endpoints."""

from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Path as ApiPath, Query, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import enforce_optional_api_auth
from backend.app.models.experiment import ClientMetric, Experiment, RoundMetric
from backend.app.schemas.experiment import (
    ClientAggregateSummary,
    ClientListResponse,
    ClientMetricResponse,
    ComparisonRow,
    ExperimentComparisonResponse,
    ExperimentDetail,
    ExperimentListResponse,
    ExperimentSummary,
    RoundMetricListResponse,
    RoundMetricResponse,
)

router = APIRouter(
    prefix="/api/experiments",
    tags=["Experiments"],
    dependencies=[Depends(enforce_optional_api_auth("reader"))],
)


@router.get("", response_model=ExperimentListResponse, summary="List experiments")
def list_experiments(
    experiment_type: str | None = Query(
        default=None,
        pattern=r"^(centralized|iid|non_iid)$",
        description="Filter: centralized, iid, or non_iid",
    ),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ExperimentListResponse:
    query = db.query(Experiment)
    if experiment_type:
        query = query.filter(Experiment.experiment_type == experiment_type)

    total = query.count()
    items = query.order_by(Experiment.id.asc()).offset(offset).limit(limit).all()
    return ExperimentListResponse(
        total=total,
        limit=limit,
        offset=offset,
        items=[ExperimentSummary.model_validate(item) for item in items],
    )


@router.get(
    "/compare",
    response_model=ExperimentComparisonResponse,
    summary="Compare Centralized, Federated IID, and Federated Non-IID performance",
)
def compare_experiments(db: Session = Depends(get_db)) -> ExperimentComparisonResponse:
    experiments = db.query(Experiment).order_by(Experiment.id.asc()).all()
    if not experiments:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No experiments have been imported into the database yet.",
        )

    rows = [
        ComparisonRow(
            experiment_id=exp.id,
            experiment_name=exp.experiment_name,
            experiment_type=exp.experiment_type,
            algorithm=exp.algorithm,
            total_clients=exp.total_clients,
            total_rounds=exp.total_rounds,
            best_round=exp.best_round,
            best_validation_loss=exp.best_validation_loss,
            test_loss=exp.test_loss,
            test_accuracy=exp.test_accuracy,
            test_precision=exp.test_precision,
            test_recall=exp.test_recall,
            test_f1=exp.test_f1,
            test_roc_auc=exp.test_roc_auc,
            test_pr_auc=exp.test_pr_auc,
            confusion_matrix=exp.confusion_matrix,
            training_duration_seconds=exp.training_duration_seconds,
        )
        for exp in experiments
    ]

    by_type = {exp.experiment_type: exp for exp in experiments}
    deltas: dict[str, dict[str, float]] = {}

    def _diff_block(a: Experiment, b: Experiment) -> dict[str, float]:
        out: dict[str, float] = {}
        for field in ("test_accuracy", "test_precision", "test_recall", "test_f1", "test_roc_auc", "test_pr_auc"):
            va, vb = getattr(a, field), getattr(b, field)
            if va is not None and vb is not None:
                out[f"{field}_diff"] = round(float(va - vb), 6)
        return out

    if "iid" in by_type and "centralized" in by_type:
        deltas["iid_vs_centralized"] = _diff_block(by_type["iid"], by_type["centralized"])
    if "non_iid" in by_type and "iid" in by_type:
        deltas["non_iid_vs_iid"] = _diff_block(by_type["non_iid"], by_type["iid"])
    if "non_iid" in by_type and "centralized" in by_type:
        deltas["non_iid_vs_centralized"] = _diff_block(by_type["non_iid"], by_type["centralized"])

    privacy_notes = [
        "Raw client traffic records remain local and are never stored in PostgreSQL.",
        "Standard FedAvg transmits unmasked parameter updates; DP and secure aggregation are deferred.",
    ]

    return ExperimentComparisonResponse(
        experiments=rows,
        deltas=deltas,
        privacy_notes=privacy_notes,
    )


@router.get("/{experiment_id}", response_model=ExperimentDetail, summary="Get experiment details")
def get_experiment(
    experiment_id: int = ApiPath(..., ge=1),
    db: Session = Depends(get_db),
) -> ExperimentDetail:
    exp = db.query(Experiment).filter(Experiment.id == experiment_id).first()
    if exp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Experiment {experiment_id} not found.",
        )
    return ExperimentDetail.model_validate(exp)


@router.get(
    "/{experiment_id}/rounds",
    response_model=RoundMetricListResponse,
    summary="List round/epoch metrics for an experiment",
)
def list_experiment_rounds(
    experiment_id: int = ApiPath(..., ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> RoundMetricListResponse:
    exp = db.query(Experiment).filter(Experiment.id == experiment_id).first()
    if exp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Experiment {experiment_id} not found.",
        )

    query = db.query(RoundMetric).filter(RoundMetric.experiment_id == experiment_id)
    total = query.count()
    items = query.order_by(RoundMetric.round_number.asc()).offset(offset).limit(limit).all()

    return RoundMetricListResponse(
        experiment_id=experiment_id,
        total=total,
        limit=limit,
        offset=offset,
        items=[RoundMetricResponse.model_validate(r) for r in items],
    )


@router.get(
    "/{experiment_id}/rounds/{round_number}",
    response_model=RoundMetricResponse,
    summary="Get metrics for a specific round/epoch",
)
def get_experiment_round(
    experiment_id: int = ApiPath(..., ge=1),
    round_number: int = ApiPath(..., ge=0),
    db: Session = Depends(get_db),
) -> RoundMetricResponse:
    rec = (
        db.query(RoundMetric)
        .filter(
            RoundMetric.experiment_id == experiment_id,
            RoundMetric.round_number == round_number,
        )
        .first()
    )
    if rec is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Round {round_number} for experiment {experiment_id} not found.",
        )
    return RoundMetricResponse.model_validate(rec)


@router.get(
    "/{experiment_id}/clients",
    response_model=ClientListResponse,
    summary="List client participation and aggregate training metrics",
)
def list_experiment_clients(
    experiment_id: int = ApiPath(..., ge=1),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ClientListResponse:
    exp = db.query(Experiment).filter(Experiment.id == experiment_id).first()
    if exp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Experiment {experiment_id} not found.",
        )

    all_rows = (
        db.query(ClientMetric)
        .filter(ClientMetric.experiment_id == experiment_id)
        .order_by(ClientMetric.round_number.asc(), ClientMetric.client_id.asc())
        .all()
    )

    grouped: dict[str, list[ClientMetric]] = defaultdict(list)
    for row in all_rows:
        grouped[row.client_id].append(row)

    summaries: list[ClientAggregateSummary] = []
    for cid in sorted(grouped.keys()):
        c_rows = grouped[cid]
        losses = [r.training_loss for r in c_rows if r.training_loss is not None]
        latest = c_rows[-1]
        summaries.append(
            ClientAggregateSummary(
                client_id=cid,
                training_samples=latest.training_samples,
                benign_count=latest.benign_count,
                malicious_count=latest.malicious_count,
                rounds_participated=len(c_rows),
                latest_aggregation_weight=latest.aggregation_weight,
                latest_training_loss=latest.training_loss,
                mean_training_loss=round(sum(losses) / len(losses), 6) if losses else None,
            )
        )

    paged_rows = all_rows[offset : offset + limit]
    return ClientListResponse(
        experiment_id=exp.id,
        experiment_name=exp.experiment_name,
        experiment_type=exp.experiment_type,
        total_clients=exp.total_clients,
        clients=summaries,
        round_metrics_total=len(all_rows),
        round_metrics=[ClientMetricResponse.model_validate(r) for r in paged_rows],
    )
