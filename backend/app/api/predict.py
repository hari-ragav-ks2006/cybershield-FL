"""CyberShield FL - Hardened Intrusion Detection Inference Endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import SecurityPrincipal, enforce_optional_api_auth
from backend.app.core.security_audit import audit_store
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
    request: Request,
    db: Session = Depends(get_db),
    principal: SecurityPrincipal | None = Depends(enforce_optional_api_auth("operator")),
) -> PredictResponse:
    ip = request.client.host if request.client else "unknown"
    actor = principal.principal_id if principal else "unauthenticated_dev"
    try:
        result = inference_service.predict(
            db=db,
            features=payload.features,
            model_name=payload.model_name,
            threshold=payload.threshold,
        )
        # Note: deliberately log only non-sensitive metadata (NEVER raw 48-dim feature values)
        audit_store.record(
            event_type="PREDICTION_EXECUTED",
            severity="INFO",
            client_ip=ip,
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_200_OK,
            principal=actor,
            details={
                "model_name": result["model_name"],
                "predicted_class": result["predicted_class"],
            },
        )
        return PredictResponse(**result)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except CheckpointUnavailableError as exc:
        audit_store.record(
            event_type="CHECKPOINT_LOAD_FAILED",
            severity="HIGH",
            client_ip=ip,
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            principal=actor,
            details={"reason": str(exc)},
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
