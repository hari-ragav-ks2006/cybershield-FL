"""CyberShield FL - Feature Analysis & Dataset Validation Engine (Phase 1A).

Performs exhaustive, reproducible, non-destructive inspection of Edge-IIoTset:
1. CSV structure, dimensions, memory usage
2. Target column identification and class distributions (binary and multi-class)
3. Numerical and categorical feature taxonomy
4. Missing values, infinite values, and duplicate records
5. Constant and quasi-constant feature detection
6. Multicollinearity / high correlation screening
7. Data leakage audit (identifies testbed-specific IPs, ephemeral ports, timestamps)
8. Potential train/test split similarity & overlap evaluation
9. Exports comprehensive JSON and Markdown reports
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
    "tcp.srcport": "Ephemeral client port numbers are transient and have zero generalization capability.",
    "tcp.dstport": "May artificially correlate with specific testbed service configurations during runs.",
    "arp.src.proto_ipv4": "Local Layer-2 ARP mappings bind classification to the private lab subnet.",
    "arp.dst.proto_ipv4": "Local Layer-2 ARP mappings bind classification to the private lab subnet.",
    "tcp.payload": "Unparsed raw payload string causes high-cardinality dimensionality explosion/leakage.",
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
    """Analyzes and validates raw Edge-IIoTset tabular datasets."""

    def __init__(self, file_path: Path | str, sample_rows: int | None = None) -> None:
        self.file_path = Path(file_path)
        self.sample_rows = sample_rows
        self.df: pd.DataFrame | None = None
        self.report: dict[str, Any] = {}

    def load_data(self) -> pd.DataFrame:
        """Load dataset safely with type handling."""
        if not self.file_path.is_file():
            raise FileNotFoundError(f"Dataset file not found at: {self.file_path}")

        file_size = self.file_path.stat().st_size
        logger.info(
            "Loading dataset: %s (%s)...",
            self.file_path.name,
            format_bytes(file_size),
        )

        if self.sample_rows:
            logger.info("Sampling first %d rows...", self.sample_rows)
            self.df = pd.read_csv(self.file_path, nrows=self.sample_rows, low_memory=False)
        else:
            self.df = pd.read_csv(self.file_path, low_memory=False)

        logger.info("Successfully loaded %d rows, %d columns.", len(self.df), len(self.df.columns))
        return self.df

    def analyze(self) -> dict[str, Any]:
        """Execute complete feature analysis and validation suite."""
        if self.df is None:
            self.load_data()
        df = self.df
        assert df is not None

        # 1. Dimensions and memory
        num_rows, num_cols = df.shape
        memory_bytes = int(df.memory_usage(deep=True).sum())

        # Strip whitespace from column names if present
        df.columns = [c.strip() for c in df.columns]
        columns = list(df.columns)

        # 2. Identify target columns
        binary_target_col = None
        multiclass_target_col = None

        for col in columns:
            col_lower = col.lower()
            if col_lower in ["attack_label", "label", "binary_label"]:
                binary_target_col = col
            elif col_lower in ["attack_type", "attack_category", "class"]:
                multiclass_target_col = col

        # Target distribution
        target_analysis: dict[str, Any] = {}
        if binary_target_col and binary_target_col in df:
            bin_counts = df[binary_target_col].value_counts(dropna=False).to_dict()
            bin_pcts = (df[binary_target_col].value_counts(normalize=True) * 100).round(2).to_dict()
            target_analysis["binary_target"] = {
                "column": binary_target_col,
                "counts": {str(k): int(v) for k, v in bin_counts.items()},
                "percentages": {str(k): float(v) for k, v in bin_pcts.items()},
                "class_mapping_meaning": {
                    "0": "Benign / Normal Network Traffic",
                    "1": "Malicious / Cyberattack Activity",
                },
            }

        if multiclass_target_col and multiclass_target_col in df:
            multi_counts = df[multiclass_target_col].value_counts(dropna=False).to_dict()
            multi_pcts = (df[multiclass_target_col].value_counts(normalize=True) * 100).round(2).to_dict()
            target_analysis["multiclass_target"] = {
                "column": multiclass_target_col,
                "counts": {str(k): int(v) for k, v in multi_counts.items()},
                "percentages": {str(k): float(v) for k, v in multi_pcts.items()},
            }

        # 3. Categorical vs Numerical features
        targets = {c for c in [binary_target_col, multiclass_target_col] if c is not None}
        feature_cols = [c for c in columns if c not in targets]

        numerical_cols: list[str] = []
        categorical_cols: list[str] = []

        for c in feature_cols:
            if pd.api.types.is_numeric_dtype(df[c]):
                numerical_cols.append(c)
            else:
                categorical_cols.append(c)

        # 4. Missing values, infinite values, and duplicates
        missing_counts = df.isnull().sum()
        missing_report = {
            col: int(count) for col, count in missing_counts.items() if count > 0
        }

        # Infinite values in numerical features
        infinite_report: dict[str, int] = {}
        for c in numerical_cols:
            inf_count = int(np.isinf(df[c].dropna()).sum())
            if inf_count > 0:
                infinite_report[c] = inf_count

        duplicate_count = int(df.duplicated().sum())
        duplicate_pct = round((duplicate_count / num_rows) * 100, 2) if num_rows > 0 else 0.0

        # 5. Constant and Quasi-Constant features (near zero variance)
        constant_cols: list[str] = []
        quasi_constant_cols: dict[str, float] = {}

        for c in feature_cols:
            unique_count = df[c].nunique(dropna=False)
            if unique_count <= 1:
                constant_cols.append(c)
            elif unique_count > 1 and num_rows > 100:
                # Top value frequency ratio > 99.9%
                top_freq = df[c].value_counts(normalize=True, dropna=False).iloc[0]
                if top_freq >= 0.999:
                    quasi_constant_cols[c] = round(float(top_freq * 100), 2)

        # 6. Multicollinearity / High Correlation screening among numerical features
        high_correlations: list[dict[str, Any]] = []
        if len(numerical_cols) > 1:
            try:
                corr_matrix = df[numerical_cols].corr(numeric_only=True).abs()
                upper_tri = np.triu(np.ones(corr_matrix.shape), k=1).astype(bool)
                high_corr_indices = np.where((corr_matrix.values > 0.95) & upper_tri)

                for row_idx, col_idx in zip(*high_corr_indices):
                    feat_a = corr_matrix.index[row_idx]
                    feat_b = corr_matrix.columns[col_idx]
                    r_val = float(corr_matrix.iloc[row_idx, col_idx])
                    high_correlations.append({
                        "feature_1": feat_a,
                        "feature_2": feat_b,
                        "absolute_correlation": round(r_val, 4),
                    })
            except Exception as e:
                logger.warning("Correlation matrix computation skipped: %s", e)

        # 7. Data Leakage Audit
        detected_leakages: dict[str, str] = {}
        for col in columns:
            col_clean = col.lower()
            for leak_key, explanation in DATA_LEAKAGE_COLUMNS.items():
                if leak_key.lower() == col_clean or leak_key.lower() in col_clean:
                    detected_leakages[col] = explanation

        # 8. Train/Test Split similarity & potential overlap risk analysis
        # Check if identical feature vectors exist across benign and attack classes
        feature_sub_df = df[feature_cols]
        feature_duplicate_count = int(feature_sub_df.duplicated().sum())

        overlap_risk_assessment = {
            "duplicate_feature_vectors_count": feature_duplicate_count,
            "duplicate_feature_percentage": round(
                (feature_duplicate_count / num_rows) * 100, 2
            ) if num_rows > 0 else 0.0,
            "warning": (
                "Identical feature vectors appear across multiple records. "
                "If non-temporal random splitting is performed, identical packets "
                "could appear in both train and test splits, causing optimistic test bias. "
                "Deduplication or grouped partitioning is recommended."
            ) if feature_duplicate_count > 0 else "No exact feature vector duplicates detected.",
        }

        # Assemble Master Report
        self.report = {
            "file_name": self.file_path.name,
            "file_size": format_bytes(self.file_path.stat().st_size),
            "rows": num_rows,
            "columns_count": num_cols,
            "memory_usage": format_bytes(memory_bytes),
            "binary_target_identified": binary_target_col,
            "multiclass_target_identified": multiclass_target_col,
            "target_analysis": target_analysis,
            "feature_counts": {
                "total_features": len(feature_cols),
                "numerical_features_count": len(numerical_cols),
                "categorical_features_count": len(categorical_cols),
            },
            "numerical_features": numerical_cols,
            "categorical_features": categorical_cols,
            "data_quality": {
                "duplicate_rows": duplicate_count,
                "duplicate_percentage": duplicate_pct,
                "columns_with_missing_values": missing_report,
                "columns_with_infinite_values": infinite_report,
                "constant_columns": constant_cols,
                "quasi_constant_columns": quasi_constant_cols,
            },
            "high_correlations_gt_0_95": high_correlations,
            "data_leakage_audit": {
                "risk_columns_detected": list(detected_leakages.keys()),
                "explanations": detected_leakages,
            },
            "train_test_overlap_analysis": overlap_risk_assessment,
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
        """Export comprehensive readable markdown report."""
        path = Path(out_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        r = self.report

        md = []
        md.append("# CyberShield FL – Edge-IIoTset Inspection & Validation Report (Phase 1A)\n")
        md.append(f"**Dataset File**: `{r.get('file_name')}`  ")
        md.append(f"**File Size**: `{r.get('file_size')}`  ")
        md.append(f"**Total Records (Rows)**: `{r.get('rows', 0):,}`  ")
        md.append(f"**Total Columns**: `{r.get('columns_count', 0)}`  ")
        md.append(f"**Memory Footprint**: `{r.get('memory_usage')}`\n")
        md.append("---\n")

        # Target distribution
        md.append("## 1. Ground Truth Target Identification\n")
        bin_info = r.get("target_analysis", {}).get("binary_target", {})
        if bin_info:
            md.append(f"### Primary Binary Target: `{bin_info.get('column')}`\n")
            md.append("| Label | Class Meaning | Record Count | Percentage |")
            md.append("| :--- | :--- | :--- | :--- |")
            for lbl, count in bin_info.get("counts", {}).items():
                pct = bin_info.get("percentages", {}).get(lbl, 0.0)
                meaning = bin_info.get("class_mapping_meaning", {}).get(str(lbl), "Unknown")
                md.append(f"| `{lbl}` | **{meaning}** | {count:,} | {pct:.2f}% |")
            md.append("")

        multi_info = r.get("target_analysis", {}).get("multiclass_target", {})
        if multi_info:
            md.append(f"### Multi-Class Threat Target: `{multi_info.get('column')}`\n")
            md.append("| Threat Category / Attack Type | Count | Percentage |")
            md.append("| :--- | :--- | :--- |")
            for cat, count in multi_info.get("counts", {}).items():
                pct = multi_info.get("percentages", {}).get(cat, 0.0)
                md.append(f"| `{cat}` | {count:,} | {pct:.2f}% |")
            md.append("")

        # Data quality
        md.append("## 2. Data Quality & Hygiene Assessment\n")
        dq = r.get("data_quality", {})
        md.append(f"- **Duplicate Rows**: `{dq.get('duplicate_rows', 0):,}` ({dq.get('duplicate_percentage', 0.0)}% of dataset)")
        md.append(f"- **Constant Columns (Zero Variance)**: `{len(dq.get('constant_columns', []))}` columns")
        if dq.get("constant_columns"):
            md.append(f"  - `{', '.join(dq.get('constant_columns', []))}`")
        md.append(f"- **Quasi-Constant Columns (>99.9% Single Value)**: `{len(dq.get('quasi_constant_columns', {}))}` columns\n")

        # Missing & Infinite
        missing = dq.get("columns_with_missing_values", {})
        md.append(f"### Missing Values (`NaN`): {len(missing)} columns affected\n")
        if missing:
            md.append("| Column Name | Missing Count | Missing % |")
            md.append("| :--- | :--- | :--- |")
            total_r = r.get("rows", 1)
            for col, count in missing.items():
                md.append(f"| `{col}` | {count:,} | {(count / total_r) * 100:.2f}% |")
            md.append("")
        else:
            md.append("No missing (`NaN`) values detected.\n")

        # Data Leakage
        md.append("## 3. Data Leakage & Testbed Artifact Audit\n")
        leakage = r.get("data_leakage_audit", {})
        risks = leakage.get("risk_columns_detected", [])
        if risks:
            md.append(f"> [!WARNING] **{len(risks)} Critical Data Leakage Columns Detected!**  \n")
            md.append("> These features reflect testbed-specific infrastructure, virtual machine IP addresses, or temporal sequences. If left in training data, the model will memorize lab network topology rather than general intrusion behaviors.\n")
            md.append("| Column Name | Architectural Reason for Exclusion |")
            md.append("| :--- | :--- |")
            for col in risks:
                reason = leakage.get("explanations", {}).get(col, "Testbed identifier")
                md.append(f"| `{col}` | {reason} |")
            md.append("")
        else:
            md.append("No immediate IP/timestamp data leakage columns detected.\n")

        # Collinearity
        md.append("## 4. Collinear Features Screening (Absolute Correlation > 0.95)\n")
        high_corr = r.get("high_correlations_gt_0_95", [])
        if high_corr:
            md.append("| Feature 1 | Feature 2 | Absolute Pearson Correlation |")
            md.append("| :--- | :--- | :--- |")
            for item in high_corr[:25]:
                md.append(f"| `{item['feature_1']}` | `{item['feature_2']}` | {item['absolute_correlation']:.4f} |")
            if len(high_corr) > 25:
                md.append(f"\n*(Showing top 25 of {len(high_corr)} highly correlated pairs)*\n")
            md.append("")
        else:
            md.append("No pairwise feature correlations exceeding 0.95 detected.\n")

        # Overlap
        md.append("## 5. Potential Train/Test Split Leakage & Overlap\n")
        overlap = r.get("train_test_overlap_analysis", {})
        md.append(f"- **Duplicate Feature Vectors**: `{overlap.get('duplicate_feature_vectors_count', 0):,}`")
        md.append(f"- **Warning & Remediation**: {overlap.get('warning')}\n")

        md.append("---\n")
        md.append("## 6. Preprocessing Recommendation for Phase 1B\n")
        md.append("1. **Feature Dropping**: Strip all detected data leakage columns and zero-variance constant columns.")
        md.append("2. **Imputation & Infinite Value Remediation**: Impute missing values with column medians or category modes; replace `inf` with boundary extremes.")
        md.append("3. **Encoding**: One-Hot / Target Encode categorical protocol columns (`http.request.method`, `mqtt.topic`).")
        md.append("4. **Leakage-Free Scaling**: Fit `StandardScaler` / `MinMaxScaler` exclusively on the central training split ($70\\%$), transforming validation and test splits using stored training parameters.")
        md.append("5. **Strict Test Isolation**: Keep 15% central test split held out completely from all 5 federated client training partitions.\n")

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
        help="Sample rows for rapid testing",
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

    validator = DatasetValidator(file_path=args.file, sample_rows=args.sample)

    if not Path(args.file).is_file():
        print("\n" + "=" * 75)
        print(" [ALERT] RAW DATASET FILE NOT FOUND")
        print("=" * 75)
        print(f"Target file path: {Path(args.file).resolve()}")
        print("\nPlease place the Edge-IIoTset dataset file:")
        print("  ml/data/raw/DNN-EdgeIIoT-dataset.csv")
        print("\nOfficial Download Portals:")
        print("  1. IEEE DataPort: https://ieee-dataport.org/8939")
        print("  2. Kaggle (Author Mirror): https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot")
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
