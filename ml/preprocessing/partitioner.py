"""CyberShield FL - Federated Five-Client Data Partitioner (Phase 1C).

Executes Step 0 preflight checks on Phase 1B outputs and partitions ONLY
`ml/data/processed/train.pt` into five independent simulated federated clients
under two separate experiments:
1. IID (Stratified equal-sized partitioning preserving class & attack proportions)
2. Non-IID (Dirichlet alpha=0.5 allocation over `Attack_type` metadata)

Strictly isolates `val.pt` and `test.pt` and never modifies processed files.
"""

from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import torch

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def _file_sha256(path: Path) -> str:
    """Compute SHA-256 hex digest of a file in 8 MB chunks."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            buf = f.read(8 * 1024 * 1024)
            if not buf:
                break
            h.update(buf)
    return h.hexdigest()


def _allocate_counts_from_probs(total_count: int, probs: np.ndarray) -> np.ndarray:
    """Convert probability vector into exact integer counts summing to total_count.

    Uses floor + largest-remainder allocation so sum(counts) == total_count
    deterministically with zero lost or duplicated records.
    """
    probs = np.clip(probs, 0.0, None)
    prob_sum = float(probs.sum())
    if prob_sum <= 0.0:
        probs = np.full_like(probs, 1.0 / len(probs), dtype=np.float64)
    else:
        probs = probs / prob_sum

    raw = probs * total_count
    counts = np.floor(raw).astype(np.int64)
    remainder = int(total_count - counts.sum())
    if remainder > 0:
        frac = raw - counts
        # Deterministic tie-breaking by index order
        top_indices = np.argsort(-frac, kind="mergesort")[:remainder]
        counts[top_indices] += 1
    return counts


class FederatedPartitioner:
    """Builds reproducible IID and Non-IID 5-client partitions from train.pt."""

    def __init__(
        self,
        processed_dir: Path | str = "ml/data/processed",
        artifacts_dir: Path | str = "ml/preprocessing/artifacts",
        splits_dir: Path | str = "ml/data/splits",
        num_clients: int = 5,
        iid_seed: int = 42,
        non_iid_seed: int = 42,
        dirichlet_alpha: float = 0.5,
        min_client_total: int = 50000,
        min_client_benign: int = 5000,
        min_client_malicious: int = 5000,
    ) -> None:
        self.processed_dir = Path(processed_dir)
        self.artifacts_dir = Path(artifacts_dir)
        self.splits_dir = Path(splits_dir)
        self.num_clients = num_clients
        self.iid_seed = iid_seed
        self.non_iid_seed = non_iid_seed
        self.dirichlet_alpha = dirichlet_alpha
        self.min_client_total = min_client_total
        self.min_client_benign = min_client_benign
        self.min_client_malicious = min_client_malicious

        self.preflight_report: dict[str, Any] = {}
        self.iid_metadata: dict[str, Any] = {}
        self.non_iid_metadata: dict[str, Any] = {}

    def run_preflight(self) -> dict[str, Any]:
        """Step 0: Verify Phase 1B metadata, tensor integrity, and zero cross-split overlap."""
        logger.info("Step 0: Running preflight verification on Phase 1B processed datasets...")

        meta_path = self.processed_dir / "processed_metadata.json"
        feat_path = self.artifacts_dir / "feature_names.json"
        if not meta_path.is_file():
            raise FileNotFoundError(f"Missing Phase 1B metadata: {meta_path}")
        if not feat_path.is_file():
            raise FileNotFoundError(f"Missing feature names manifest: {feat_path}")

        with open(meta_path, "r", encoding="utf-8") as f:
            meta = json.load(f)
        with open(feat_path, "r", encoding="utf-8") as f:
            expected_features = json.load(f)["feature_names"]

        if len(expected_features) != 48:
            raise RuntimeError(f"Expected 48 features in feature_names.json, found {len(expected_features)}")

        reported_overlap = meta.get("duplicate_handling_and_grouping", {}).get(
            "transformed_cross_split_overlap", {}
        )
        if any(reported_overlap.get(k, -1) != 0 for k in ("train_val", "train_test", "val_test")):
            raise RuntimeError(
                f"Preflight failed: Phase 1B metadata reports unresolved overlap: {reported_overlap}"
            )

        split_paths = {
            sp: self.processed_dir / f"{sp}.pt" for sp in ("train", "val", "test")
        }
        for sp, p in split_paths.items():
            if not p.is_file():
                raise FileNotFoundError(f"Missing processed split file: {p}")

        # Load splits, verify shapes/types/NaN/Inf/labels, and compute exact row views for overlap check
        views: dict[str, np.ndarray] = {}
        split_summaries: dict[str, Any] = {}
        row_dtype = np.dtype((np.void, 48 * 4))

        for sp in ("train", "val", "test"):
            path = split_paths[sp]
            sha256 = _file_sha256(path)
            data = torch.load(path, weights_only=False)

            X = data["X"]
            y = data["y"]
            attack_type = data["attack_type"]
            fnames = data["feature_names"]

            if X.ndim != 2 or X.shape[1] != 48:
                raise RuntimeError(f"{sp}.pt invalid X shape: {tuple(X.shape)}")
            if X.dtype != torch.float32 or y.dtype != torch.float32:
                raise RuntimeError(f"{sp}.pt invalid tensor dtypes: X={X.dtype}, y={y.dtype}")
            if y.shape != (X.shape[0], 1):
                raise RuntimeError(f"{sp}.pt invalid y shape: {tuple(y.shape)}")
            if len(attack_type) != X.shape[0]:
                raise RuntimeError(f"{sp}.pt attack_type length mismatch")
            if fnames != expected_features:
                raise RuntimeError(f"{sp}.pt feature_names mismatch against feature_names.json")
            if torch.isnan(X).any() or torch.isinf(X).any() or torch.isnan(y).any():
                raise RuntimeError(f"{sp}.pt contains NaN or Inf values")

            uniq_y = set(torch.unique(y).tolist())
            if not uniq_y.issubset({0.0, 1.0}):
                raise RuntimeError(f"{sp}.pt invalid binary labels: {uniq_y}")

            arr = np.ascontiguousarray(X.numpy())
            views[sp] = np.unique(arr.view(row_dtype).ravel())
            split_summaries[sp] = {
                "file": str(path),
                "sha256": sha256,
                "sample_count": int(X.shape[0]),
                "feature_dim": int(X.shape[1]),
                "benign_count": int((y == 0.0).sum().item()),
                "malicious_count": int((y == 1.0).sum().item()),
                "unique_attack_types": len(set(attack_type)),
            }
            del data, X, y, arr

        overlap_tv = int(len(np.intersect1d(views["train"], views["val"], assume_unique=True)))
        overlap_tt = int(len(np.intersect1d(views["train"], views["test"], assume_unique=True)))
        overlap_vt = int(len(np.intersect1d(views["val"], views["test"], assume_unique=True)))
        del views

        if overlap_tv != 0 or overlap_tt != 0 or overlap_vt != 0:
            raise RuntimeError(
                f"Preflight failed! Cross-split float32 overlap detected: "
                f"train∩val={overlap_tv}, train∩test={overlap_tt}, val∩test={overlap_vt}"
            )

        self.preflight_report = {
            "status": "PASSED",
            "feature_dim": 48,
            "feature_names_consistent": True,
            "cross_split_float32_overlap": {
                "train_val": overlap_tv,
                "train_test": overlap_tt,
                "val_test": overlap_vt,
            },
            "splits": split_summaries,
        }
        logger.info(
            "Step 0 Preflight PASSED: train=%d, val=%d, test=%d, dim=48, overlap=(0, 0, 0)",
            split_summaries["train"]["sample_count"],
            split_summaries["val"]["sample_count"],
            split_summaries["test"]["sample_count"],
        )
        return self.preflight_report

    def _build_iid_indices(
        self, attack_types: np.ndarray, rng: np.random.Generator
    ) -> list[np.ndarray]:
        """Partition indices into 5 equal stratified folds across Attack_type."""
        client_buckets: list[list[np.ndarray]] = [[] for _ in range(self.num_clients)]

        unique_classes = sorted(np.unique(attack_types).tolist())
        for class_idx, cls_name in enumerate(unique_classes):
            cls_indices = np.where(attack_types == cls_name)[0]
            rng.shuffle(cls_indices)

            # Rotate remainder assignment across classes so total client sizes differ by at most 1
            base = len(cls_indices) // self.num_clients
            rem = len(cls_indices) % self.num_clients
            offset = 0
            for k in range(self.num_clients):
                rotated_k = (k + class_idx) % self.num_clients
                take = base + (1 if k < rem else 0)
                if take > 0:
                    client_buckets[rotated_k].append(cls_indices[offset : offset + take])
                offset += take

        client_indices: list[np.ndarray] = []
        for k in range(self.num_clients):
            merged = np.concatenate(client_buckets[k]).astype(np.int64)
            rng.shuffle(merged)
            client_indices.append(merged)
        return client_indices

    def _build_non_iid_indices(
        self,
        attack_types: np.ndarray,
        y_binary: np.ndarray,
        rng: np.random.Generator,
    ) -> tuple[list[np.ndarray], dict[str, Any]]:
        """Partition indices via Dirichlet(alpha=0.5) over Attack_type metadata."""
        unique_classes = sorted(np.unique(attack_types).tolist())
        class_indices_map = {
            cls_name: np.where(attack_types == cls_name)[0] for cls_name in unique_classes
        }
        for cls_name in unique_classes:
            rng.shuffle(class_indices_map[cls_name])

        max_attempts = 500
        chosen_allocations: dict[str, np.ndarray] | None = None
        chosen_probs: dict[str, list[float]] | None = None
        attempts_used = 0

        for attempt in range(1, max_attempts + 1):
            attempts_used = attempt
            allocations: dict[str, np.ndarray] = {}
            probs_record: dict[str, list[float]] = {}

            client_totals = np.zeros(self.num_clients, dtype=np.int64)
            client_benign = np.zeros(self.num_clients, dtype=np.int64)
            client_malicious = np.zeros(self.num_clients, dtype=np.int64)

            for cls_name in unique_classes:
                n_cls = len(class_indices_map[cls_name])
                probs = rng.dirichlet(np.full(self.num_clients, self.dirichlet_alpha, dtype=np.float64))
                counts = _allocate_counts_from_probs(n_cls, probs)
                allocations[cls_name] = counts
                probs_record[cls_name] = [round(float(p), 6) for p in probs]

                client_totals += counts
                if cls_name == "Normal":
                    client_benign += counts
                else:
                    client_malicious += counts

            if (
                int(client_totals.min()) >= self.min_client_total
                and int(client_benign.min()) >= self.min_client_benign
                and int(client_malicious.min()) >= self.min_client_malicious
            ):
                chosen_allocations = allocations
                chosen_probs = probs_record
                break

        if chosen_allocations is None or chosen_probs is None:
            raise RuntimeError(
                f"Failed to sample valid Dirichlet(alpha={self.dirichlet_alpha}) partition "
                f"within {max_attempts} attempts."
            )

        client_buckets: list[list[np.ndarray]] = [[] for _ in range(self.num_clients)]
        for cls_name in unique_classes:
            cls_idx_arr = class_indices_map[cls_name]
            counts = chosen_allocations[cls_name]
            offset = 0
            for k in range(self.num_clients):
                cnt = int(counts[k])
                if cnt > 0:
                    client_buckets[k].append(cls_idx_arr[offset : offset + cnt])
                offset += cnt
            assert offset == len(cls_idx_arr)

        client_indices: list[np.ndarray] = []
        for k in range(self.num_clients):
            merged = np.concatenate(client_buckets[k]).astype(np.int64)
            rng.shuffle(merged)
            client_indices.append(merged)

        dirichlet_info = {
            "alpha": self.dirichlet_alpha,
            "sampling_attempts_required": attempts_used,
            "constraints": {
                "min_client_total": self.min_client_total,
                "min_client_benign": self.min_client_benign,
                "min_client_malicious": self.min_client_malicious,
            },
            "rare_class_handling": (
                "Rare attack categories (e.g., MITM=364, Fingerprinting=702) are allocated "
                "using the same Dirichlet(alpha=0.5) draw via deterministic floor + largest-remainder "
                "rounding so exact sample counts sum cleanly with zero loss or duplication; clients "
                "may legitimately receive 0 or few samples of rare classes to reflect realistic Non-IID skew."
            ),
            "class_dirichlet_proportions": chosen_probs,
        }
        return client_indices, dirichlet_info

    def _save_experiment_partitions(
        self,
        experiment_name: str,
        seed: int,
        X_train: torch.Tensor,
        y_train: torch.Tensor,
        attack_types_arr: np.ndarray,
        feature_names: list[str],
        client_indices: list[np.ndarray],
        extra_meta: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Save 5 client .pt tensors and partition_metadata.json for one experiment."""
        exp_dir = self.splits_dir / experiment_name
        exp_dir.mkdir(parents=True, exist_ok=True)

        total_train = int(X_train.shape[0])

        # Verify strict disjoint partition covering 100% of training indices
        all_allocated = np.concatenate(client_indices)
        assert len(all_allocated) == total_train, (
            f"{experiment_name}: allocated {len(all_allocated)} != {total_train}"
        )
        unique_allocated = np.unique(all_allocated)
        assert len(unique_allocated) == total_train, (
            f"{experiment_name}: duplicate index allocation detected!"
        )
        assert int(unique_allocated[0]) == 0 and int(unique_allocated[-1]) == total_train - 1

        clients_meta: dict[str, Any] = {}
        sizes: list[int] = []

        for k, idx_np in enumerate(client_indices, start=1):
            client_id = f"client_{k}"
            idx_t = torch.from_numpy(idx_np)

            X_c = X_train[idx_t].contiguous().clone()
            y_c = y_train[idx_t].contiguous().clone()
            at_c = attack_types_arr[idx_np].tolist()

            assert X_c.dtype == torch.float32 and y_c.dtype == torch.float32
            assert X_c.shape == (len(idx_np), len(feature_names))
            assert y_c.shape == (len(idx_np), 1)
            assert not torch.isnan(X_c).any() and not torch.isinf(X_c).any()
            assert set(torch.unique(y_c).tolist()).issubset({0.0, 1.0})

            out_path = exp_dir / f"{client_id}.pt"
            payload = {
                "X": X_c,
                "y": y_c,
                "attack_type": at_c,
                "feature_names": feature_names,
                "client_id": client_id,
                "experiment": experiment_name,
                "sample_count": int(len(idx_np)),
            }
            torch.save(payload, out_path)

            n_c = int(len(idx_np))
            n_benign = int((y_c == 0.0).sum().item())
            n_mal = int((y_c == 1.0).sum().item())
            sizes.append(n_c)

            at_counts = dict(sorted(Counter(at_c).items(), key=lambda kv: (-kv[1], kv[0])))

            clients_meta[client_id] = {
                "file": str(out_path),
                "sample_count": n_c,
                "share_of_train_pct": round((n_c / total_train) * 100, 2),
                "benign_count": n_benign,
                "benign_pct": round((n_benign / n_c) * 100, 2),
                "malicious_count": n_mal,
                "malicious_pct": round((n_mal / n_c) * 100, 2),
                "attack_type_distribution": at_counts,
            }
            logger.info(
                "[%s] Saved %s: n=%d (Benign=%d [%.2f%%], Malicious=%d [%.2f%%]) -> %s",
                experiment_name.upper(),
                client_id,
                n_c,
                n_benign,
                clients_meta[client_id]["benign_pct"],
                n_mal,
                clients_meta[client_id]["malicious_pct"],
                out_path,
            )

            del X_c, y_c, at_c, payload

        metadata: dict[str, Any] = {
            "experiment": experiment_name,
            "source_split": str(self.processed_dir / "train.pt"),
            "source_sha256": self.preflight_report["splits"]["train"]["sha256"],
            "num_clients": self.num_clients,
            "random_seed": seed,
            "feature_dim": len(feature_names),
            "total_records_allocated": total_train,
            "records_lost": 0,
            "records_duplicated": 0,
            "all_training_records_allocated_once": True,
            "validation_or_test_included": False,
            "min_client_size": int(min(sizes)),
            "max_client_size": int(max(sizes)),
            "clients": clients_meta,
        }
        if extra_meta:
            metadata["strategy_details"] = extra_meta

        meta_out = exp_dir / "partition_metadata.json"
        with open(meta_out, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2)
        logger.info("Saved %s metadata to: %s", experiment_name.upper(), meta_out)

        return metadata

    def run(self) -> dict[str, Any]:
        """Run preflight checks, build IID and Non-IID client partitions, and verify isolation."""
        self.run_preflight()

        train_path = self.processed_dir / "train.pt"
        train_data = torch.load(train_path, weights_only=False)
        X_train: torch.Tensor = train_data["X"]
        y_train: torch.Tensor = train_data["y"]
        attack_types_arr = np.asarray(train_data["attack_type"], dtype=object)
        feature_names: list[str] = list(train_data["feature_names"])
        y_binary = y_train.numpy().ravel()

        # Experiment 1: IID
        logger.info("Creating 5 IID client partitions (seed=%d)...", self.iid_seed)
        iid_rng = np.random.default_rng(self.iid_seed)
        iid_indices = self._build_iid_indices(attack_types_arr, iid_rng)
        self.iid_metadata = self._save_experiment_partitions(
            experiment_name="iid",
            seed=self.iid_seed,
            X_train=X_train,
            y_train=y_train,
            attack_types_arr=attack_types_arr,
            feature_names=feature_names,
            client_indices=iid_indices,
            extra_meta={
                "strategy": "stratified_equal_split_on_attack_type",
                "description": (
                    "Each Attack_type stratum is shuffled deterministically and split across 5 "
                    "clients with balanced remainder rotation, yielding equal sample sizes and "
                    "identical benign/malicious and attack-category proportions."
                ),
            },
        )

        # Experiment 2: Non-IID (Dirichlet alpha=0.5)
        logger.info(
            "Creating 5 Non-IID client partitions (Dirichlet alpha=%.2f, seed=%d)...",
            self.dirichlet_alpha,
            self.non_iid_seed,
        )
        non_iid_rng = np.random.default_rng(self.non_iid_seed)
        non_iid_indices, dirichlet_info = self._build_non_iid_indices(
            attack_types_arr, y_binary, non_iid_rng
        )
        self.non_iid_metadata = self._save_experiment_partitions(
            experiment_name="non_iid",
            seed=self.non_iid_seed,
            X_train=X_train,
            y_train=y_train,
            attack_types_arr=attack_types_arr,
            feature_names=feature_names,
            client_indices=non_iid_indices,
            extra_meta={
                "strategy": "dirichlet_label_allocation",
                **dirichlet_info,
            },
        )

        # Post-check: Confirm original processed train/val/test files were completely untouched
        post_hashes = {
            sp: _file_sha256(self.processed_dir / f"{sp}.pt") for sp in ("train", "val", "test")
        }
        for sp in ("train", "val", "test"):
            expected_h = self.preflight_report["splits"][sp]["sha256"]
            assert post_hashes[sp] == expected_h, f"{sp}.pt checksum changed unexpectedly!"

        return {
            "metadata": {
                "phase": "Phase 1C – Federated Five-Client Data Partitioning",
                "execution_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "num_clients": self.num_clients,
                "iid_seed": self.iid_seed,
                "non_iid_seed": self.non_iid_seed,
                "dirichlet_alpha": self.dirichlet_alpha,
            },
            "preflight_verification": self.preflight_report,
            "data_isolation_verification": {
                "source_dataset": str(train_path),
                "processed_files_untouched": True,
                "post_execution_sha256": post_hashes,
                "val_test_distributed_to_clients": False,
                "iid_and_non_iid_isolated": True,
            },
            "iid": self.iid_metadata,
            "non_iid": self.non_iid_metadata,
        }

    def export_reports(
        self,
        report_dict: dict[str, Any],
        json_out: Path | str = "ml/experiments/partition_report.json",
        md_out: Path | str = "ml/experiments/partition_report.md",
    ) -> tuple[Path, Path]:
        """Save partition_report.json and partition_report.md."""
        j_path = Path(json_out)
        m_path = Path(md_out)
        j_path.parent.mkdir(parents=True, exist_ok=True)
        m_path.parent.mkdir(parents=True, exist_ok=True)

        with open(j_path, "w", encoding="utf-8") as f:
            json.dump(report_dict, f, indent=2)
        logger.info("Saved JSON partition report to: %s", j_path)

        meta = report_dict["metadata"]
        pre = report_dict["preflight_verification"]
        iso = report_dict["data_isolation_verification"]
        iid = report_dict["iid"]
        niid = report_dict["non_iid"]

        md: list[str] = []
        md.append("# CyberShield FL – Federated Five-Client Partitioning Report (Phase 1C)\n")
        md.append(f"**Execution Timestamp (UTC)**: `{meta['execution_timestamp_utc']}`  ")
        md.append(f"**Training Source**: `{iid['source_split']}` (`{iid['total_records_allocated']:,}` samples, `48` features)  ")
        md.append(f"**Clients**: `{meta['num_clients']}` (`client_1` to `client_5`)  ")
        md.append(f"**IID Seed**: `{meta['iid_seed']}` | **Non-IID Seed**: `{meta['non_iid_seed']}` | **Dirichlet Alpha**: `{meta['dirichlet_alpha']}`\n")
        md.append("---\n")

        md.append("## 1. Step 0 Preflight & Data Isolation Verification\n")
        ov = pre["cross_split_float32_overlap"]
        md.append(f"- **Preflight Status**: `{pre['status']}` (`48` consistent features across `train.pt`, `val.pt`, `test.pt`)")
        md.append(f"- **Cross-Split Float32 Vector Overlap**: `train∩val={ov['train_val']}`, `train∩test={ov['train_test']}`, `val∩test={ov['val_test']}`")
        md.append(f"- **Processed Files Untouched (SHA-256 Verified)**: `{iso['processed_files_untouched']}`")
        md.append(f"- **Validation / Test Samples in Clients**: `0` (`val_test_distributed_to_clients={iso['val_test_distributed_to_clients']}`)")
        md.append("- **Allocation Integrity**: Both IID and Non-IID allocate `1,548,357` records (`0` lost, `0` duplicated across clients).\n")

        def _render_table(title: str, exp_meta: dict[str, Any]) -> None:
            md.append(f"## {title}\n")
            md.append(
                f"- **Total Records Allocated**: `{exp_meta['total_records_allocated']:,}` "
                f"| **Min Client Size**: `{exp_meta['min_client_size']:,}` "
                f"| **Max Client Size**: `{exp_meta['max_client_size']:,}`\n"
            )
            md.append("| Client | Samples | Share | Benign | Benign % | Malicious | Malicious % | Attack Categories Present |")
            md.append("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |")
            for k in range(1, self.num_clients + 1):
                cid = f"client_{k}"
                c = exp_meta["clients"][cid]
                n_cats = sum(1 for v in c["attack_type_distribution"].values() if v > 0)
                md.append(
                    f"| `{cid}` | {c['sample_count']:,} | {c['share_of_train_pct']:.2f}% | "
                    f"{c['benign_count']:,} | {c['benign_pct']:.2f}% | "
                    f"{c['malicious_count']:,} | {c['malicious_pct']:.2f}% | {n_cats} / 15 |"
                )
            md.append("")

        _render_table("2. Experiment 1 — IID Five-Client Distribution", iid)
        _render_table("3. Experiment 2 — Non-IID Five-Client Distribution (Dirichlet α = 0.5)", niid)

        # Attack-category breakdown table for Non-IID (and note IID uniformity)
        md.append("## 4. Attack-Category (`Attack_type`) Distribution Summary\n")
        md.append("> `Attack_type` was used solely for partitioning and analysis; it is excluded from model inputs `X` (48 features) and binary targets `y`.\n")
        md.append("### Non-IID Per-Client `Attack_type` Counts (Dirichlet α = 0.5)\n")
        all_cats = sorted(iid["clients"]["client_1"]["attack_type_distribution"].keys())
        md.append("| `Attack_type` | `client_1` | `client_2` | `client_3` | `client_4` | `client_5` | Train Total |")
        md.append("| :--- | :---: | :---: | :---: | :---: | :---: | :---: |")
        for cat in all_cats:
            vals = [niid["clients"][f"client_{k}"]["attack_type_distribution"].get(cat, 0) for k in range(1, 6)]
            md.append(
                f"| `{cat}` | {vals[0]:,} | {vals[1]:,} | {vals[2]:,} | {vals[3]:,} | {vals[4]:,} | {sum(vals):,} |"
            )
        md.append("")

        niid_details = niid.get("strategy_details", {})
        md.append("### Rare Attack Category Handling\n")
        md.append(f"- {niid_details.get('rare_class_handling', '')}")
        md.append(f"- Dirichlet sampling attempts required to satisfy client binary coverage constraints: `{niid_details.get('sampling_attempts_required', 1)}`.\n")

        with open(m_path, "w", encoding="utf-8") as f:
            f.write("\n".join(md))
        logger.info("Saved Markdown partition report to: %s", m_path)
        return j_path, m_path


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Phase 1C Client Partitioner")
    parser.add_argument("--processed-dir", type=str, default="ml/data/processed")
    parser.add_argument("--artifacts-dir", type=str, default="ml/preprocessing/artifacts")
    parser.add_argument("--splits-dir", type=str, default="ml/data/splits")
    parser.add_argument("--num-clients", type=int, default=5)
    parser.add_argument("--iid-seed", type=int, default=42)
    parser.add_argument("--non-iid-seed", type=int, default=42)
    parser.add_argument("--alpha", type=float, default=0.5)
    parser.add_argument("--json-out", type=str, default="ml/experiments/partition_report.json")
    parser.add_argument("--md-out", type=str, default="ml/experiments/partition_report.md")
    args = parser.parse_args()

    partitioner = FederatedPartitioner(
        processed_dir=args.processed_dir,
        artifacts_dir=args.artifacts_dir,
        splits_dir=args.splits_dir,
        num_clients=args.num_clients,
        iid_seed=args.iid_seed,
        non_iid_seed=args.non_iid_seed,
        dirichlet_alpha=args.alpha,
    )
    report = partitioner.run()
    partitioner.export_reports(report, json_out=args.json_out, md_out=args.md_out)
    print("\nPhase 1C Federated Partitioning completed successfully!")


if __name__ == "__main__":
    main()
