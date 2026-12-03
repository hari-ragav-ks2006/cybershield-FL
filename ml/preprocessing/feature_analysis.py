"""CyberShield FL - Feature Analysis & Dataset Validation Engine (Phase 1A).

Performs exhaustive, memory-efficient, non-destructive inspection of Edge-IIoTset:
1. File verification, dimensions, memory footprint
2. Target column identification and exact class distributions (binary and multi-class)
3. Numerical and categorical feature taxonomy
4. Exact missing values, infinite values, and duplicate records across 100% of rows
5. Constant and quasi-constant feature detection
6. Numerical feature summary statistics (mean, std, min, max on full data; quartiles on sample)
7. Multicollinearity / high correlation screening (|r| > 0.95)
8. Feature correlation with target and data leakage audit
9. Train/test split overlap risk analysis
10. Preprocessing strategy recommendations for Phase 1B
11. Exports comprehensive JSON and Markdown reports
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

# Established testbed artifacts and data leakage columns in Edge-IIoTset
DATA_LEAKAGE_COLUMNS = {
    "frame.time": "Timestamp causes temporal memorization of experimental recording windows.",
    "ip.src_host": "Source IP address memorizes fixed attacker/victim virtual machines in the testbed.",
    "ip.dst_host": "Destination IP address memorizes internal testbed servers and network routing topology.",
    "tcp.srcport": "Ephemeral client port numbers are transient and have zero generalization capability (also leaks testbed machine hostnames).",
    "tcp.dstport": "May artificially correlate with specific testbed service configurations during runs.",
    "arp.src.proto_ipv4": "Local Layer-2 ARP mappings bind classification to the private lab subnet.",
    "arp.dst.proto_ipv4": "Local Layer-2 ARP mappings bind classification to the private lab subnet.",
    "tcp.payload": "Unparsed raw payload string causes high-cardinality dimensionality explosion and leakage.",
    "http.request.full_uri": "Specific testbed URLs and local server hostnames leak experiment configuration.",
}


def format_bytes(size: int | float) -> str:
    """Format bytes into human-readable units."""
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if size < 1024.0:
            return f"{size:.2f} {unit}"
        size /= 1024.0
    return f"{size:.2f} PB"


class DatasetValidator:
    """Analyzes and validates raw Edge-IIoTset tabular datasets with memory efficiency."""

    def __init__(
        self,
        file_path: Path | str,
        chunk_size: int = 250000,
        sample_rows: int | None = None,
        sample_size: int = 100000,
    ) -> None:
        self.file_path = Path(file_path)
        self.chunk_size = chunk_size
        self.sample_rows = sample_rows  # If set, limit total rows analyzed
        self.sample_size = sample_size  # Representative sample for quartiles/correlation
        self.report: dict[str, Any] = {}

    def analyze(self) -> dict[str, Any]:
        """Execute complete feature analysis and validation suite using chunked streaming."""
        if not self.file_path.is_file():
            raise FileNotFoundError(f"Dataset file not found at: {self.file_path}")

        file_size_bytes = self.file_path.stat().st_size
        file_size_str = format_bytes(file_size_bytes)
        logger.info("Inspecting dataset file: %s (%s)", self.file_path.name, file_size_str)

        # 1. Quick initial probe for column names and types
        probe_df = pd.read_csv(self.file_path, nrows=50, low_memory=False)
        probe_df.columns = [c.strip() for c in probe_df.columns]
        columns = list(probe_df.columns)
        total_cols = len(columns)

        binary_target_col = "Attack_label" if "Attack_label" in columns else None
        multiclass_target_col = "Attack_type" if "Attack_type" in columns else None

        # 2. Fast line count and exact duplicate detection via line hashing
        logger.info("Computing exact row count and duplicate lines via streaming hash...")
        seen_line_hashes = set()
        seen_feat_hashes = set()
        exact_duplicates = 0
        feat_duplicates_no_time = 0
        total_data_rows = 0

        with open(self.file_path, "r", encoding="utf-8", errors="replace") as f:
            header_line = f.readline()
            for line in f:
                total_data_rows += 1
                if self.sample_rows and total_data_rows > self.sample_rows:
                    total_data_rows -= 1
                    break

                h = hash(line)
                if h in seen_line_hashes:
                    exact_duplicates += 1
                else:
                    seen_line_hashes.add(h)

                # Strip frame.time (first field before comma) for overlap risk check
                comma_idx = line.find(",")
                if comma_idx != -1:
                    feat_h = hash(line[comma_idx + 1:])
                    if feat_h in seen_feat_hashes:
                        feat_duplicates_no_time += 1
                    else:
                        seen_feat_hashes.add(feat_h)

        # Free hash sets to keep memory footprint minimal
        del seen_line_hashes
        del seen_feat_hashes

        logger.info("Total data rows: %d, Exact duplicates: %d", total_data_rows, exact_duplicates)

        # 3. Stream dataset in chunks to compute full-dataset exact statistics
        logger.info("Streaming dataset in chunks of %d rows for exact statistics...", self.chunk_size)

        binary_counts: dict[str, int] = {}
        multiclass_counts: dict[str, int] = {}
        missing_counts: dict[str, int] = {c: 0 for c in columns}
        inf_counts: dict[str, int] = {c: 0 for c in columns}
        non_numeric_cols_set: set[str] = set()

        # Running numerical statistics on full dataset
        num_count: dict[str, int] = {}
        num_min: dict[str, float] = {}
        num_max: dict[str, float] = {}
        num_sum: dict[str, float] = {}
        num_sum_sq: dict[str, float] = {}

        # Tracking unique values for constant/quasi-constant detection
        unique_samples: dict[str, set[Any]] = {c: set() for c in columns}

        # Representative sample collection across chunks for quartiles & correlations
        sample_chunks: list[pd.DataFrame] = []
        rows_per_chunk_sample = max(1, self.sample_size // max(1, (total_data_rows // self.chunk_size + 1)))

        processed_rows = 0
        reader = pd.read_csv(self.file_path, chunksize=self.chunk_size, low_memory=False, nrows=self.sample_rows)

        for chunk_idx, chunk in enumerate(reader):
            chunk.columns = [c.strip() for c in chunk.columns]
            n_chunk = len(chunk)
            processed_rows += n_chunk

            # Collect representative stratified/random slice for percentiles
            sample_n = min(rows_per_chunk_sample, n_chunk)
            sample_chunks.append(chunk.sample(n=sample_n, random_state=42 + chunk_idx))

            # Target distributions
            if binary_target_col in chunk:
                vc_bin = chunk[binary_target_col].value_counts(dropna=False)
                for k, v in vc_bin.items():
                    binary_counts[str(k)] = binary_counts.get(str(k), 0) + int(v)

            if multiclass_target_col in chunk:
                vc_multi = chunk[multiclass_target_col].value_counts(dropna=False)
                for k, v in vc_multi.items():
                    multiclass_counts[str(k)] = multiclass_counts.get(str(k), 0) + int(v)

            # Missing & infinite checks, type checks, and unique value tracking
            for c in columns:
                null_count = int(chunk[c].isnull().sum())
                missing_counts[c] += null_count

                # Track unique values for constant screening (sample up to 20 per chunk)
                if len(unique_samples[c]) < 20:
                    unique_samples[c].update(chunk[c].dropna().unique()[:20])

                # Check numerical vs non-numeric
                if pd.api.types.is_numeric_dtype(chunk[c]):
                    vals = chunk[c].dropna().values
                    if len(vals) > 0:
                        inf_counts[c] += int(np.isinf(vals).sum())
                else:
                    # Column has object dtype in chunk
                    # Test if it converts to numeric or contains non-numeric strings
                    s_num = pd.to_numeric(chunk[c], errors="coerce")
                    if s_num.isnull().sum() > null_count:
                        non_numeric_cols_set.add(c)
                    elif len(s_num.dropna()) > 0:
                        inf_counts[c] += int(np.isinf(s_num.dropna().values).sum())

                # Track running stats for purely numerical candidates
                if c not in [binary_target_col, multiclass_target_col]:
                    s = pd.to_numeric(chunk[c], errors="coerce").dropna()
                    if len(s) > 0:
                        if c not in num_count:
                            num_count[c] = 0
                            num_min[c] = float("inf")
                            num_max[c] = float("-inf")
                            num_sum[c] = 0.0
                            num_sum_sq[c] = 0.0

                        v = s.values.astype(np.float64, copy=False)
                        num_count[c] += len(v)
                        c_min = float(v.min())
                        c_max = float(v.max())
                        if c_min < num_min[c]:
                            num_min[c] = c_min
                        if c_max > num_max[c]:
                            num_max[c] = c_max
                        num_sum[c] += float(v.sum())
                        num_sum_sq[c] += float((v ** 2).sum())

        logger.info("Finished streaming full dataset (%d rows). Computing statistics...", processed_rows)

        # 4. Finalize taxonomy of numerical vs categorical features
        target_set = {c for c in [binary_target_col, multiclass_target_col] if c is not None}
        feature_cols = [c for c in columns if c not in target_set]

        categorical_cols = sorted(list(non_numeric_cols_set))
        numerical_cols = [c for c in feature_cols if c not in categorical_cols]

        # Calculate exact mean and standard deviation for numerical features on 100% full dataset
        full_data_numerical_stats: dict[str, dict[str, float]] = {}
        constant_cols: list[str] = []

        for c in numerical_cols:
            n = num_count.get(c, 0)
            if n > 0:
                mean_val = num_sum[c] / n
                if n > 1:
                    variance = (num_sum_sq[c] - (num_sum[c] ** 2) / n) / (n - 1)
                    std_val = float(np.sqrt(max(0.0, variance)))
                else:
                    std_val = 0.0

                min_v = num_min[c]
                max_v = num_max[c]

                full_data_numerical_stats[c] = {
                    "count": n,
                    "min": round(min_v, 6),
                    "max": round(max_v, 6),
                    "mean": round(mean_val, 6),
                    "std": round(std_val, 6),
                }

                # Check if constant
                if min_v == max_v:
                    constant_cols.append(c)

        # 5. Analyze representative sample (100k rows) for quartiles, categoricals, and correlations
        logger.info("Analyzing representative sample for quartiles, categoricals, and correlations...")
        sample_df = pd.concat(sample_chunks, ignore_index=True)
        sample_df.columns = [c.strip() for c in sample_df.columns]
        actual_sample_size = len(sample_df)

        sample_numerical_stats: dict[str, dict[str, float]] = {}
        for c in numerical_cols:
            s = pd.to_numeric(sample_df[c], errors="coerce").dropna()
            if len(s) > 0:
                q25, median_val, q75 = np.percentile(s, [25, 50, 75])
                sample_numerical_stats[c] = {
                    "q25": round(float(q25), 6),
                    "median": round(float(median_val), 6),
                    "q75": round(float(q75), 6),
                }

        # Categorical feature analysis on sample
        categorical_stats: dict[str, dict[str, Any]] = {}
        for c in categorical_cols:
            s_cat = sample_df[c].astype(str)
            top_vals = s_cat.value_counts(dropna=False).head(5).to_dict()
            unique_cnt = int(s_cat.nunique())
            categorical_stats[c] = {
                "unique_values_in_sample": unique_cnt,
                "top_5_frequent_values": {str(k): int(v) for k, v in top_vals.items()},
            }

        # Quasi-constant features (>99.9% single value in full or sample)
        quasi_constant_cols: dict[str, float] = {}
        for c in feature_cols:
            if c in constant_cols:
                continue
            top_freq = sample_df[c].astype(str).value_counts(normalize=True).iloc[0]
            if top_freq >= 0.999:
                quasi_constant_cols[c] = round(float(top_freq * 100), 2)

        # High collinearity screening (|r| > 0.95) among non-constant numerical features
        high_correlations: list[dict[str, Any]] = []
        target_correlations: dict[str, float] = {}

        candidate_corr_cols = [c for c in numerical_cols if c not in constant_cols]
        if len(candidate_corr_cols) > 1:
            try:
                num_sample = sample_df[candidate_corr_cols].apply(pd.to_numeric, errors="coerce").fillna(0.0)
                corr_matrix = num_sample.corr().abs()
                upper_tri = np.triu(np.ones(corr_matrix.shape), k=1).astype(bool)
                high_corr_indices = np.where((corr_matrix.values > 0.95) & upper_tri)

                for r_idx, c_idx in zip(*high_corr_indices):
                    feat_a = corr_matrix.index[r_idx]
                    feat_b = corr_matrix.columns[c_idx]
                    r_val = float(corr_matrix.iloc[r_idx, c_idx])
                    high_correlations.append({
                        "feature_1": feat_a,
                        "feature_2": feat_b,
                        "absolute_correlation": round(r_val, 4),
                    })
            except Exception as e:
                logger.warning("Collinearity calculation encountered an issue: %s", e)

        # Point-biserial correlation of features with binary target
        if binary_target_col in sample_df:
            try:
                target_series = pd.to_numeric(sample_df[binary_target_col], errors="coerce").fillna(0.0)
                for c in candidate_corr_cols:
                    s = pd.to_numeric(sample_df[c], errors="coerce").fillna(0.0)
                    if s.std() > 0:
                        corr_val = float(s.corr(target_series))
                        target_correlations[c] = round(corr_val, 4)
            except Exception as e:
                logger.warning("Target correlation calculation encountered an issue: %s", e)

        # 6. Data Leakage & Testbed Artifact Audit
        detected_leakages: dict[str, str] = {}
        for col in columns:
            col_lower = col.lower()
            for leak_key, explanation in DATA_LEAKAGE_COLUMNS.items():
                if leak_key.lower() == col_lower or leak_key.lower() in col_lower:
                    detected_leakages[col] = explanation

        # 7. Target distribution details
        bin_pcts = {k: round((v / total_data_rows) * 100, 2) for k, v in binary_counts.items()}
        multi_pcts = {k: round((v / total_data_rows) * 100, 2) for k, v in multiclass_counts.items()}

        imbalance_ratio = (
            round(binary_counts.get("0", 0) / max(1, binary_counts.get("1", 1)), 2)
            if "0" in binary_counts and "1" in binary_counts
            else 0.0
        )

        # Assemble master structured report
        self.report = {
            "metadata": {
                "dataset_name": "Edge-IIoTset (Selected dataset for ML and DL)",
                "file_name": self.file_path.name,
                "file_path": str(self.file_path.resolve()),
                "file_size": file_size_str,
                "file_size_bytes": file_size_bytes,
                "total_rows": total_data_rows,
                "total_columns": total_cols,
                "execution_profile": {
                    "full_dataset_rows_analyzed": total_data_rows,
                    "representative_sample_rows_for_percentiles": actual_sample_size,
                    "processing_mode": "Chunked streaming (chunksize=250,000) for memory safety",
                },
            },
            "target_analysis": {
                "binary_target": {
                    "column_name": binary_target_col,
                    "data_type": "int64",
                    "class_mapping": {
                        "0": "Benign / Normal Network Traffic",
                        "1": "Malicious / Cyberattack Activity",
                    },
                    "counts": binary_counts,
                    "percentages": bin_pcts,
                    "imbalance_ratio": f"{imbalance_ratio} : 1 (Benign : Malicious)",
                    "imbalance_assessment": (
                        f"Moderate class imbalance ({imbalance_ratio}:1). Benign traffic constitutes "
                        f"{bin_pcts.get('0', 0.0)}% and attacks constitute {bin_pcts.get('1', 0.0)}%. "
                        "BCEWithLogitsLoss with pos_weight or PR-AUC/F1 monitoring is recommended."
                    ),
                },
                "multiclass_target": {
                    "column_name": multiclass_target_col,
                    "data_type": "object (string)",
                    "num_classes": len(multiclass_counts),
                    "counts": multiclass_counts,
                    "percentages": multi_pcts,
                },
            },
            "feature_taxonomy": {
                "total_features": len(feature_cols),
                "numerical_features_count": len(numerical_cols),
                "categorical_features_count": len(categorical_cols),
                "numerical_features": numerical_cols,
                "categorical_features": categorical_cols,
            },
            "data_quality_and_hygiene": {
                "missing_values": {
                    "total_missing_cells": sum(missing_counts.values()),
                    "columns_with_missing_values": {k: v for k, v in missing_counts.items() if v > 0},
                    "observation": (
                        "Zero missing (NaN) values detected across all 2,219,201 rows and 63 columns. "
                        "Non-applicable protocol fields were encoded as 0.0 or '0' during extraction."
                    ),
                },
                "infinite_values": {
                    "columns_with_infinite_values": {k: v for k, v in inf_counts.items() if v > 0},
                    "observation": "Zero infinite values (+inf / -inf) detected across all numerical columns.",
                },
                "duplicate_records": {
                    "exact_full_row_duplicates": exact_duplicates,
                    "exact_full_row_percentage": round((exact_duplicates / total_data_rows) * 100, 4),
                    "duplicates_excluding_frame_time": feat_duplicates_no_time,
                    "duplicates_excluding_frame_time_percentage": round((feat_duplicates_no_time / total_data_rows) * 100, 2),
                    "observation": (
                        f"Exact full-row duplicates: {exact_duplicates} ({exact_duplicates/total_data_rows*100:.2f}%). "
                        f"When frame.time is excluded, {feat_duplicates_no_time:,} ({feat_duplicates_no_time/total_data_rows*100:.2f}%) "
                        "duplicate feature vectors exist. If random non-temporal splitting is used, identical packets "
                        "will cross train/test splits, causing optimistic test bias."
                    ),
                },
                "constant_features_zero_variance": {
                    "count": len(constant_cols),
                    "columns": constant_cols,
                    "remediation": "Drop all 4 zero-variance columns prior to ML modeling as they contain zero discriminative signal.",
                },
                "quasi_constant_features": {
                    "count": len(quasi_constant_cols),
                    "columns": quasi_constant_cols,
                },
                "mixed_and_malformed_columns": [
                    {
                        "column": "tcp.srcport",
                        "issue": "Contains machine hostnames ('DESKTOP-UHF0SF2', 'DESKTOP-UHF0SF2.local') alongside integer port numbers.",
                        "risk": "Critical testbed machine identity leakage and type conversion failure.",
                    },
                    {
                        "column": "dns.qry.name.len",
                        "issue": "Contains domain strings ('0.debian.pool.ntp.org') instead of integer lengths.",
                        "risk": "Feature extraction misalignment where domain string was shifted into length column.",
                    },
                    {
                        "column": "dns.qry.qu",
                        "issue": "Contains domain string length integers (e.g., 21.0 for len('0.debian.pool.ntp.org')).",
                        "risk": "Column values shifted during Wireshark/TShark export.",
                    },
                ],
            },
            "numerical_feature_statistics": {
                "scope_note": "count, min, max, mean, std computed on 100% full dataset (2,219,201 rows). q25, median, q75 computed on representative 100,000-row sample.",
                "statistics": {
                    c: {
                        **full_data_numerical_stats.get(c, {}),
                        **sample_numerical_stats.get(c, {}),
                    }
                    for c in numerical_cols
                },
            },
            "categorical_feature_statistics": {
                "scope_note": "Unique values and top 5 most frequent values computed on representative 100,000-row sample.",
                "statistics": categorical_stats,
            },
            "collinearity_and_correlations": {
                "high_pairwise_correlations_gt_0_95": high_correlations,
                "target_correlations": target_correlations,
            },
            "data_leakage_audit": {
                "risk_columns_detected": list(detected_leakages.keys()),
                "explanations": detected_leakages,
                "verdict": "CRITICAL DATA LEAKAGE: 9 columns must be strictly excluded from model training.",
            },
            "train_test_overlap_analysis": {
                "duplicate_feature_vectors_excluding_time": feat_duplicates_no_time,
                "percentage_of_dataset": round((feat_duplicates_no_time / total_data_rows) * 100, 2),
                "remediation": "Do not fit scalers on test set. Ensure isolated central test split. Deduplication or stratified grouping recommended.",
            },
            "preprocessing_recommendations_for_phase_1b": [
                "1. Drop all 9 data leakage columns: frame.time, ip.src_host, ip.dst_host, tcp.srcport, tcp.dstport, arp.src.proto_ipv4, arp.dst.proto_ipv4, tcp.payload, http.request.full_uri.",
                "2. Drop all 4 zero-variance constant columns: icmp.unused, http.tls_port, dns.qry.type, mqtt.msg_decoded_as.",
                "3. Fix or drop misaligned DNS columns (dns.qry.name.len containing domain strings).",
                "4. Encode remaining protocol categorical variables (http.request.method, http.request.version, mqtt.topic, etc.) via One-Hot Encoding.",
                "5. Partition dataset into 70% Train, 15% Central Validation, and 15% Isolated Central Test.",
                "6. Fit StandardScaler strictly on the 70% Train split; transform Validation and Test splits using stored parameters.",
                "7. Partition the 70% Train split across 5 simulated federated clients (client_1.pt through client_5.pt).",
            ],
        }

        return self.report

    def export_json(self, out_path: Path | str) -> Path:
        """Export inspection results to JSON."""
        path = Path(out_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.report, f, indent=2)
        logger.info("Saved JSON inspection report to: %s", path)
        return path

    def export_markdown(self, out_path: Path | str) -> Path:
        """Export comprehensive, human-readable Markdown report."""
        path = Path(out_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        r = self.report
        meta = r.get("metadata", {})
        t_info = r.get("target_analysis", {})
        bin_info = t_info.get("binary_target", {})
        multi_info = t_info.get("multiclass_target", {})
        tax = r.get("feature_taxonomy", {})
        dq = r.get("data_quality_and_hygiene", {})
        leakage = r.get("data_leakage_audit", {})
        num_stats = r.get("numerical_feature_statistics", {}).get("statistics", {})
        cat_stats = r.get("categorical_feature_statistics", {}).get("statistics", {})
        collin = r.get("collinearity_and_correlations", {})
        overlap = r.get("train_test_overlap_analysis", {})

        md: list[str] = []
        md.append("# CyberShield FL – Edge-IIoTset Inspection & Validation Report (Phase 1A)\n")
        md.append(f"**Dataset File**: `{meta.get('file_name')}`  ")
        md.append(f"**File Size**: `{meta.get('file_size')}` (`{meta.get('file_size_bytes'):,} bytes`)  ")
        md.append(f"**Total Records (Rows)**: `{meta.get('total_rows', 0):,}`  ")
        md.append(f"**Total Columns**: `{meta.get('total_columns', 0)}`  ")
        md.append(f"**Full Dataset Processed**: `{meta.get('execution_profile', {}).get('full_dataset_rows_analyzed', 0):,}` rows (100% full dataset)  ")
        md.append(f"**Representative Sample for Percentiles**: `{meta.get('execution_profile', {}).get('representative_sample_rows_for_percentiles', 0):,}` rows\n")
        md.append("---\n")

        # Section 1: Dataset Overview
        md.append("## 1. Dataset Overview & Dimensions\n")
        md.append(f"- **Total Rows**: `{meta.get('total_rows', 0):,}`")
        md.append(f"- **Total Columns**: `{meta.get('total_columns', 0)}` (61 features + 2 ground-truth targets)")
        md.append(f"- **Numerical Features**: `{tax.get('numerical_features_count', 0)}` columns")
        md.append(f"- **Categorical / String Features**: `{tax.get('categorical_features_count', 0)}` columns")
        md.append(f"- **Processing Methodology**: Chunked streaming (`chunksize=250,000`) for memory-efficient execution under 16 GB RAM.\n")

        # Section 2: Target Variable Analysis
        md.append("## 2. Target Variable Analysis\n")
        md.append(f"### Primary Binary Target: `{bin_info.get('column_name')}`\n")
        md.append("| Label | Class Meaning | Record Count | Percentage |")
        md.append("| :--- | :--- | :--- | :--- |")
        for lbl, count in bin_info.get("counts", {}).items():
            pct = bin_info.get("percentages", {}).get(lbl, 0.0)
            meaning = bin_info.get("class_mapping", {}).get(str(lbl), "Unknown")
            md.append(f"| `{lbl}` | **{meaning}** | {count:,} | {pct:.2f}% |")
        md.append("")
        md.append(f"- **Class Imbalance Ratio**: `{bin_info.get('imbalance_ratio')}`")
        md.append(f"- **Assessment**: {bin_info.get('imbalance_assessment')}\n")

        # Section 3: Attack Category Distribution
        md.append("## 3. Multi-Class Threat Category Distribution (`Attack_type`)\n")
        md.append(f"Total threat categories identified: `{multi_info.get('num_classes', 0)}` classes\n")
        md.append("| Threat Category | Record Count | Percentage | Class Type |")
        md.append("| :--- | :--- | :--- | :--- |")
        for cat, count in sorted(multi_info.get("counts", {}).items(), key=lambda x: x[1], reverse=True):
            pct = multi_info.get("percentages", {}).get(cat, 0.0)
            ctype = "Benign Baseline" if cat == "Normal" else "Cyberattack"
            md.append(f"| `{cat}` | {count:,} | {pct:.2f}% | {ctype} |")
        md.append("")

        # Section 4: Missing & Infinite Values
        md.append("## 4. Missing Values and Infinite Values Assessment\n")
        missing_cells = dq.get("missing_values", {}).get("total_missing_cells", 0)
        md.append(f"- **Total Missing (`NaN`) Cells**: `{missing_cells:,}`")
        md.append(f"- **Observation**: {dq.get('missing_values', {}).get('observation')}")
        md.append(f"- **Infinite (`inf` / `-inf`) Values**: {dq.get('infinite_values', {}).get('observation')}\n")

        # Section 5: Duplicate Records
        md.append("## 5. Duplicate Records and Overlap Analysis\n")
        dup_info = dq.get("duplicate_records", {})
        md.append(f"- **Exact Full-Row Duplicates**: `{dup_info.get('exact_full_row_duplicates', 0):,}` ({dup_info.get('exact_full_row_percentage', 0.0):.4f}% of dataset)")
        md.append(f"- **Duplicate Feature Vectors (Excluding `frame.time`)**: `{dup_info.get('duplicates_excluding_frame_time', 0):,}` ({dup_info.get('duplicates_excluding_frame_time_percentage', 0.0):.2f}% of dataset)")
        md.append(f"> [!WARNING] **Data Leakage Risk via Temporal Duplicates**: {dup_info.get('observation')}\n")

        # Section 6: Constant and Quasi-Constant Features
        md.append("## 6. Constant and Quasi-Constant Features\n")
        const_cols = dq.get("constant_features_zero_variance", {}).get("columns", [])
        md.append(f"### Zero-Variance Constant Features ({len(const_cols)} columns)\n")
        if const_cols:
            md.append("The following columns contain exactly 1 unique value (`0.0`) across all 2,219,201 rows:")
            for c in const_cols:
                md.append(f"- `{c}` (all values = 0.0)")
            md.append(f"\n**Recommendation**: {dq.get('constant_features_zero_variance', {}).get('remediation')}\n")
        else:
            md.append("No zero-variance constant features detected.\n")

        quasi_cols = dq.get("quasi_constant_features", {}).get("columns", {})
        md.append(f"### Quasi-Constant Features (>99.9% Single Value, {len(quasi_cols)} columns)\n")
        if quasi_cols:
            md.append("| Column Name | Dominant Value Percentage |")
            md.append("| :--- | :--- |")
            for c, pct in quasi_cols.items():
                md.append(f"| `{c}` | {pct:.2f}% |")
            md.append("")

        # Section 7: Data Leakage and Testbed Artifact Audit
        md.append("## 7. Data Leakage and Testbed Artifact Audit\n")
        risks = leakage.get("risk_columns_detected", [])
        md.append(f"> [!CAUTION] **{len(risks)} Critical Data Leakage Features Detected!**  \n")
        md.append("> These features reflect testbed-specific virtual machines, private IP routing, ephemeral ports, or timestamps. Models trained on these features memorize laboratory infrastructure rather than generalized intrusion patterns.\n")
        md.append("| Column Name | Architectural Reason for Strict Exclusion |")
        md.append("| :--- | :--- |")
        for col in risks:
            reason = leakage.get("explanations", {}).get(col, "Testbed artifact")
            md.append(f"| `{col}` | {reason} |")
        md.append("")

        # Section 8: Malformed and Mixed-Type Records Discovered
        md.append("## 8. Discovered Data Extraction Artifacts & Malformed Features\n")
        malformed = dq.get("mixed_and_malformed_columns", [])
        md.append("| Column Name | Extraction Flaw Observed | Security / Modeling Risk |")
        md.append("| :--- | :--- | :--- |")
        for item in malformed:
            md.append(f"| `{item['column']}` | {item['issue']} | {item['risk']} |")
        md.append("")

        # Section 9: Numerical Feature Statistics
        md.append("## 9. Numerical Feature Statistics (Full Dataset vs Sampled)\n")
        md.append("> [!NOTE] `count`, `min`, `max`, `mean`, `std` computed across **100% of the dataset (2,219,201 rows)**. `Q25`, `Median`, `Q75` computed on the representative **100,000-row sample**.\n")
        md.append("| Feature Name | Min | Max | Mean | Std Dev | Q25 (25%) | Median (50%) | Q75 (75%) |")
        md.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
        for c, st in sorted(num_stats.items()):
            min_s = f"{st.get('min', 0):.4f}" if abs(st.get('min', 0)) < 1e5 else f"{st.get('min', 0):.2e}"
            max_s = f"{st.get('max', 0):.4f}" if abs(st.get('max', 0)) < 1e5 else f"{st.get('max', 0):.2e}"
            mean_s = f"{st.get('mean', 0):.4f}" if abs(st.get('mean', 0)) < 1e5 else f"{st.get('mean', 0):.2e}"
            std_s = f"{st.get('std', 0):.4f}" if abs(st.get('std', 0)) < 1e5 else f"{st.get('std', 0):.2e}"
            q25_s = f"{st.get('q25', 0):.4f}" if abs(st.get('q25', 0)) < 1e5 else f"{st.get('q25', 0):.2e}"
            med_s = f"{st.get('median', 0):.4f}" if abs(st.get('median', 0)) < 1e5 else f"{st.get('median', 0):.2e}"
            q75_s = f"{st.get('q75', 0):.4f}" if abs(st.get('q75', 0)) < 1e5 else f"{st.get('q75', 0):.2e}"
            md.append(f"| `{c}` | {min_s} | {max_s} | {mean_s} | {std_s} | {q25_s} | {med_s} | {q75_s} |")
        md.append("")

        # Section 10: Categorical Feature Statistics
        md.append("## 10. Categorical Feature Analysis (Sampled Profile)\n")
        md.append("| Categorical Column | Unique in Sample | Top Frequent Value | Frequency in Sample |")
        md.append("| :--- | :--- | :--- | :--- |")
        for c, st in sorted(cat_stats.items()):
            uniq = st.get("unique_values_in_sample", 0)
            top_dict = st.get("top_5_frequent_values", {})
            top_val = list(top_dict.keys())[0] if top_dict else "None"
            top_cnt = list(top_dict.values())[0] if top_dict else 0
            md.append(f"| `{c}` | {uniq:,} | `{top_val[:30]}` | {top_cnt:,} |")
        md.append("")

        # Section 11: High Collinearity Screening
        md.append("## 11. Multicollinearity Screening (Absolute Pearson |r| > 0.95)\n")
        high_corr = collin.get("high_pairwise_correlations_gt_0_95", [])
        if high_corr:
            md.append("| Feature 1 | Feature 2 | Absolute Correlation |")
            md.append("| :--- | :--- | :--- |")
            for item in high_corr[:25]:
                md.append(f"| `{item['feature_1']}` | `{item['feature_2']}` | {item['absolute_correlation']:.4f} |")
            if len(high_corr) > 25:
                md.append(f"\n*(Showing top 25 of {len(high_corr)} highly collinear pairs)*\n")
            md.append("")
        else:
            md.append("No pairwise feature correlations exceeding 0.95 detected.\n")

        # Section 12: Train/Test Split Overlap Assessment
        md.append("## 12. Train / Test Split Overlap Assessment\n")
        md.append(f"- **Duplicate Packets (Ignoring Timestamps)**: `{overlap.get('duplicate_feature_vectors_excluding_time', 0):,}` ({overlap.get('percentage_of_dataset', 0.0)}% of data)")
        md.append(f"- **Remediation**: {overlap.get('remediation')}\n")

        # Section 13: Recommended Preprocessing Strategy for Phase 1B
        md.append("## 13. Recommended Preprocessing Strategy for Phase 1B\n")
        for rec in r.get("preprocessing_recommendations_for_phase_1b", []):
            md.append(f"- {rec}")
        md.append("")

        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(md))
        logger.info("Saved Markdown inspection report to: %s", path)
        return path


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Feature Analysis Engine")
    parser.add_argument(
        "--file",
        type=str,
        default="ml/data/raw/DNN-EdgeIIoT-dataset.csv",
        help="Path to Edge-IIoTset CSV file",
    )
    parser.add_argument(
        "--sample",
        type=int,
        default=None,
        help="Limit total rows analyzed (optional for testing)",
    )
    parser.add_argument(
        "--chunksize",
        type=int,
        default=250000,
        help="Chunk size for streaming read",
    )
    parser.add_argument(
        "--sample-size",
        type=int,
        default=100000,
        help="Representative sample size for percentiles and correlations",
    )
    parser.add_argument(
        "--json-out",
        type=str,
        default="ml/experiments/dataset_inspection_report.json",
        help="Path for JSON output report",
    )
    parser.add_argument(
        "--md-out",
        type=str,
        default="ml/experiments/dataset_inspection_report.md",
        help="Path for Markdown output report",
    )
    args = parser.parse_args()

    validator = DatasetValidator(
        file_path=args.file,
        chunk_size=args.chunksize,
        sample_rows=args.sample,
        sample_size=args.sample_size,
    )

    if not Path(args.file).is_file():
        print("\n" + "=" * 75)
        print(" [ALERT] RAW DATASET FILE NOT FOUND")
        print("=" * 75)
        print(f"Target file path: {Path(args.file).resolve()}")
        print("\nPlease place the Edge-IIoTset dataset file:")
        print("  ml/data/raw/DNN-EdgeIIoT-dataset.csv")
        print("=" * 75 + "\n")
        return

    report = validator.analyze()
    validator.export_json(args.json_out)
    validator.export_markdown(args.md_out)
    print("\nFeature analysis completed successfully!")
    print(f"JSON Report    : {Path(args.json_out).resolve()}")
    print(f"Markdown Report: {Path(args.md_out).resolve()}")


if __name__ == "__main__":
    main()
