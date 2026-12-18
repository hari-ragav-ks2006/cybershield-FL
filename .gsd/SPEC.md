---
status: FINALIZED
created: 2026-12-03T09:30:00+05:30
finalized: 2026-12-03T09:30:00+05:30
---

# CyberShield FL

> **Status**: `FINALIZED`

## Vision

CyberShield FL is a privacy-preserving collaborative network intrusion detection system trained using Federated Learning (Flower + FedAvg) on the Edge-IIoTset dataset without centralizing raw client traffic. It compares Centralized, Federated IID, and Federated Non-IID PyTorch MLP models (`48 -> 256 -> 128 -> 64 -> 1`) and exposes experiment analytics, client heterogeneity diagnostics, model registry metadata, and real-time 48-feature intrusion inference through a FastAPI backend and React dashboard.

## Goals

1. **Leakage-Free Preprocessing & Federated Partitioning** — Process the 2,219,201-row Edge-IIoTset CSV into an isolated 48-feature representation (`train.pt`, `val.pt`, `test.pt`) and partition training data into 5 IID and 5 Non-IID simulated clients without cross-split duplicate collisions.
2. **Centralized vs. Federated Benchmarking** — Train and evaluate a Centralized baseline MLP (`90.52%` test accuracy / `80.82%` F1), a 5-client Federated IID model (`87.87%` / `77.55%` F1), and a 5-client Federated Non-IID model (`90.09%` / `79.71%` F1) under consistent evaluation metrics.
3. **Production-Ready API & Interactive Dashboard** — Serve persisted experiment telemetry and live inference via FastAPI + SQLAlchemy (PostgreSQL target, SQLite isolated test/dev mode) and visualize system results in a 6-page React + Vite + Tailwind CSS dashboard.

## Non-Goals (Out of Scope)

- Modifying completed Phase 1–3 ML/FL artifacts, retraining models, or altering central/federated checkpoints.
- Differential Privacy, Secure Aggregation, FedProx, multiclass attack-type classification, raw CSV/PCAP upload parsing, or user authentication in this milestone.
- Installing unapproved production host software (such as PostgreSQL/Docker) without explicit authorization.

## Constraints

- Strict 48-feature preprocessed `float32` input contract (`POST /api/predict`).
- Existing Python environment `.venv\Scripts\python.exe` must run `pytest` via `-m pytest` due to Windows Application Control policy.
- No secrets (`.env`), virtual environments (`.venv/`), raw CSVs (`*.csv`), tensors (`*.pt`), fitted preprocessors (`*.joblib`), checkpoints, or local SQLite DB files may be committed to Git.

## Success Criteria

- [x] Phase 0–1C: Dataset inspection, leakage-aware 48-feature preprocessing, and 5-client IID/Non-IID partitioning verified.
- [x] Phase 2–3: Centralized baseline and Flower FedAvg (IID & Non-IID) training & evaluation verified.
- [x] Phase 4: FastAPI backend, Alembic migrations, importer, and inference API passing automated tests.
- [x] Phase 5: Multi-environment Editorial × Architectural Astrolabe React + R3F/Three.js + Vite + Tailwind CSS + ESLint dashboard (`#0D0D11` Obsidian, `#6B1D2F` Deep Burgundy, `#F6F3EC` Alabaster, `#17171D` Graphite, `#D96B38` Muted Orange, `#B8ACD8` Lavender, `#B89552` Aged Brass; `Syne`, `Instrument Serif`, `DM Sans`, `Space Mono`) built, browser-verified across desktop/tablet/mobile/reduced-motion (`phase-7-dramatic-redesign`), and integrated with hardened FastAPI endpoints (Vercel compatibility configured locally; zero deployments performed).
