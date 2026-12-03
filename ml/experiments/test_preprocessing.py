"""CyberShield FL - Preprocessing Pipeline Verification Tests (Phase 1B).

Verifies all Phase 1B requirements:
1. Raw CSV remains untouched (exact expected byte size and 63 columns).
2. Preprocessing config structure and split ratios.
3. Saved artifacts (scaler, encoder, fitted preprocessor, feature_names.json).
4. Train-only fitting guarantee (scaler.n_samples_seen_ == train sample count).
5. End-to-end .transform() handles unseen categories and NaN/Inf safely.
6. Processed PyTorch tensors (.pt files) load cleanly, match 48-dim feature order,
   have zero NaN/Inf, and valid {0.0, 1.0} binary labels.
7. Group-aware isolation verified across train, val, and test splits.
8. Forward-pass compatibility with MLPClassifier (input_dim=48).
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
import torch
import yaml
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from ml.models.architectures.mlp import MLPClassifier
from ml.preprocessing.preprocessor import CyberShieldPreprocessor


EXPECTED_SCALER_FIT_COUNT = 1548250
EXPECTED_TRAIN_COUNT = 1548357
EXPECTED_VAL_COUNT = 330613
EXPECTED_TEST_COUNT = 340231
EXPECTED_TOTAL_COUNT = 2219201
EXPECTED_BENIGN_COUNT = 1615643
EXPECTED_MALICIOUS_COUNT = 603558
EXPECTED_FEATURE_DIM = 48
EXPECTED_RAW_CSV_BYTES = 1217413981


@pytest.fixture(scope="module")
def project_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


@pytest.fixture(scope="module")
def preprocessing_config(project_root: Path) -> dict:
    config_path = project_root / "ml" / "experiments" / "preprocessing_config.yaml"
    assert config_path.is_file(), f"Missing config: {config_path}"
    with open(config_path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


@pytest.fixture(scope="module")
def artifacts_dir(project_root: Path) -> Path:
    path = project_root / "ml" / "preprocessing" / "artifacts"
    assert path.is_dir(), f"Missing artifacts dir: {path}"
    return path


@pytest.fixture(scope="module")
def processed_dir(project_root: Path) -> Path:
    path = project_root / "ml" / "data" / "processed"
    assert path.is_dir(), f"Missing processed data dir: {path}"
    return path


def test_raw_csv_untouched(project_root: Path) -> None:
    """Verify original raw CSV exists, is non-modified in size, and has 63 columns."""
    raw_csv = project_root / "ml" / "data" / "raw" / "DNN-EdgeIIoT-dataset.csv"
    assert raw_csv.is_file(), f"Missing raw CSV: {raw_csv}"
    assert raw_csv.stat().st_size == EXPECTED_RAW_CSV_BYTES

    with open(raw_csv, "r", encoding="utf-8", errors="replace") as f:
        header = [c.strip() for c in f.readline().strip().split(",")]
    assert len(header) == 63
    assert "Attack_label" in header
    assert "Attack_type" in header


def test_preprocessing_config_structure(preprocessing_config: dict) -> None:
    """Verify preprocessing config contains required sections and valid split ratios."""
    assert "paths" in preprocessing_config
    assert "splitting" in preprocessing_config
    assert "exclusions" in preprocessing_config
    assert "retained_features" in preprocessing_config

    splitting = preprocessing_config["splitting"]
    ratios = splitting["ratios"]
    assert ratios["train"] + ratios["val"] + ratios["test"] == pytest.approx(1.0)
    assert splitting["strategy"] == "group_aware_stratified"
    assert splitting["group_crossing_allowed"] is False

    exclusions = preprocessing_config["exclusions"]
    assert len(exclusions["constant_features"]) == 4
    assert len(exclusions["temporal_and_identity_leakage"]) == 6
    assert len(exclusions["suspicious_investigated_exclusions"]) == 3
    assert len(exclusions["corrupted_dns_features"]) == 6
    assert len(exclusions["unstructured_and_quasi_constant_payloads"]) == 5

    retained = preprocessing_config["retained_features"]
    assert len(retained["numerical"]) == 32
    assert len(retained["categorical"]) == 5


def test_artifacts_train_only_fitting_and_transform(artifacts_dir: Path) -> None:
    """Verify saved transformers were fitted strictly on train split and transform() works."""
    scaler_path = artifacts_dir / "scaler.joblib"
    encoder_path = artifacts_dir / "encoder.joblib"
    preproc_path = artifacts_dir / "preprocessor.joblib"
    feat_names_path = artifacts_dir / "feature_names.json"

    assert scaler_path.is_file()
    assert encoder_path.is_file()
    assert preproc_path.is_file()
    assert feat_names_path.is_file()

    scaler = joblib.load(scaler_path)
    assert isinstance(scaler, StandardScaler)
    assert scaler.mean_.shape == (32,)
    # Train-only fitting verification: central val/test were never seen during fit
    assert int(scaler.n_samples_seen_) == EXPECTED_SCALER_FIT_COUNT
    assert int(scaler.n_samples_seen_) <= EXPECTED_TRAIN_COUNT

    encoder = joblib.load(encoder_path)
    assert isinstance(encoder, OneHotEncoder)
    assert len(encoder.categories_) == 5

    preproc = joblib.load(preproc_path)
    assert isinstance(preproc, CyberShieldPreprocessor)
    assert hasattr(preproc.scaler, "mean_")
    assert hasattr(preproc.encoder, "categories_")
    assert int(preproc.scaler.n_samples_seen_) == EXPECTED_SCALER_FIT_COUNT
    assert len(preproc.feature_names_out) == EXPECTED_FEATURE_DIM

    with open(feat_names_path, "r", encoding="utf-8") as f:
        meta = json.load(f)
    assert meta["input_dim"] == EXPECTED_FEATURE_DIM
    assert meta["numerical_features_count"] == 32
    assert meta["categorical_onehot_count"] == 16
    assert len(meta["feature_names"]) == EXPECTED_FEATURE_DIM
    assert meta["feature_names"] == preproc.feature_names_out

    # Verify transform() safely handles unseen categories, '0'/'0.0', NaN, and Inf
    sample_row = {c: 0.0 for c in preproc.numerical_cols}
    sample_row.update({c: "0" for c in preproc.categorical_cols})
    sample_df = pd.DataFrame([sample_row, sample_row.copy()])
    sample_df.loc[0, "tcp.len"] = np.nan
    sample_df.loc[1, "tcp.seq"] = np.inf
    sample_df.loc[0, "http.request.method"] = "UNSEEN_CUSTOM_METHOD"
    sample_df.loc[1, "mqtt.protoname"] = "MQTT_UNKNOWN_VERSION"

    transformed = preproc.transform(sample_df)
    assert transformed.shape == (2, EXPECTED_FEATURE_DIM)
    assert transformed.dtype == np.float32
    assert not np.isnan(transformed).any()
    assert not np.isinf(transformed).any()


def test_processed_metadata(processed_dir: Path) -> None:
    """Verify processed_metadata.json accuracy, duplicate counts, and sample counts."""
    meta_path = processed_dir / "processed_metadata.json"
    assert meta_path.is_file()

    with open(meta_path, "r", encoding="utf-8") as f:
        meta = json.load(f)

    assert meta["metadata"]["scaler_samples_fitted"] == EXPECTED_SCALER_FIT_COUNT

    summary = meta["feature_selection_summary"]
    assert summary["total_raw_features"] == 61
    assert summary["total_excluded_features"] == 24
    assert summary["total_retained_raw_features"] == 37
    assert summary["final_transformed_feature_dim"] == EXPECTED_FEATURE_DIM

    dups = meta["duplicate_handling_and_grouping"]
    assert dups["exact_full_row_duplicates"] == 815
    assert dups["timestamp_independent_conflicting_groups"] == 0
    assert dups["retained_feature_conflicting_groups"] == 18951
    assert dups["transformed_cross_split_overlap"] == {
        "train_val": 0,
        "train_test": 0,
        "val_test": 0,
    }

    splits = meta["dataset_splits"]
    assert splits["train"]["sample_count"] == EXPECTED_TRAIN_COUNT
    assert splits["val"]["sample_count"] == EXPECTED_VAL_COUNT
    assert splits["test"]["sample_count"] == EXPECTED_TEST_COUNT
    assert (
        splits["train"]["sample_count"]
        + splits["val"]["sample_count"]
        + splits["test"]["sample_count"]
        == EXPECTED_TOTAL_COUNT
    )
    assert (
        splits["train"]["benign_count"]
        + splits["val"]["benign_count"]
        + splits["test"]["benign_count"]
        == EXPECTED_BENIGN_COUNT
    )
    assert (
        splits["train"]["malicious_count"]
        + splits["val"]["malicious_count"]
        + splits["test"]["malicious_count"]
        == EXPECTED_MALICIOUS_COUNT
    )


@pytest.mark.parametrize(
    "split_name,expected_count",
    [
        ("train", EXPECTED_TRAIN_COUNT),
        ("val", EXPECTED_VAL_COUNT),
        ("test", EXPECTED_TEST_COUNT),
    ],
)
def test_processed_tensors(
    processed_dir: Path, artifacts_dir: Path, split_name: str, expected_count: int
) -> None:
    """Validate each saved split tensor dictionary, feature order, and integrity."""
    pt_path = processed_dir / f"{split_name}.pt"
    assert pt_path.is_file()

    with open(artifacts_dir / "feature_names.json", "r", encoding="utf-8") as f:
        expected_feature_names = json.load(f)["feature_names"]

    data = torch.load(pt_path, weights_only=False)
    assert "X" in data and "y" in data and "attack_type" in data and "feature_names" in data

    X = data["X"]
    y = data["y"]
    attack_types = data["attack_type"]

    assert X.shape == (expected_count, EXPECTED_FEATURE_DIM)
    assert y.shape == (expected_count, 1)
    assert len(attack_types) == expected_count
    assert data["feature_names"] == expected_feature_names

    assert X.dtype == torch.float32
    assert y.dtype == torch.float32

    assert not torch.isnan(X).any(), f"NaN found in {split_name} X"
    assert not torch.isinf(X).any(), f"Inf found in {split_name} X"
    assert not torch.isnan(y).any(), f"NaN found in {split_name} y"

    unique_labels = torch.unique(y).tolist()
    assert set(unique_labels).issubset({0.0, 1.0})


def test_cross_split_group_isolation(processed_dir: Path) -> None:
    """Strict regression test: 0 identical final float32 model vectors across splits."""
    train_x = torch.load(processed_dir / "train.pt", weights_only=False)["X"].numpy()
    val_x = torch.load(processed_dir / "val.pt", weights_only=False)["X"].numpy()
    test_x = torch.load(processed_dir / "test.pt", weights_only=False)["X"].numpy()

    row_dtype = np.dtype((np.void, EXPECTED_FEATURE_DIM * train_x.dtype.itemsize))
    tr_view = np.ascontiguousarray(train_x).view(row_dtype).ravel()
    va_view = np.ascontiguousarray(val_x).view(row_dtype).ravel()
    te_view = np.ascontiguousarray(test_x).view(row_dtype).ravel()

    assert len(np.intersect1d(tr_view, va_view)) == 0, "Identical float32 vectors found in train and val!"
    assert len(np.intersect1d(tr_view, te_view)) == 0, "Identical float32 vectors found in train and test!"
    assert len(np.intersect1d(va_view, te_view)) == 0, "Identical float32 vectors found in val and test!"


def test_mlp_compatibility_with_processed_dim() -> None:
    """Verify MLPClassifier instantiates and runs a forward pass with dimension 48."""
    batch_size = 32
    model = MLPClassifier(
        input_dim=EXPECTED_FEATURE_DIM,
        hidden_dims=[64, 32],
        dropout_rate=0.1,
        use_batch_norm=True,
    )

    dummy_batch = torch.randn(batch_size, EXPECTED_FEATURE_DIM)
    logits = model(dummy_batch)
    assert logits.shape == (batch_size, 1)
    assert not torch.isnan(logits).any()
