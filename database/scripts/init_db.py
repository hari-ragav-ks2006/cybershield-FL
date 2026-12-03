"""CyberShield FL - Database Initialization & Experiment Import CLI.

Runs Alembic migrations (optional via --migrate) and idempotently imports
Phase 2 and Phase 3 experiment reports into the configured database.
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path

from alembic import command
from alembic.config import Config

from backend.app.core.config import PROJECT_ROOT, get_settings
from backend.app.core.database import SessionLocal
from backend.app.services.importer import import_all_experiments

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def run_migrations(database_url: str | None = None) -> None:
    """Apply Alembic migrations up to head."""
    alembic_cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
    if database_url:
        alembic_cfg.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(alembic_cfg, "head")
    logger.info("Alembic migrations applied cleanly (head).")


def main() -> None:
    parser = argparse.ArgumentParser(description="CyberShield FL Database Initializer & Importer")
    parser.add_argument("--migrate", action="store_true", help="Run alembic upgrade head first")
    parser.add_argument("--import-only", action="store_true", help="Only run experiment importer")
    args = parser.parse_args()

    settings = get_settings()
    logger.info("Target database dialect: %s", settings.database_dialect)

    if args.migrate and not args.import_only:
        run_migrations(settings.effective_database_url)

    with SessionLocal() as db:
        summary = import_all_experiments(db)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
