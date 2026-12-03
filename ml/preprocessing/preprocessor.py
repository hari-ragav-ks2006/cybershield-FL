"""CyberShield FL - Leakage-Aware Preprocessing Pipeline (Phase 1B).

Executes end-to-end, memory-efficient preprocessing on Edge-IIoTset:
1. Feature audit and exclusion (4 constant, 6 temporal/identity leakage,
   3 individually investigated suspicious features, 6 misaligned/quasi-constant DNS,
   5 unstructured/quasi-constant payload columns; 37 features retained)
2. Deterministic duplicate audit (exact full-row, timestamp-independent, retained-feature)
   and label-conflict verification across duplicate groups
3. Group-aware stratified splitting (70% Train, 15% Val, 15% Test) preventing
   duplicate feature vectors from crossing splits
4. Train-only fitting of StandardScaler (32 numerical) and OneHotEncoder
   (5 categorical, infrequent_if_exist with min_frequency=10 across 100% of training rows)
5. Reusable `.transform()` interface saved in fitted `preprocessor.joblib`
6. Saves processed PyTorch float32 tensors and comprehensive JSON/Markdown reports
"""

from __future__ import annotations

import argparse
from collections import Counter
import csv
from datetime import datetime, timezone
import hashlib
import json
import logging
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.preprocessing import OneHotEncoder, StandardScaler
import torch

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

# Feature Definition Constants (Total 61 raw features -> 24 excluded, 37 retained)
EXCLUDED_CONSTANT = [
    "icmp.unused",
    "http.tls_port",
    "dns.qry.type",
    "mqtt.msg_decoded_as",
]

EXCLUDED_TEMPORAL_AND_IDENTITY_LEAKAGE = [
    "frame.time",
    "ip.src_host",
    "ip.dst_host",
    "arp.src.proto_ipv4",
    "arp.dst.proto_ipv4",
    "http.request.full_uri",
]

EXCLUDED_SUSPICIOUS_INVESTIGATED = [
    "tcp.srcport",
    "tcp.dstport",
    "tcp.payload",
]

EXCLUDED_CORRUPTED_DNS = [
    "dns.qry.name",
    "dns.qry.name.len",
    "dns.qry.qu",
    "dns.retransmission",
    "dns.retransmit_request",
    "dns.retransmit_request_in",
]

EXCLUDED_UNSTRUCTURED_PAYLOADS = [
    "http.file_data",
    "http.request.uri.query",
    "http.referer",
    "tcp.options",
    "mqtt.msg",
]

ALL_EXCLUDED_FEATURES = (
    EXCLUDED_CONSTANT
    + EXCLUDED_TEMPORAL_AND_IDENTITY_LEAKAGE
    + EXCLUDED_SUSPICIOUS_INVESTIGATED
    + EXCLUDED_CORRUPTED_DNS
    + EXCLUDED_UNSTRUCTURED_PAYLOADS
)

RETAINED_NUMERICAL = [
    "arp.opcode",
    "arp.hw.size",
    "icmp.checksum",
    "icmp.seq_le",
    "icmp.transmit_timestamp",
    "http.content_length",
    "http.response",
    "tcp.ack",
    "tcp.ack_raw",
    "tcp.checksum",
    "tcp.connection.fin",
    "tcp.connection.rst",
    "tcp.connection.syn",
    "tcp.connection.synack",
    "tcp.flags",
    "tcp.flags.ack",
    "tcp.len",
    "tcp.seq",
    "udp.port",
    "udp.stream",
    "udp.time_delta",
    "mqtt.conflag.cleansess",
    "mqtt.conflags",
    "mqtt.hdrflags",
    "mqtt.len",
    "mqtt.msgtype",
    "mqtt.proto_len",
    "mqtt.topic_len",
    "mqtt.ver",
    "mbtcp.len",
    "mbtcp.trans_id",
    "mbtcp.unit_id",
]

RETAINED_CATEGORICAL = [
    "http.request.method",
    "http.request.version",
    "mqtt.conack.flags",
    "mqtt.protoname",
    "mqtt.topic",
]

TARGET_BINARY = "Attack_label"
TARGET_MULTICLASS = "Attack_type"


def _normalize_cat_token(val: Any) -> str:
    """Normalize single categorical token consistently with vectorized pandas cleaning."""
    s = str(val).strip()
    if s in ("0.0", "0", "", "nan", "None"):
        return "None"
    return s


def normalize_categorical_series(series: pd.Series) -> pd.Series:
    """Normalize categorical string values, converting zeros/blanks/NaNs to 'None'."""
    s = series.astype(str).str.strip()
    return s.replace({"0.0": "None", "0": "None", "": "None", "nan": "None"})


def _stable_digest(values: list[str] | tuple[str, ...]) -> bytes:
    """Compute a deterministic 64-bit Blake2b digest for an ordered sequence of tokens."""
    joined = "\x1f".join(values)
    return hashlib.blake2b(joined.encode("utf-8", errors="replace"), digest_size=8).digest()


class CyberShieldPreprocessor:
    """End-to-end leakage-aware preprocessor for CyberShield FL."""

    def __init__(
        self,
        raw_csv_path: Path | str = "ml/data/raw/DNN-EdgeIIoT-dataset.csv",
        processed_dir: Path | str = "ml/data/processed",
        artifacts_dir: Path | str = "ml/preprocessing/artifacts",
        chunk_size: int = 250000,
        random_seed: int = 42,
        min_category_frequency: int = 10,
    ) -> None:
        self.raw_csv_path = Path(raw_csv_path)
        self.processed_dir = Path(processed_dir)
        self.artifacts_dir = Path(artifacts_dir)
        self.chunk_size = chunk_size
        self.random_seed = random_seed
        self.min_category_frequency = min_category_frequency

        self.scaler = StandardScaler()
        self.encoder = OneHotEncoder(
            sparse_output=False,
            handle_unknown="infrequent_if_exist",
            min_frequency=min_category_frequency,
        )

        self.numerical_cols = list(RETAINED_NUMERICAL)
        self.categorical_cols = list(RETAINED_CATEGORICAL)
        self.retained_cols = self.numerical_cols + self.categorical_cols

        self.feature_names_out: list[str] = []
        self.split_stats: dict[str, Any] = {}
        self.duplicate_stats: dict[str, Any] = {}
        self.report_data: dict[str, Any] = {}

    def _clean_numerical_df(self, df: pd.DataFrame) -> np.ndarray:
        """Convert numerical columns safely to float32, replacing NaN/Inf with 0.0."""
        num_df = df[self.numerical_cols].apply(pd.to_numeric, errors="coerce")
        num_df = num_df.replace([np.inf, -np.inf], np.nan).fillna(0.0)
        return num_df.values.astype(np.float32)

    def _normalize_categoricals(self, df: pd.DataFrame) -> pd.DataFrame:
        """Apply categorical string normalization on retained categorical columns."""
        df_cat = df[self.categorical_cols].copy()
        for c in self.categorical_cols:
            df_cat[c] = normalize_categorical_series(df_cat[c])
        return df_cat

    def transform(self, df: pd.DataFrame) -> np.ndarray:
        """Transform raw feature DataFrame using fitted scaler and encoder."""
        if not hasattr(self.scaler, "mean_") or not hasattr(self.encoder, "categories_"):
            raise RuntimeError("Preprocessor must be fitted before calling transform().")

        df_clean = df.copy()
        df_clean.columns = [c.strip() for c in df_clean.columns]

        num_arr = self._clean_numerical_df(df_clean)
        num_scaled = self.scaler.transform(num_arr).astype(np.float32)

        cat_norm = self._normalize_categoricals(df_clean)
        cat_encoded = self.encoder.transform(cat_norm).astype(np.float32)

        features = np.hstack([num_scaled, cat_encoded]).astype(np.float32)
        if np.isnan(features).any() or np.isinf(features).any():
            raise ValueError("Transformed features contain NaN or Inf values.")
        return features

    def run_pipeline(self) -> dict[str, Any]:
        """Execute full streaming preprocessing pipeline."""
        if not self.raw_csv_path.is_file():
            raise FileNotFoundError(f"Raw CSV not found at: {self.raw_csv_path}")

        self.processed_dir.mkdir(parents=True, exist_ok=True)
        self.artifacts_dir.mkdir(parents=True, exist_ok=True)

        logger.info("Starting Phase 1B preprocessing on: %s", self.raw_csv_path.name)

        # ----------------------------------------------------------------------
        # Pass 1: Deterministic Duplicate Audit & Group-Aware Stratified Splitting
        # ----------------------------------------------------------------------
        logger.info("Pass 1: Auditing duplicates, label conflicts, and computing group splits...")
        row_ret_sigs: list[bytes] = []
        exact_seen: set[bytes] = set()
        exact_dups = 0

        no_time_labels: dict[bytes, int] = {}
        no_time_dups = 0
        no_time_conflicts: set[bytes] = set()

        ret_group_counts: dict[bytes, list[int]] = {}
        ret_dups = 0

        total_rows = 0

        with open(self.raw_csv_path, "r", encoding="utf-8", errors="replace", newline="") as f:
            reader = csv.reader(f)
            header = [c.strip() for c in next(reader)]

            time_idx = header.index("frame.time")
            bin_idx = header.index(TARGET_BINARY)
            multi_idx = header.index(TARGET_MULTICLASS)

            non_time_feat_indices = [
                i for i in range(len(header)) if i not in (time_idx, bin_idx, multi_idx)
            ]
            ret_num_indices = [header.index(c) for c in self.numerical_cols]
            ret_cat_indices = [header.index(c) for c in self.categorical_cols]

            for row in reader:
                if len(row) != len(header):
                    raise ValueError(
                        f"Malformed CSV row {total_rows + 1}: expected {len(header)} cols, got {len(row)}"
                    )
                total_rows += 1
                lbl = int(float(row[bin_idx]))

                # 1) Exact full-row duplicate check (all 63 columns)
                h_exact = _stable_digest(row)
                if h_exact in exact_seen:
                    exact_dups += 1
                else:
                    exact_seen.add(h_exact)

                # 2) Timestamp-independent raw feature duplicate check (60 features)
                h_nt = _stable_digest([row[i] for i in non_time_feat_indices])
                if h_nt in no_time_labels:
                    no_time_dups += 1
                    if no_time_labels[h_nt] != lbl:
                        no_time_conflicts.add(h_nt)
                else:
                    no_time_labels[h_nt] = lbl

                # 3) Retained 37-feature signature (with normalized categoricals & numericals)
                ret_tokens = [
                    "0.0" if row[i].strip() in ("0", "0.0", "") else row[i].strip()
                    for i in ret_num_indices
                ] + [_normalize_cat_token(row[i]) for i in ret_cat_indices]
                h_ret = _stable_digest(ret_tokens)
                row_ret_sigs.append(h_ret)

                if h_ret in ret_group_counts:
                    ret_dups += 1
                    ret_group_counts[h_ret][lbl] += 1
                else:
                    counts = [0, 0]
                    counts[lbl] = 1
                    ret_group_counts[h_ret] = counts

        total_unique_no_time = len(no_time_labels)
        total_unique_ret = len(ret_group_counts)
        n_no_time_conflicts = len(no_time_conflicts)

        pure_benign_groups: list[bytes] = []
        pure_attack_groups: list[bytes] = []
        mixed_conflict_groups: list[bytes] = []
        conflict_benign_rows = 0
        conflict_attack_rows = 0

        for sig, (c0, c1) in ret_group_counts.items():
            if c0 > 0 and c1 > 0:
                mixed_conflict_groups.append(sig)
                conflict_benign_rows += c0
                conflict_attack_rows += c1
            elif c0 > 0:
                pure_benign_groups.append(sig)
            else:
                pure_attack_groups.append(sig)

        n_ret_conflicts = len(mixed_conflict_groups)
        conflict_total_rows = conflict_benign_rows + conflict_attack_rows

        # Free temporary audit sets immediately to preserve memory
        del exact_seen, no_time_labels, no_time_conflicts, ret_group_counts

        logger.info(
            "Duplicate audit (%d rows): exact=%d | no_time_dups=%d (conflicts=%d) | "
            "retained_dups=%d (unique_groups=%d, conflicting_groups=%d spanning %d rows)",
            total_rows,
            exact_dups,
            no_time_dups,
            n_no_time_conflicts,
            ret_dups,
            total_unique_ret,
            n_ret_conflicts,
            conflict_total_rows,
        )

        self.duplicate_stats = {
            "total_rows": total_rows,
            "exact_full_row_duplicates": exact_dups,
            "timestamp_independent_unique_groups": total_unique_no_time,
            "timestamp_independent_duplicates": no_time_dups,
            "timestamp_independent_conflicting_groups": n_no_time_conflicts,
            "retained_feature_unique_groups": total_unique_ret,
            "retained_feature_duplicates": ret_dups,
            "retained_feature_duplicate_pct": round((ret_dups / total_rows) * 100, 2),
            "retained_feature_conflicting_groups": n_ret_conflicts,
            "retained_feature_conflicting_rows": conflict_total_rows,
            "retained_feature_conflicting_benign_rows": conflict_benign_rows,
            "retained_feature_conflicting_malicious_rows": conflict_attack_rows,
            "handling_policy": (
                "Duplicate records are preserved (not blindly deleted) to reflect real traffic volume, "
                "and assigned atomically via group-aware 3-stratum splitting (pure_benign, pure_attack, "
                "mixed_conflict) so zero feature vectors cross train, val, and test."
            ),
            "split_crossing_prevention": (
                "Deterministic Blake2b group-aware stratified assignment ensures 0 duplicate "
                "feature groups cross between train, val, and test."
            ),
        }

        # Partition retained-feature groups across 3 strata (70 / 15 / 15)
        rng = np.random.RandomState(self.random_seed)
        pure_benign_groups.sort()
        pure_attack_groups.sort()
        mixed_conflict_groups.sort()
        rng.shuffle(pure_benign_groups)
        rng.shuffle(pure_attack_groups)
        rng.shuffle(mixed_conflict_groups)

        def _assign_group_splits(g_list: list[bytes]) -> dict[bytes, int]:
            n = len(g_list)
            t_end = int(0.70 * n)
            v_end = int(0.85 * n)
            m: dict[bytes, int] = {}
            for g in g_list[:t_end]:
                m[g] = 0  # Train
            for g in g_list[t_end:v_end]:
                m[g] = 1  # Val
            for g in g_list[v_end:]:
                m[g] = 2  # Test
            return m

        group_split = {
            **_assign_group_splits(pure_benign_groups),
            **_assign_group_splits(pure_attack_groups),
            **_assign_group_splits(mixed_conflict_groups),
        }
        del pure_benign_groups, pure_attack_groups, mixed_conflict_groups

        split_assignments = np.array([group_split[sig] for sig in row_ret_sigs], dtype=np.int8)
        del row_ret_sigs, group_split

        n_train_total = int((split_assignments == 0).sum())
        n_val_total = int((split_assignments == 1).sum())
        n_test_total = int((split_assignments == 2).sum())

        logger.info(
            "Group-aware stratified assignment: Train=%d (%.2f%%), Val=%d (%.2f%%), Test=%d (%.2f%%)",
            n_train_total,
            (n_train_total / total_rows) * 100,
            n_val_total,
            (n_val_total / total_rows) * 100,
            n_test_total,
            (n_test_total / total_rows) * 100,
        )

        # ----------------------------------------------------------------------
        # Pass 1B: Fit StandardScaler & OneHotEncoder strictly on 100% of Train
        # ----------------------------------------------------------------------
        logger.info("Pass 1B: Fitting StandardScaler and OneHotEncoder strictly on 100% of Train...")
        cols_needed = self.retained_cols + [TARGET_BINARY, TARGET_MULTICLASS]
        train_cat_tuple_counts: Counter[tuple[str, ...]] = Counter()

        reader = pd.read_csv(
            self.raw_csv_path,
            chunksize=self.chunk_size,
            low_memory=False,
            usecols=cols_needed,
        )

        row_offset = 0
        for chunk in reader:
            chunk.columns = [c.strip() for c in chunk.columns]
            chunk_len = len(chunk)
            chunk_splits = split_assignments[row_offset : row_offset + chunk_len]
            row_offset += chunk_len

            train_mask = chunk_splits == 0
            if train_mask.any():
                train_chunk = chunk[train_mask]

                # 1) Partial-fit StandardScaler on cleaned numerical features
                num_vals = self._clean_numerical_df(train_chunk)
                self.scaler.partial_fit(num_vals)

                # 2) Accumulate exact categorical value-tuple counts over 100% of Train rows
                cat_clean = self._normalize_categoricals(train_chunk)
                vc = cat_clean.value_counts()
                for tup, cnt in vc.items():
                    train_cat_tuple_counts[tup] += int(cnt)

        if row_offset != total_rows:
            raise RuntimeError(f"Row count mismatch in Pass 1B: {row_offset} vs {total_rows}")

        # Reconstruct compact frequency-preserving training table for OneHotEncoder.fit()
        # Preserves exact frequencies up to max(50, min_frequency * 5) per unique tuple
        # so infrequent_if_exist threshold is 100% exact using < 1,000 rows in memory.
        cap = max(50, self.min_category_frequency * 5)
        expanded_rows: list[tuple[str, ...]] = []
        for tup, cnt in sorted(train_cat_tuple_counts.items()):
            expanded_rows.extend([tup] * min(cnt, cap))

        df_train_cat_fit = pd.DataFrame(expanded_rows, columns=self.categorical_cols)
        self.encoder.fit(df_train_cat_fit)

        encoded_cat_names = list(self.encoder.get_feature_names_out(self.categorical_cols))
        self.feature_names_out = self.numerical_cols + encoded_cat_names
        total_feature_dim = len(self.feature_names_out)
        logger.info(
            "Fitted transformers on %d training rows. Final dimension: %d (%d numerical + %d one-hot)",
            int(self.scaler.n_samples_seen_),
            total_feature_dim,
            len(self.numerical_cols),
            len(encoded_cat_names),
        )

        # ----------------------------------------------------------------------
        # Pass 2: Streaming Transform & Save Train, Val, Test PyTorch Tensors
        # ----------------------------------------------------------------------
        logger.info("Pass 2: Transforming and saving Train, Val, and Test splits...")
        split_X: dict[str, list[np.ndarray]] = {"train": [], "val": [], "test": []}
        split_y: dict[str, list[np.ndarray]] = {"train": [], "val": [], "test": []}
        split_threat: dict[str, list[np.ndarray]] = {"train": [], "val": [], "test": []}

        reader = pd.read_csv(
            self.raw_csv_path,
            chunksize=self.chunk_size,
            low_memory=False,
            usecols=cols_needed,
        )

        row_offset = 0
        for chunk in reader:
            chunk.columns = [c.strip() for c in chunk.columns]
            chunk_len = len(chunk)
            chunk_splits = split_assignments[row_offset : row_offset + chunk_len]
            row_offset += chunk_len

            chunk_features = self.transform(chunk)
            chunk_y = pd.to_numeric(chunk[TARGET_BINARY], errors="raise").values.astype(np.float32)
            chunk_threat = chunk[TARGET_MULTICLASS].astype(str).values

            train_mask = chunk_splits == 0
            val_mask = chunk_splits == 1
            test_mask = chunk_splits == 2

            if train_mask.any():
                split_X["train"].append(chunk_features[train_mask])
                split_y["train"].append(chunk_y[train_mask])
                split_threat["train"].append(chunk_threat[train_mask])

            if val_mask.any():
                split_X["val"].append(chunk_features[val_mask])
                split_y["val"].append(chunk_y[val_mask])
                split_threat["val"].append(chunk_threat[val_mask])

            if test_mask.any():
                split_X["test"].append(chunk_features[test_mask])
                split_y["test"].append(chunk_y[test_mask])
                split_threat["test"].append(chunk_threat[test_mask])

        # Stack transformed split arrays cleanly in float32
        X_map: dict[str, np.ndarray] = {}
        y_map: dict[str, np.ndarray] = {}
        th_map: dict[str, np.ndarray] = {}
        for sp in ["train", "val", "test"]:
            X_map[sp] = np.ascontiguousarray(np.vstack(split_X[sp]), dtype=np.float32)
            y_map[sp] = np.concatenate(split_y[sp]).astype(np.float32)
            th_map[sp] = np.concatenate(split_threat[sp])
            split_X[sp] = []
            split_y[sp] = []
            split_threat[sp] = []

        # Reconcile any float32-quantization or OHE-bucketing collisions across splits
        # Rule: any transformed float32 vector appearing in train_init stays in train_final
        # so zero validation or test samples were ever seen during scaler/encoder fitting.
        row_dtype = np.dtype((np.void, total_feature_dim * 4))

        def _row_view(arr: np.ndarray) -> np.ndarray:
            return np.ascontiguousarray(arr).view(row_dtype).ravel()

        v_tr = _row_view(X_map["train"])
        v_va = _row_view(X_map["val"])
        v_te = _row_view(X_map["test"])

        inter_tv = np.intersect1d(v_tr, v_va)
        inter_tt = np.intersect1d(v_tr, v_te)
        inter_vt = np.intersect1d(v_va, v_te)

        # Audit pre-reconciliation overlapping vectors and label agreement
        def _count_overlap_conflicts(inter_vecs: np.ndarray) -> int:
            if len(inter_vecs) == 0:
                return 0
            conflicts = 0
            m_tr = np.isin(v_tr, inter_vecs)
            m_va = np.isin(v_va, inter_vecs)
            m_te = np.isin(v_te, inter_vecs)
            comb_v = np.concatenate([v_tr[m_tr], v_va[m_va], v_te[m_te]])
            comb_y = np.concatenate([y_map["train"][m_tr], y_map["val"][m_va], y_map["test"][m_te]])
            for vec in inter_vecs:
                if len(np.unique(comb_y[comb_v == vec])) > 1:
                    conflicts += 1
            return conflicts

        all_pre_inter = np.unique(np.concatenate([inter_tv, inter_tt, inter_vt]))
        pre_conflict_count = _count_overlap_conflicts(all_pre_inter)
        pre_overlap_stats = {
            "train_val_unique_vectors": int(len(inter_tv)),
            "train_val_train_rows": int(np.isin(v_tr, inter_tv).sum()),
            "train_val_val_rows": int(np.isin(v_va, inter_tv).sum()),
            "train_test_unique_vectors": int(len(inter_tt)),
            "train_test_train_rows": int(np.isin(v_tr, inter_tt).sum()),
            "train_test_test_rows": int(np.isin(v_te, inter_tt).sum()),
            "val_test_unique_vectors": int(len(inter_vt)),
            "val_test_val_rows": int(np.isin(v_va, inter_vt).sum()),
            "val_test_test_rows": int(np.isin(v_te, inter_vt).sum()),
            "conflicting_label_vectors": int(pre_conflict_count),
        }
        logger.info(
            "Pre-reconciliation float32 overlap: train∩val=%d (%d val rows), "
            "train∩test=%d (%d test rows), val∩test=%d, conflicting_label_vectors=%d",
            pre_overlap_stats["train_val_unique_vectors"],
            pre_overlap_stats["train_val_val_rows"],
            pre_overlap_stats["train_test_unique_vectors"],
            pre_overlap_stats["train_test_test_rows"],
            pre_overlap_stats["val_test_unique_vectors"],
            pre_conflict_count,
        )

        # Move val/test rows colliding with train into train atomically
        va_to_tr = np.isin(v_va, inter_tv)
        te_to_tr = np.isin(v_te, inter_tt)
        if va_to_tr.any() or te_to_tr.any():
            extra_X = [X_map["train"]]
            extra_y = [y_map["train"]]
            extra_th = [th_map["train"]]
            if va_to_tr.any():
                extra_X.append(X_map["val"][va_to_tr])
                extra_y.append(y_map["val"][va_to_tr])
                extra_th.append(th_map["val"][va_to_tr])
                keep_va = ~va_to_tr
                X_map["val"] = np.ascontiguousarray(X_map["val"][keep_va])
                y_map["val"] = y_map["val"][keep_va]
                th_map["val"] = th_map["val"][keep_va]
            if te_to_tr.any():
                extra_X.append(X_map["test"][te_to_tr])
                extra_y.append(y_map["test"][te_to_tr])
                extra_th.append(th_map["test"][te_to_tr])
                keep_te = ~te_to_tr
                X_map["test"] = np.ascontiguousarray(X_map["test"][keep_te])
                y_map["test"] = y_map["test"][keep_te]
                th_map["test"] = th_map["test"][keep_te]
            X_map["train"] = np.ascontiguousarray(np.vstack(extra_X), dtype=np.float32)
            y_map["train"] = np.concatenate(extra_y).astype(np.float32)
            th_map["train"] = np.concatenate(extra_th)

        # Resolve any remaining val∩test collisions (never seen by train/scaler) deterministically
        v_va = _row_view(X_map["val"])
        v_te = _row_view(X_map["test"])
        rem_vt = np.intersect1d(v_va, v_te)
        if len(rem_vt) > 0:
            to_val_vecs = []
            to_test_vecs = []
            for vec in rem_vt:
                digest = hashlib.blake2b(bytes(vec), digest_size=4).digest()
                if int.from_bytes(digest, "little") % 2 == 0:
                    to_val_vecs.append(vec)
                else:
                    to_test_vecs.append(vec)
            if to_val_vecs:
                arr_v = np.array(to_val_vecs, dtype=row_dtype)
                m_te_move = np.isin(v_te, arr_v)
                X_map["val"] = np.ascontiguousarray(np.vstack([X_map["val"], X_map["test"][m_te_move]]))
                y_map["val"] = np.concatenate([y_map["val"], y_map["test"][m_te_move]])
                th_map["val"] = np.concatenate([th_map["val"], th_map["test"][m_te_move]])
                keep_te = ~m_te_move
                X_map["test"] = np.ascontiguousarray(X_map["test"][keep_te])
                y_map["test"] = y_map["test"][keep_te]
                th_map["test"] = th_map["test"][keep_te]
                v_va = _row_view(X_map["val"])
                v_te = _row_view(X_map["test"])
            if to_test_vecs:
                arr_t = np.array(to_test_vecs, dtype=row_dtype)
                m_va_move = np.isin(v_va, arr_t)
                X_map["test"] = np.ascontiguousarray(np.vstack([X_map["test"], X_map["val"][m_va_move]]))
                y_map["test"] = np.concatenate([y_map["test"], y_map["val"][m_va_move]])
                th_map["test"] = np.concatenate([th_map["test"], th_map["val"][m_va_move]])
                keep_va = ~m_va_move
                X_map["val"] = np.ascontiguousarray(X_map["val"][keep_va])
                y_map["val"] = y_map["val"][keep_va]
                th_map["val"] = th_map["val"][keep_va]

        # Final verification: zero cross-split overlap and zero lost records
        v_tr = _row_view(X_map["train"])
        v_va = _row_view(X_map["val"])
        v_te = _row_view(X_map["test"])
        overlap_tv = int(len(np.intersect1d(v_tr, v_va)))
        overlap_tt = int(len(np.intersect1d(v_tr, v_te)))
        overlap_vt = int(len(np.intersect1d(v_va, v_te)))
        del v_tr, v_va, v_te

        assert overlap_tv == 0 and overlap_tt == 0 and overlap_vt == 0, (
            f"Cross-split transformed overlap still exists: tv={overlap_tv}, tt={overlap_tt}, vt={overlap_vt}"
        )
        assert (
            len(y_map["train"]) + len(y_map["val"]) + len(y_map["test"]) == total_rows
        ), "Record count mismatch after reconciliation!"

        logger.info(
            "Post-reconciliation cross-split float32 overlap: train∩val=%d, train∩test=%d, val∩test=%d",
            overlap_tv,
            overlap_tt,
            overlap_vt,
        )
        self.duplicate_stats["pre_reconciliation_transformed_overlap"] = pre_overlap_stats
        self.duplicate_stats["transformed_cross_split_overlap"] = {
            "train_val": overlap_tv,
            "train_test": overlap_tt,
            "val_test": overlap_vt,
        }
        self.duplicate_stats["reconciliation_policy"] = (
            "Any final float32 model vector colliding with the initial training split was bound "
            "atomically to Train (preserving strict train-only fitting of scaler/encoder with 0 "
            "val/test samples seen during fit), and any val∩test collisions are isolated atomically."
        )

        # Save verified PyTorch tensors
        split_records: dict[str, dict[str, Any]] = {}
        for sp in ["train", "val", "test"]:
            X_arr = X_map[sp]
            y_arr = y_map[sp]
            threat_arr = th_map[sp]

            assert not np.isnan(X_arr).any(), f"NaN values detected in {sp} split!"
            assert not np.isinf(X_arr).any(), f"Infinite values detected in {sp} split!"
            assert set(np.unique(y_arr).tolist()).issubset({0.0, 1.0}), f"Invalid labels in {sp}!"

            n_samples = len(y_arr)
            n_benign = int((y_arr == 0.0).sum())
            n_attack = int((y_arr == 1.0).sum())

            pt_path = self.processed_dir / f"{sp}.pt"
            torch_data = {
                "X": torch.from_numpy(X_arr),
                "y": torch.from_numpy(y_arr).unsqueeze(1),
                "attack_type": threat_arr.tolist(),
                "feature_names": self.feature_names_out,
                "split_name": sp,
                "sample_count": n_samples,
            }
            torch.save(torch_data, pt_path)
            logger.info("Saved %s split: %d samples to %s", sp.upper(), n_samples, pt_path.name)

            split_records[sp] = {
                "file": pt_path.name,
                "sample_count": n_samples,
                "share_pct": round((n_samples / total_rows) * 100, 2),
                "benign_count": n_benign,
                "benign_pct": round((n_benign / n_samples) * 100, 2),
                "malicious_count": n_attack,
                "malicious_pct": round((n_attack / n_samples) * 100, 2),
                "imbalance_ratio": f"{round(n_benign / max(1, n_attack), 2)} : 1",
            }

        self.split_stats = split_records

        # ----------------------------------------------------------------------
        # Save Fitted Preprocessing Artifacts
        # ----------------------------------------------------------------------
        logger.info("Saving fitted preprocessing artifacts and metadata...")
        scaler_path = self.artifacts_dir / "scaler.joblib"
        encoder_path = self.artifacts_dir / "encoder.joblib"
        names_path = self.artifacts_dir / "feature_names.json"
        prep_path = self.artifacts_dir / "preprocessor.joblib"

        joblib.dump(self.scaler, scaler_path)
        joblib.dump(self.encoder, encoder_path)

        with open(names_path, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "total_features": len(self.feature_names_out),
                    "input_dim": len(self.feature_names_out),
                    "numerical_features_count": len(self.numerical_cols),
                    "categorical_onehot_count": len(encoded_cat_names),
                    "feature_names": self.feature_names_out,
                    "retained_raw_numerical": self.numerical_cols,
                    "retained_raw_categorical": self.categorical_cols,
                },
                f,
                indent=2,
            )

        self.report_data = {
            "metadata": {
                "phase": "Phase 1B – Leakage-Aware Data Preprocessing",
                "execution_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "dataset_name": "Edge-IIoTset (DNN-EdgeIIoT-dataset.csv)",
                "raw_file": self.raw_csv_path.name,
                "raw_file_size_bytes": self.raw_csv_path.stat().st_size,
                "raw_total_rows": total_rows,
                "raw_total_columns": 63,
                "processed_total_features": len(self.feature_names_out),
                "scaler_samples_fitted": int(self.scaler.n_samples_seen_),
                "random_seed": self.random_seed,
            },
            "feature_selection_summary": {
                "total_raw_features": 61,
                "total_excluded_features": len(ALL_EXCLUDED_FEATURES),
                "total_retained_raw_features": len(self.retained_cols),
                "final_transformed_feature_dim": len(self.feature_names_out),
                "excluded_breakdown": {
                    "zero_variance_constant": EXCLUDED_CONSTANT,
                    "temporal_and_identity_leakage": EXCLUDED_TEMPORAL_AND_IDENTITY_LEAKAGE,
                    "suspicious_investigated_exclusions": EXCLUDED_SUSPICIOUS_INVESTIGATED,
                    "corrupted_and_misaligned_dns": EXCLUDED_CORRUPTED_DNS,
                    "unstructured_high_cardinality_payloads": EXCLUDED_UNSTRUCTURED_PAYLOADS,
                },
                "retained_breakdown": {
                    "numerical_features": self.numerical_cols,
                    "categorical_features": self.categorical_cols,
                },
            },
            "duplicate_handling_and_grouping": self.duplicate_stats,
            "dataset_splits": split_records,
            "class_imbalance": {
                "train_imbalance_ratio": split_records["train"]["imbalance_ratio"],
                "recommendation": (
                    "BCEWithLogitsLoss with pos_weight = (n_benign / n_malicious) "
                    f"≈ {round(split_records['train']['benign_count'] / split_records['train']['malicious_count'], 2)} "
                    "recommended during PyTorch training to preserve real class distribution without SMOTE."
                ),
            },
            "artifacts_created": {
                "train_pt": str(self.processed_dir / "train.pt"),
                "val_pt": str(self.processed_dir / "val.pt"),
                "test_pt": str(self.processed_dir / "test.pt"),
                "scaler": str(scaler_path),
                "encoder": str(encoder_path),
                "preprocessor": str(prep_path),
                "feature_names_json": str(names_path),
            },
        }

        # Dump fitted self LAST so report_data/split_stats/feature_names_out are populated
        joblib.dump(self, prep_path)

        with open(self.processed_dir / "processed_metadata.json", "w", encoding="utf-8") as f:
            json.dump(self.report_data, f, indent=2)

        return self.report_data

    def export_json_report(self, out_path: Path | str = "ml/experiments/preprocessing_report.json") -> Path:
        """Export structured preprocessing report to JSON."""
        path = Path(out_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.report_data, f, indent=2)
        logger.info("Saved JSON preprocessing report to: %s", path)
        return path

    def export_markdown_report(self, out_path: Path | str = "ml/experiments/preprocessing_report.md") -> Path:
        """Export comprehensive Markdown report."""
        path = Path(out_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        r = self.report_data
        meta = r.get("metadata", {})
        fsel = r.get("feature_selection_summary", {})
        splits = r.get("dataset_splits", {})
        dups = r.get("duplicate_handling_and_grouping", {})
        imb = r.get("class_imbalance", {})

        md: list[str] = []
        md.append("# CyberShield FL – Preprocessing Execution Report (Phase 1B)\n")
        md.append(f"**Execution Timestamp (UTC)**: `{meta.get('execution_timestamp_utc')}`  ")
        md.append(f"**Raw Dataset File**: `{meta.get('raw_file')}` (`{meta.get('raw_file_size_bytes', 0):,}` bytes)  ")
        md.append(f"**Total Raw Records**: `{meta.get('raw_total_rows', 0):,}`  ")
        md.append(f"**Raw Features Evaluated**: `{fsel.get('total_raw_features', 0)}` non-target columns  ")
        md.append(f"**Excluded Features**: `{fsel.get('total_excluded_features', 0)}` columns  ")
        md.append(f"**Retained Raw Features**: `{fsel.get('total_retained_raw_features', 0)}` columns (32 numerical + 5 categorical)  ")
        md.append(f"**Final Model Input Dimension**: **`{meta.get('processed_total_features', 0)}` features** (32 StandardScaled + {meta.get('processed_total_features', 0) - 32} One-Hot)\n")
        md.append("---\n")

        # Section 1: Feature Exclusion & Suspicious Feature Investigation Table
        md.append("## 1. Feature Investigation & Exclusion Decisions\n")
        md.append("| Feature Name | Category / Type | Empirical Observation (Live CSV) | Classification | Decision | Technical Rationale |")
        md.append("| :--- | :--- | :--- | :--- | :--- | :--- |")
        md.append("| `icmp.unused` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |")
        md.append("| `http.tls_port` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |")
        md.append("| `dns.qry.type` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |")
        md.append("| `mqtt.msg_decoded_as` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |")
        md.append("| `frame.time` | Temporal | Recording timestamp strings | Temporal Leakage | **EXCLUDE** | Causes session-window memorization instead of behavioral detection. |")
        md.append("| `ip.src_host` | Identity | Private lab IPs (`192.168.0.x`) | Host Identity Leakage | **EXCLUDE** | Memorizes fixed attacker/victim VMs in testbed. |")
        md.append("| `ip.dst_host` | Identity | Private lab IPs (`192.168.0.128`) | Target Identity Leakage | **EXCLUDE** | Memorizes internal testbed routing endpoints. |")
        md.append("| `arp.src.proto_ipv4` | Identity | Lab subnet ARP IP strings | Subnet Identity Leakage | **EXCLUDE** | Binds inference to private testbed subnet. |")
        md.append("| `arp.dst.proto_ipv4` | Identity | Lab subnet ARP IP strings | Subnet Identity Leakage | **EXCLUDE** | Binds inference to private testbed subnet. |")
        md.append("| `http.request.full_uri` | Suspicious / Identity | `http://192.168.0.128/DVWA/login.php`, etc. | Confirmed Identity Leakage | **EXCLUDE** | Directly embeds internal target IP (`192.168.0.128`) and lab app (`/DVWA/`). |")
        md.append("| `tcp.srcport` | Suspicious | 367 rows with hostnames (`DESKTOP-UHF0SF2`, `_googlecast._tcp.local`) + ephemeral ports | Mixed Hostname Leakage + Ephemeral Noise | **EXCLUDE** | Leaks host machine identity and adds high-cardinality transient OS ports. |")
        md.append("| `tcp.dstport` | Suspicious | Port `1883`: 666,128 benign / 2 attack; Port `80`: 0 benign / 169,702 attack | Testbed Collection Bias (Not Identity Leakage) | **EXCLUDE** | Asymmetric lab capture makes port a shortcut label (`80=Attack`, `1883=Benign`), preventing real-world generalization. |")
        md.append("| `tcp.payload` | Suspicious | Raw hex strings (`100c0004...`, ASCII sensor payloads) | Unstructured Raw Payload (Not Identity Leakage) | **EXCLUDE** | Extreme cardinality hex strings embedding testbed sensor ASCII (`Temperature_and_Humidity23.63`). |")
        md.append("| `dns.qry.name` | Corrupted DNS | Float values (`7.5e-05`, `5.005134`) | Extraction Misalignment | **EXCLUDE** | Contains DNS timing deltas shifted from adjacent column; not reinterpreted. |")
        md.append("| `dns.qry.name.len` | Corrupted DNS | Domain strings (`0.debian.pool.ntp.org`, `raspberrypi.local`) | Extraction Misalignment | **EXCLUDE** | Contains domain names instead of numeric lengths; not reinterpreted. |")
        md.append("| `dns.qry.qu` | Corrupted DNS | Domain string lengths (`21.0`, `17.0`) | Extraction Misalignment | **EXCLUDE** | Contains length integers (`len('0.debian.pool.ntp.org')=21`); not reinterpreted. |")
        md.append("| `dns.retransmission` | Corrupted DNS | Query type codes (`1.0`, `28.0`, `12.0`) | Extraction Misalignment | **EXCLUDE** | Shifted DNS query type values; excluded to avoid undocumented heuristics. |")
        md.append("| `dns.retransmit_request` | Quasi-Constant DNS | 99.998% `0.0` (49 non-zero rows) | Quasi-Constant | **EXCLUDE** | Negligible signal across 2.22M rows. |")
        md.append("| `dns.retransmit_request_in` | Quasi-Constant DNS | 99.998% `0.0` (40 non-zero rows) | Quasi-Constant | **EXCLUDE** | Negligible signal across 2.22M rows. |")
        md.append("| `http.file_data` | Payload Text | Raw multi-KB HTML bodies (`404 Not Found`, etc.) | High-Cardinality Unstructured | **EXCLUDE** | Unstructured HTTP body text unsuitable for tabular MLP baseline. |")
        md.append("| `http.request.uri.query` | Payload Text | Raw SQL/RFI/XSS query strings | High-Cardinality Unstructured | **EXCLUDE** | High-cardinality exploit strings (`cirt.net/rfiinc.txt?`) specific to test scripts. |")
        md.append("| `http.referer` | Quasi-Constant | 99.97% zero + Shellshock/test strings | Quasi-Constant Artifact | **EXCLUDE** | Sparse testbed artifact (`TESTING_PURPOSES_ONLY`). |")
        md.append("| `tcp.options` | Payload Hex | 242K+ unique raw TCP option hex strings | Extreme Cardinality Noise | **EXCLUDE** | Unstructured hex sequence causing dimensionality explosion. |")
        md.append("| `mqtt.msg` | Payload Hex | Hex-encoded sensor readings (`32332e36...`) | Unstructured Testbed Payload | **EXCLUDE** | Memorizes specific lab sensor temperature/humidity readings. |")
        md.append("")

        # Section 2: Retained Features
        md.append(f"## 2. Retained Feature Set (37 Raw Features -> {meta.get('processed_total_features', 0)} Transformed Features)\n")
        md.append("### 2.1 Numerical Features (32 Features — StandardScaler fitted on Train Only)\n")
        md.append("`" + ", ".join(self.numerical_cols) + "`\n")
        md.append("### 2.2 Categorical Protocol Features (5 Features — OneHotEncoder `min_frequency=10`, `infrequent_if_exist`)\n")
        md.append("`" + ", ".join(self.categorical_cols) + "`\n")
        md.append("> **Critical Format-Leakage Remediation (`'0'` vs `'0.0'`)**: In raw `mqtt.conack.flags`, `mqtt.protoname`, and `mqtt.topic`, benign rows encode empty fields as `'0'` (1.53M rows) while malicious rows encode empty fields as `'0.0'` (603,558 rows). Normalizing `'0'`, `'0.0'`, and blanks to `'None'` prevents the model from memorizing CSV-concatenation formatting rather than network behavior.\n")
        md.append("> Rare malformed HTTP request lines (<10 rows) and shifted numeric outliers in `mqtt.conack.flags` (<10 rows) are safely grouped into `*_infrequent_sklearn`, ensuring unseen inference categories never fail or pollute feature space.\n")

        # Section 3: Duplicate Handling & Group-Aware Splitting
        md.append("## 3. Duplicate Audit and Group-Aware Splitting\n")
        md.append(f"- **Exact Full-Row Duplicates (all 63 columns)**: `{dups.get('exact_full_row_duplicates', 0):,}`")
        md.append(f"- **Timestamp-Independent Duplicates (60 non-time raw features)**: `{dups.get('timestamp_independent_duplicates', 0):,}` across `{dups.get('timestamp_independent_unique_groups', 0):,}` unique groups")
        md.append(f"- **Timestamp-Independent Conflicting Binary Labels**: `{dups.get('timestamp_independent_conflicting_groups', 0)}`")
        md.append(f"- **Retained-37-Feature Duplicate Records**: `{dups.get('retained_feature_duplicates', 0):,}` ({dups.get('retained_feature_duplicate_pct', 0.0)}%) across `{dups.get('retained_feature_unique_groups', 0):,}` unique groups")
        md.append(
            f"- **Retained-37-Feature Conflicting Groups**: `{dups.get('retained_feature_conflicting_groups', 0):,}` groups "
            f"spanning `{dups.get('retained_feature_conflicting_rows', 0):,}` rows "
            f"(`{dups.get('retained_feature_conflicting_benign_rows', 0):,}` benign, "
            f"`{dups.get('retained_feature_conflicting_malicious_rows', 0):,}` malicious) — genuine protocol-level ambiguity after masking IPs/ports/payloads and normalizing `'0'`/`'0.0'`."
        )
        md.append(f"- **Handling Policy**: {dups.get('handling_policy')}")
        pre_ov = dups.get("pre_reconciliation_transformed_overlap", {})
        if pre_ov:
            md.append(
                f"- **Pre-Reconciliation Float32 Collisions (quantization / OHE bucketing)**: "
                f"`train∩val={pre_ov.get('train_val_unique_vectors', 0)}` vectors (`{pre_ov.get('train_val_val_rows', 0)}` val rows), "
                f"`train∩test={pre_ov.get('train_test_unique_vectors', 0)}` vectors (`{pre_ov.get('train_test_test_rows', 0)}` test rows), "
                f"`val∩test={pre_ov.get('val_test_unique_vectors', 0)}` vectors (`{pre_ov.get('conflicting_label_vectors', 0)}` conflicting labels)"
            )
            md.append(f"- **Final Float32 Reconciliation Policy**: {dups.get('reconciliation_policy')}")
        ov = dups.get("transformed_cross_split_overlap", {})
        md.append(
            f"- **Post-Reconciliation Cross-Split Transformed Overlap Check**: `train∩val={ov.get('train_val', 0)}`, "
            f"`train∩test={ov.get('train_test', 0)}`, `val∩test={ov.get('val_test', 0)}`\n"
        )

        # Section 4: Split Distributions
        md.append("## 4. Final Dataset Split Distributions\n")
        md.append("| Split | Output File | Total Records | Share | Benign Records | Benign % | Malicious Records | Malicious % | Imbalance Ratio |")
        md.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
        for sp in ["train", "val", "test"]:
            s_info = splits.get(sp, {})
            md.append(
                f"| **{sp.upper()}** | `{s_info.get('file')}` | {s_info.get('sample_count', 0):,} | {s_info.get('share_pct', 0.0):.2f}% | "
                f"{s_info.get('benign_count', 0):,} | {s_info.get('benign_pct', 0.0):.2f}% | "
                f"{s_info.get('malicious_count', 0):,} | {s_info.get('malicious_pct', 0.0):.2f}% | "
                f"{s_info.get('imbalance_ratio')} |"
            )
        md.append("")

        # Section 5: Class Imbalance Strategy
        md.append("## 5. Class Imbalance Strategy for Model Training\n")
        md.append(f"- **Observed Ratio**: {imb.get('train_imbalance_ratio')} in training data (Fitted scaler samples: `{meta.get('scaler_samples_fitted', 0):,}`).")
        md.append(f"- **Recommendation**: {imb.get('recommendation')}\n")

        # Section 6: Artifacts Created
        md.append("## 6. Preprocessing Artifacts Saved\n")
        for k, v in r.get("artifacts_created", {}).items():
            md.append(f"- **`{k}`**: `{v}`")
        md.append("")

        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(md))
        logger.info("Saved Markdown preprocessing report to: %s", path)
        return path


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Preprocessor Engine")
    parser.add_argument("--raw-file", type=str, default="ml/data/raw/DNN-EdgeIIoT-dataset.csv", help="Path to raw CSV")
    parser.add_argument("--processed-dir", type=str, default="ml/data/processed", help="Directory for processed data")
    parser.add_argument("--artifacts-dir", type=str, default="ml/preprocessing/artifacts", help="Directory for artifacts")
    parser.add_argument("--json-out", type=str, default="ml/experiments/preprocessing_report.json", help="Path for JSON report")
    parser.add_argument("--md-out", type=str, default="ml/experiments/preprocessing_report.md", help="Path for Markdown report")
    parser.add_argument("--chunksize", type=int, default=250000, help="Streaming chunk size")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--min-freq", type=int, default=10, help="Minimum category frequency for OneHotEncoder")
    args = parser.parse_args()

    # Always instantiate from package module path so joblib pickles cleanly regardless of CLI entry point
    from ml.preprocessing.preprocessor import CyberShieldPreprocessor as ModulePreprocessor

    preprocessor = ModulePreprocessor(
        raw_csv_path=args.raw_file,
        processed_dir=args.processed_dir,
        artifacts_dir=args.artifacts_dir,
        chunk_size=args.chunksize,
        random_seed=args.seed,
        min_category_frequency=args.min_freq,
    )

    preprocessor.run_pipeline()
    preprocessor.export_json_report(args.json_out)
    preprocessor.export_markdown_report(args.md_out)
    print("\nPhase 1B Preprocessing completed successfully!")


if __name__ == "__main__":
    main()
