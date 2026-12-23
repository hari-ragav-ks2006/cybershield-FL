"""CyberShield FL - Model Registry Endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Path as ApiPath, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import enforce_optional_api_auth
from backend.app.models.experiment import ModelRegistry
from backend.app.schemas.experiment import ModelRegistryListResponse, ModelRegistryResponse
from backend.app.services.inference import CheckpointUnavailableError, inference_service

router = APIRouter(
    prefix="/api/models",
    tags=["Model Registry"],
    dependencies=[Depends(enforce_optional_api_auth("reader"))],
)


def _to_public_model(record: ModelRegistry) -> ModelRegistryResponse:
    try:
        inference_service.verified_snapshot(record)
        ckpt_available = True
    except CheckpointUnavailableError:
        ckpt_available = False

    return ModelRegistryResponse(
        id=record.id,
        experiment_id=record.experiment_id,
        model_name=record.model_name,
        model_type=record.model_type,
        feature_count=record.feature_count,
        architecture=record.architecture,
        is_best=record.is_best,
        is_available=ckpt_available,
        integrity_verified=ckpt_available,
        created_at=record.created_at,
    )


@router.get("", response_model=ModelRegistryListResponse, summary="List registered models")
def list_models(db: Session = Depends(get_db)) -> ModelRegistryListResponse:
    records = db.query(ModelRegistry).order_by(ModelRegistry.id.asc()).all()
    return ModelRegistryListResponse(
        total=len(records),
        items=[_to_public_model(r) for r in records],
    )


@router.get("/{model_id}", response_model=ModelRegistryResponse, summary="Get model metadata")
def get_model(
    model_id: int = ApiPath(..., ge=1),
    db: Session = Depends(get_db),
) -> ModelRegistryResponse:
    record = db.query(ModelRegistry).filter(ModelRegistry.id == model_id).first()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model {model_id} not found.",
        )
    return _to_public_model(record)
