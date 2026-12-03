"""CyberShield FL - Phase 1C Federated Partitioning Verification Tests.

Verifies:
1. IID and Non-IID client files, metadata, and reports exist.
2. Original processed splits (train.pt, val.pt, test.pt) remain unchanged (SHA-256).
3. Sum of 5 client sample counts, benign/malicious counts, and Attack_type counts
   match train.pt exactly (zero lost or duplicated records).
4. All client tensors have 48 consistent float32 features, identical feature_names
   order, zero NaN/Inf, valid {0.0, 1.0} binary labels, and no Attack_type leakage.
5. Zero validation or central test vectors appear in any IID or Non-IID client.
6. IID uniformity and Non-IID Dirichlet(alpha=0.5) heterogeneity constraints hold.
7. Partition index generation is 100% deterministic and reproducible across runs.
"""

from __future__ import annotations

from collections import Counter
import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
import torch

from ml.preprocessing.partitioner import FederatedPartitioner, _file_sha256


EXPECTED_TRAIN_COUNT = 1548357
EXPECTED_TRAIN_BENIGN = 1127486
EXPECTED_TRAIN_MALICIOUS = 420871
EXPECTED_FEATURE_DIM = 48


@pytest.fixture(scope="module")
def project_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


@pytest.fixture(scope="module")
def expected_feature_names(project_root: Path) -> list[str]:
    with open(project_root / "ml" / "preprocessing" / "artifacts" / "feature_names.json", "r", encoding="utf-8") as f:
        return json.load(f)["feature_names"]


@pytest.fixture(scope="module")
def partition_report(project_root: Path) -> dict:
    report_path = project_root / "ml" / "experiments" / "partition_report.json"
    assert report_path.is_file(), f"Missing {report_path}"
    with open(report_path, "r", encoding="utf-8") as f:
        return json.load(f)


def test_partition_outputs_and_reports_exist(project_root: Path) -> None:
    """Verify all required client files, metadata files, and reports exist."""
    splits_dir = project_root / "ml" / "data" / "splits"
    for exp in ("iid", "non_iid"):
        exp_dir = splits_dir / exp
        assert (exp_dir / "partition_metadata.json").is_file()
        for k in range(1, 6):
            assert (exp_dir / f"client_{k}.pt").is_file()

    assert (project_root / "ml" / "experiments" / "partition_report.json").is_file()
    assert (project_root / "ml" / "experiments" / "partition_report.md").is_file()


def test_processed_files_untouched(project_root: Path, partition_report: dict) -> None:
    """Verify original processed train/val/test tensors were never modified."""
    proc_dir = project_root / "ml" / "data" / "processed"
    recorded_hashes = partition_report["data_isolation_verification"]["post_execution_sha256"]
    for sp in ("train", "val", "test"):
        actual_hash = _file_sha256(proc_dir / f"{sp}.pt")
        assert actual_hash == recorded_hashes[sp], f"{sp}.pt checksum mismatch!"


@pytest.mark.parametrize("exp_name", ["iid", "non_iid"])
def test_client_partitions_integrity_and_conservation(
    project_root: Path, expected_feature_names: list[str], exp_name: str
) -> None:
    """Verify tensor shapes, dtypes, feature order, NaN/Inf, labels, and record conservation."""
    exp_dir = project_root / "ml" / "data" / "splits" / exp_name
    proc_dir = project_root / "ml" / "data" / "processed"

    total_samples = 0
    total_benign = 0
    total_malicious = 0
    combined_attack_counts: Counter[str] = Counter()
    client_sizes: list[int] = []
    client_benign_pcts: list[float] = []

    row_dtype = np.dtype((np.void, EXPECTED_FEATURE_DIM * 4))
    client_row_views: list[np.ndarray] = []

    for k in range(1, 6):
        c_data = torch.load(exp_dir / f"client_{k}.pt", weights_only=False)
        X = c_data["X"]
        y = c_data["y"]
        attack_type = c_data["attack_type"]
        fnames = c_data["feature_names"]

        assert X.dtype == torch.float32
        assert y.dtype == torch.float32
        assert X.ndim == 2 and X.shape[1] == EXPECTED_FEATURE_DIM
        assert y.shape == (X.shape[0], 1)
        assert len(attack_type) == X.shape[0]
        assert fnames == expected_feature_names
        assert "Attack_type" not in fnames
        assert "Attack_label" not in fnames

        assert not torch.isnan(X).any()
        assert not torch.isinf(X).any()
        assert not torch.isnan(y).any()
        assert set(torch.unique(y).tolist()).issubset({0.0, 1.0})

        n_c = int(X.shape[0])
        n_b = int((y == 0.0).sum().item())
        n_m = int((y == 1.0).sum().item())
        assert n_b + n_m == n_c

        total_samples += n_c
        total_benign += n_b
        total_malicious += n_m
        client_sizes.append(n_c)
        client_benign_pcts.append((n_b / n_c) * 100.0)
        combined_attack_counts.update(attack_type)

        client_row_views.append(np.ascontiguousarray(X.numpy()).view(row_dtype).ravel())
        del c_data, X, y

    assert total_samples == EXPECTED_TRAIN_COUNT
    assert total_benign == EXPECTED_TRAIN_BENIGN
    assert total_malicious == EXPECTED_TRAIN_MALICIOUS

    # Verify Attack_type distribution across 5 clients matches train.pt exactly
    train_data = torch.load(proc_dir / "train.pt", weights_only=False)
    train_attack_counts = Counter(train_data["attack_type"])
    assert combined_attack_counts == train_attack_counts

    # Verify exact multiset of float32 feature rows across all 5 clients == train.pt
    all_client_rows = np.concatenate(client_row_views)
    all_train_rows = np.ascontiguousarray(train_data["X"].numpy()).view(row_dtype).ravel()
    assert len(all_client_rows) == len(all_train_rows)
    assert np.array_equal(np.sort(all_client_rows), np.sort(all_train_rows))
    del train_data, all_train_rows

    # Verify ZERO overlap with val.pt or test.pt
    unique_client_rows = np.unique(all_client_rows)
    del all_client_rows, client_row_views

    for holdout in ("val", "test"):
        h_x = torch.load(proc_dir / f"{holdout}.pt", weights_only=False)["X"].numpy()
        h_view = np.unique(np.ascontiguousarray(h_x).view(row_dtype).ravel())
        overlap = np.intersect1d(unique_client_rows, h_view, assume_unique=True)
        assert len(overlap) == 0, f"{exp_name} leaked {len(overlap)} vectors from {holdout}.pt!"
        del h_x, h_view

    if exp_name == "iid":
        assert max(client_sizes) - min(client_sizes) <= 5
        assert max(client_benign_pcts) - min(client_benign_pcts) < 0.05
    else:
        # Non-IID must have significant heterogeneity while keeping every client viable
        assert min(client_sizes) >= 50000
        assert max(client_benign_pcts) - min(client_benign_pcts) > 40.0


def test_partition_reproducibility(project_root: Path) -> None:
    """Verify IID and Non-IID index allocations are 100% reproducible with fixed seeds."""
    train_data = torch.load(project_root / "ml" / "data" / "processed" / "train.pt", weights_only=False)
    attack_arr = np.asarray(train_data["attack_type"], dtype=object)
    y_bin = train_data["y"].numpy().ravel()
    del train_data

    p = FederatedPartitioner()
    iid_a = p._build_iid_indices(attack_arr, np.random.default_rng(42))
    iid_b = p._build_iid_indices(attack_arr, np.random.default_rng(42))
    for a, b in zip(iid_a, iid_b):
        assert np.array_equal(a, b)

    niid_a, info_a = p._build_non_iid_indices(attack_arr, y_bin, np.random.default_rng(42))
    niid_b, info_b = p._build_non_iid_indices(attack_arr, y_bin, np.random.default_rng(42))
    assert info_a["sampling_attempts_required"] == info_b["sampling_attempts_required"]
    for a, b in zip(niid_a, niid_b):
        assert np.array_equal(a, b)
