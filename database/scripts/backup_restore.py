"""CyberShield FL - Database Backup, SHA-256 Verification & Restore Utility.

Supports PostgreSQL (via pg_dump / pg_restore using PGPASSWORD env without CLI
credential exposure) and isolated SQLite databases (via sqlite3.Connection.backup).
Writes an accompanying `.sha256` checksum manifest for integrity verification.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from urllib.parse import urlparse

from backend.app.core.config import PROJECT_ROOT, get_settings
from backend.app.core.security_audit import redact_sensitive


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _sqlite_path_from_url(url: str) -> Path:
    raw = url.removeprefix("sqlite:///")
    p = Path(raw)
    if not p.is_absolute():
        p = PROJECT_ROOT / p
    return p.resolve()


def create_backup(output_dir: Path, database_url: str | None = None) -> dict[str, str]:
    settings = get_settings()
    url = database_url or settings.effective_database_url
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%SZ")

    if url.startswith("sqlite:///"):
        src_path = _sqlite_path_from_url(url)
        if not src_path.is_file():
            raise FileNotFoundError(f"SQLite database not found: {src_path}")
        dest = (output_dir / f"cybershield_sqlite_{stamp}.db").resolve()
        src_conn = sqlite3.connect(str(src_path))
        dst_conn = sqlite3.connect(str(dest))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()
    elif url.startswith("postgresql"):
        parsed = urlparse(url.replace("postgresql+psycopg://", "postgresql://"))
        dest = (output_dir / f"cybershield_pg_{stamp}.dump").resolve()
        env = os.environ.copy()
        if parsed.password:
            env["PGPASSWORD"] = parsed.password
        env["PGSSLMODE"] = settings.effective_sslmode
        cmd = [
            "pg_dump",
            "-Fc",
            "-h",
            parsed.hostname or "localhost",
            "-p",
            str(parsed.port or 5432),
            "-U",
            parsed.username or "cybershield",
            "-f",
            str(dest),
            parsed.path.lstrip("/") or "cybershield_db",
        ]
        subprocess.run(cmd, env=env, check=True)
    else:
        raise ValueError(f"Unsupported database dialect: {redact_sensitive(url)}")

    digest = compute_sha256(dest)
    manifest = dest.with_suffix(dest.suffix + ".sha256")
    manifest.write_text(f"{digest}  {dest.name}\n", encoding="utf-8")
    return {"backup_file": str(dest), "manifest_file": str(manifest), "sha256": digest}


def verify_backup(backup_file: Path) -> bool:
    manifest = backup_file.with_suffix(backup_file.suffix + ".sha256")
    if not backup_file.is_file() or not manifest.is_file():
        return False
    expected = manifest.read_text(encoding="utf-8").strip().split()[0]
    actual = compute_sha256(backup_file)
    return expected == actual


def restore_backup(backup_file: Path, database_url: str | None = None) -> dict[str, str]:
    if not verify_backup(backup_file):
        raise ValueError("Backup integrity verification failed (missing or mismatched .sha256).")

    settings = get_settings()
    url = database_url or settings.effective_database_url
    if url.startswith("sqlite:///"):
        target_path = _sqlite_path_from_url(url)
        target_path.parent.mkdir(parents=True, exist_ok=True)
        src_conn = sqlite3.connect(str(backup_file))
        dst_conn = sqlite3.connect(str(target_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()
        return {"status": "restored", "dialect": "sqlite", "target": str(target_path)}

    if url.startswith("postgresql"):
        parsed = urlparse(url.replace("postgresql+psycopg://", "postgresql://"))
        env = os.environ.copy()
        if parsed.password:
            env["PGPASSWORD"] = parsed.password
        env["PGSSLMODE"] = settings.effective_sslmode
        cmd = [
            "pg_restore",
            "--clean",
            "--if-exists",
            "-h",
            parsed.hostname or "localhost",
            "-p",
            str(parsed.port or 5432),
            "-U",
            parsed.username or "cybershield",
            "-d",
            parsed.path.lstrip("/") or "cybershield_db",
            str(backup_file),
        ]
        subprocess.run(cmd, env=env, check=True)
        return {"status": "restored", "dialect": "postgresql", "target": parsed.path.lstrip("/")}

    raise ValueError("Unsupported database dialect for restore.")


def main() -> int:
    parser = argparse.ArgumentParser(description="CyberShield FL backup/restore manager")
    sub = parser.add_subparsers(dest="command", required=True)

    p_bkp = sub.add_parser("backup", help="Create checksummed DB backup")
    p_bkp.add_argument("--out-dir", default="database/backups", help="Destination backup folder")
    p_bkp.add_argument("--database-url", default=None, help="Optional database URL override")

    p_ver = sub.add_parser("verify", help="Verify backup against .sha256 manifest")
    p_ver.add_argument("backup_file", help="Path to backup artifact")

    p_res = sub.add_parser("restore", help="Verify SHA-256 and restore backup")
    p_res.add_argument("backup_file", help="Path to backup artifact")
    p_res.add_argument("--database-url", default=None, help="Optional target database URL")

    args = parser.parse_args()
    if args.command == "backup":
        out = create_backup(Path(args.out_dir), args.database_url)
        print(json.dumps(out, indent=2))
        return 0
    if args.command == "verify":
        ok = verify_backup(Path(args.backup_file))
        print(json.dumps({"backup_file": args.backup_file, "valid": ok}))
        return 0 if ok else 1
    if args.command == "restore":
        out = restore_backup(Path(args.backup_file), args.database_url)
        print(json.dumps(out, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
