"""CyberShield FL - Comprehensive Non-Destructive Dataset Inspector.

Analyzes Edge-IIoTset tabular datasets without modifying raw files.
Reports:
- File inventory, dimensions, memory usage
- Column names, inferred data types
- Missing values and duplicate records
- Binary and multi-class target distribution
- Numerical and categorical feature partitions
- Data leakage audit (identifies testbed-specific IPs, timestamps, and transient ports)
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
from pathlib import Path
from typing import Any

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

# Known data leakage and non-generalizable testbed artifact fields in Edge-IIoTset
LEAKAGE_CANDIDATES = {
    "frame.time": "Timestamp causes temporal overfitting to the experimental recording window.",
    "ip.src_host": "Source IP memorizes specific attacker/victim virtual machines in the testbed.",
    "ip.dst_host": "Destination IP memorizes testbed server infrastructure rather than traffic behavior.",
    "tcp.srcport": "Ephemeral client port numbers are transient and not generalizable.",
    "tcp.dstport": "May artificially correlate with specific simulated services during testbed runs.",
    "arp.src.proto_ipv4": "Layer-2 ARP IP mapping causes local network memorization.",
    "arp.dst.proto_ipv4": "Layer-2 ARP IP mapping causes local network memorization.",
    "tcp.payload": "Raw unparsed payload strings can cause dimensionality explosion or leakage.",
}


def format_bytes(size: int) -> str:
    """Format bytes into readable units."""
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if size < 1024.0:
            return f"{size:.2f} {unit}"
        size /= 1024.0
    return f"{size:.2f} PB"


def find_raw_datasets(raw_dir: Path) -> list[Path]:
    """Find CSV and Parquet files in raw data directory."""
    if not raw_dir.is_dir():
        return []
    valid_exts = {".csv", ".parquet", ".tsv"}
    return [p for p in raw_dir.rglob("*") if p.is_file() and p.suffix.lower() in valid_exts]


def inspect_dataset(file_path: Path, sample_rows: int | None = None) -> dict[str, Any]:
    """Perform non-destructive inspection of dataset file."""
    import pandas as pd

    logger.info("Inspecting dataset file: %s", file_path)
    file_size = file_path.stat().st_size

    # Read data safely
    if sample_rows:
        logger.info("Reading sample of %d rows for rapid inspection...", sample_rows)
        df = pd.read_csv(file_path, nrows=sample_rows, low_memory=False)
        total_rows_estimated = f"{sample_rows} (Sampled)"
    else:
        logger.info("Reading full dataset into memory...")
        df = pd.read_csv(file_path, low_memory=False)
        total_rows_estimated = len(df)

    # Basic Dimensions
    num_rows, num_cols = df.shape
    memory_usage = df.memory_usage(deep=True).sum()

    # Column inspection
    columns = list(df.columns)
    data_types = {col: str(dtype) for col, dtype in df.dtypes.items()}

    # Missing values
    missing_counts = df.isnull().sum()
    missing_summary = {
        col: int(count)
        for col, count in missing_counts.items()
        if count > 0
    }

    # Duplicates
    num_duplicates = int(df.duplicated().sum())

    # Target Column Identification
    target_binary_col = None
    target_multiclass_col = None

    for col in columns:
        col_clean = col.strip().lower()
        if col_clean in ["attack_label", "label", "binary_label"]:
            target_binary_col = col
        elif col_clean in ["attack_type", "attack_category", "class"]:
            target_multiclass_col = col

    # Class distributions
    class_distribution: dict[str, Any] = {}
    if target_binary_col and target_binary_col in df:
        bin_counts = df[target_binary_col].value_counts(dropna=False).to_dict()
        bin_pcts = (df[target_binary_col].value_counts(normalize=True) * 100).round(2).to_dict()
        class_distribution["binary_target"] = {
            "column_name": target_binary_col,
            "counts": {str(k): int(v) for k, v in bin_counts.items()},
            "percentages": {str(k): float(v) for k, v in bin_pcts.items()},
        }

    if target_multiclass_col and target_multiclass_col in df:
        multi_counts = df[target_multiclass_col].value_counts(dropna=False).to_dict()
        multi_pcts = (df[target_multiclass_col].value_counts(normalize=True) * 100).round(2).to_dict()
        class_distribution["multiclass_target"] = {
            "column_name": target_multiclass_col,
            "counts": {str(k): int(v) for k, v in multi_counts.items()},
            "percentages": {str(k): float(v) for k, v in multi_pcts.items()},
        }

    # Partition Numerical vs Categorical features (excluding target columns)
    targets = {c for c in [target_binary_col, target_multiclass_col] if c is not None}
    feature_cols = [c for c in columns if c not in targets]

    numerical_features = [
        c for c in feature_cols if pd.api.types.is_numeric_dtype(df[c])
    ]
    categorical_features = [
        c for c in feature_cols if not pd.api.types.is_numeric_dtype(df[c])
    ]

    # Data Leakage Audit
    detected_leakages: dict[str, str] = {}
    for col in columns:
        for leak_col, explanation in LEAKAGE_CANDIDATES.items():
            if leak_col.lower() in col.lower():
                detected_leakages[col] = explanation

    report: dict[str, Any] = {
        "file_name": file_path.name,
        "file_path": str(file_path),
        "file_size": format_bytes(file_size),
        "file_size_bytes": file_size,
        "rows": num_rows,
        "columns_count": num_cols,
        "memory_usage": format_bytes(memory_usage),
        "duplicate_rows": num_duplicates,
        "missing_values_count_by_col": missing_summary,
        "total_columns_with_missing_values": len(missing_summary),
        "numerical_features_count": len(numerical_features),
        "numerical_features": numerical_features,
        "categorical_features_count": len(categorical_features),
        "categorical_features": categorical_features,
        "class_distribution": class_distribution,
        "data_leakage_audit": {
            "risk_columns_detected": list(detected_leakages.keys()),
            "details": detected_leakages,
        },
        "all_columns": columns,
        "data_types": data_types,
    }

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Dataset Inspector")
    parser.add_argument(
        "--file",
        type=str,
        default=None,
        help="Path to specific dataset CSV file to inspect",
    )
    parser.add_argument(
        "--sample",
        type=int,
        default=None,
        help="Number of rows to sample for fast inspection (default: inspect full file)",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="ml/experiments/dataset_inspection_report.json",
        help="Path to save JSON inspection report",
    )
    args = parser.parse_args()

    raw_dir = Path("ml/data/raw")
    target_file = Path(args.file) if args.file else None

    if not target_file:
        available_files = find_raw_datasets(raw_dir)
        if not available_files:
            print("\n" + "=" * 75)
            print(" DATASET STATUS: NO RAW DATASET FOUND IN 'ml/data/raw/'")
            print("=" * 75)
            print("\nEdge-IIoTset must be acquired before running full analysis.")
            print("\nRecommended dataset file:")
            print("  - File: 'DNN-EdgeIIoT-dataset.csv' (~2.21M records, ~63 columns)")
            print("\nOfficial Download Sources:")
            print("  1. IEEE DataPort (Original Reference):")
            print("     URL: https://ieee-dataport.org/8939")
            print("     Requirement: IEEE Account (Institutional/University subscription)")
            print("\n  2. Official Author Public Mirror (Kaggle):")
            print("     URL: https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot")
            print("     Requirement: Free Kaggle account")
            print("\nPlacement Instruction:")
            print(f"  Place the CSV file into: {raw_dir.resolve()}/")
            print("  Then re-run: python scripts/inspect_dataset.py")
            print("=" * 75 + "\n")
            return
        target_file = available_files[0]

    if not target_file.is_file():
        logger.error("Target dataset file does not exist: %s", target_file)
        sys.exit(1)

    try:
        report = inspect_dataset(target_file, sample_rows=args.sample)

        # Print summary
        print("\n" + "=" * 75)
        print(" DATASET INSPECTION SUMMARY ")
        print("=" * 75)
        print(f"  File Name           : {report['file_name']}")
        print(f"  File Size           : {report['file_size']}")
        print(f"  Total Records (Rows): {report['rows']:,}")
        print(f"  Total Columns       : {report['columns_count']}")
        print(f"  Duplicate Rows      : {report['duplicate_rows']:,}")
        print(f"  Missing Value Cols  : {report['total_columns_with_missing_values']}")
        print(f"  Numerical Features  : {report['numerical_features_count']}")
        print(f"  Categorical Features: {report['categorical_features_count']}")

        print("\n  [Target Analysis]:")
        for target_type, target_info in report.get("class_distribution", {}).items():
            print(f"    - {target_type} ({target_info.get('column_name')}):")
            for cls_name, count in target_info.get("counts", {}).items():
                pct = target_info.get("percentages", {}).get(cls_name, 0.0)
                print(f"        {cls_name:<20}: {count:>10,} ({pct:>5.2f}%)")

        print("\n  [Data Leakage & Artifact Warning]:")
        detected_risks = report.get("data_leakage_audit", {}).get("risk_columns_detected", [])
        if detected_risks:
            print(f"    WARNING: {len(detected_risks)} potential data leakage columns detected!")
            for col in detected_risks:
                reason = report["data_leakage_audit"]["details"][col]
                print(f"      * {col:<20}: {reason}")
            print("    RECOMMENDATION: Exclude these columns from model input features.")
        else:
            print("    No immediate IP/timestamp leakage columns detected.")

        # Save JSON output
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
        print(f"\n  Inspection report saved to: {out_path.resolve()}")
        print("=" * 75 + "\n")

    except Exception as exc:
        logger.error("Dataset inspection failed: %s", exc, exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
