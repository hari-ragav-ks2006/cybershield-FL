"""Check Git's index for private artifacts and optionally verify local release weights."""

from __future__ import annotations

import argparse
from pathlib import Path, PurePosixPath
import subprocess

from backend.app.services.checkpoint_integrity import (
    CHECKPOINT_SHA256,
    CheckpointUnavailableError,
    verified_bytes,
)

ROOT = Path(__file__).resolve().parents[1]
PRIVATE_EXTENSIONS = {
    ".env", ".dump", ".sqlitedb", ".sqlite", ".sqlite3", ".db", ".key",
    ".pem", ".p12", ".pfx", ".pt", ".pth", ".pkl", ".joblib", ".onnx",
    ".csv", ".pcap", ".pcapng", ".parquet", ".log",
}


def private_artifact(name: str) -> bool:
    path = PurePosixPath(name.lower())
    if path.name in {".env.example", ".gitkeep"}:
        return False
    return (
        path.name == ".env" or path.name.startswith(".env.")
        or path.suffix in PRIVATE_EXTENSIONS
        or path.name in {"id_rsa", "id_ed25519", "pgpass.conf", ".pgpass"}
        or name.lower().startswith(("ml/data/", "ml/models/checkpoints/", "backups/"))
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", action="store_true", help="Also require all five local checkpoints")
    args = parser.parse_args()
    names = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    blocked = [name for name in names if name and private_artifact(name)]
    for name in blocked:
        print(f"Review private artifact in Git index: {name!r}")

    if args.models:
        for name in CHECKPOINT_SHA256:
            if name == "baseline_best":
                path = ROOT / "ml/models/checkpoints/baseline_best.pt"
            else:
                split, tag = name.removeprefix("federated_").rsplit("_", 1)
                path = ROOT / "ml/experiments/federated" / split / f"global_{tag}.pt"
            try:
                verified_bytes(name, path)
            except CheckpointUnavailableError as err:
                blocked.append(name)
                print(f"{name}: {err}")
            else:
                print(f"{name}: verified")

    if blocked:
        return 1
    print("No prohibited artifact names found in the Git index.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
