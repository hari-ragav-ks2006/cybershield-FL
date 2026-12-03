"""CyberShield FL - Intrusion Detection Inference Endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.schemas.experiment import PredictRequest, PredictResponse
from backend.app.services.inference import (
    CheckpointUnavailableError,
    ModelNotFoundError,
    inference_service,
)

router = APIRouter(prefix="/api/predict", tags=["Intrusion Detection"])


@router.post(
    "",
    response_model=PredictResponse,
    summary="Predict benign vs malicious network traffic from 48 preprocessed features",
)
def predict_intrusion(
    payload: PredictRequest,
    db: Session = Depends(get_db),
) -> PredictResponse:
    try:
        result = inference_service.predict(
            db=db,
            features=payload.features,
            model_name=payload.model_name,
            threshold=payload.threshold,
        )
        return PredictResponse(**result)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except CheckpointUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
