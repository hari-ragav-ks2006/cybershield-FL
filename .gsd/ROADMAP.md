---
milestone: CyberShield FL v1.0
version: 1.0.0
updated: 2026-12-03T09:30:00+05:30
---

# Roadmap

> **Current Phase:** 5 - React Frontend Dashboard
> **Status:** complete

## Must-Haves (from SPEC)

- [x] Leakage-free 48-feature Edge-IIoTset preprocessing and 5-client IID/Non-IID splits
- [x] Centralized vs. Federated IID vs. Federated Non-IID PyTorch MLP benchmarks
- [x] FastAPI + SQLAlchemy backend and inference endpoint verified by automated tests
- [x] React + Vite + Tailwind CSS 6-page dashboard integrated with live backend endpoints

---

## Phases

### Phase 0: Repository & Environment Foundation
**Status:** ✅ Complete
**Objective:** Establish project skeleton, documentation structure, dependencies, and environment audit (`docs/ENVIRONMENT_AUDIT.md`).

**Plans:**
- [x] Plan 0.1: Repository layout and `.venv` environment setup

---

### Phase 1: Dataset Analysis, Leakage-Aware Preprocessing & Client Partitioning
**Status:** ✅ Complete
**Objective:** Inspect 2,219,201 Edge-IIoTset rows (Phase 1A), build 48-feature `float32` preprocessor with zero cross-split collisions (Phase 1B), and construct 5 IID & 5 Non-IID client partitions (Phase 1C).
**Depends on:** Phase 0

**Plans:**
- [x] Plan 1.1: Phase 1A dataset inspection and feature analysis
- [x] Plan 1.2: Phase 1B preprocessing pipeline and float32 collision audit
- [x] Plan 1.3: Phase 1C five-client IID and Non-IID partitioning

---

### Phase 2: Centralized Baseline MLP Training
**Status:** ✅ Complete
**Objective:** Train and evaluate the centralized `48 -> 256 -> 128 -> 64 -> 1` PyTorch MLP baseline on the preprocessed Edge-IIoTset splits.
**Depends on:** Phase 1

**Plans:**
- [x] Plan 2.1: Centralized trainer, evaluation metrics, and baseline report

---

### Phase 3: Federated Learning with Flower and FedAvg
**Status:** ✅ Complete
**Objective:** Simulate 5-client FedAvg across IID and Non-IID partitions using Flower and benchmark convergence and test metrics against centralized training.
**Depends on:** Phase 2

**Plans:**
- [x] Plan 3.1: Flower client/server FedAvg implementation and IID vs. Non-IID evaluation

---

### Phase 4: FastAPI Backend & PostgreSQL Schema
**Status:** ✅ Complete
**Objective:** Implement FastAPI REST API, SQLAlchemy models, Alembic migrations (PostgreSQL target), experiment importer, and live 48-feature `/api/predict` inference service (validated on SQLite test DB).
**Depends on:** Phase 3

**Plans:**
- [x] Plan 4.1: FastAPI routers, database layer, importer, and automated API test suite

---

### Phase 5: React Frontend Dashboard
**Status:** 🔄 Awaiting Review (`phase-5-reimagination`)
**Objective:** Figma-first visual reimagination and full responsive implementation of CyberShield FL featuring an asymmetric sculptural 3D Landing page (`/`), Observatory overview (`/overview`), and 5 analytical/inference views (`Comparison`, `Experiment Details`, `Federated Clients`, `Model Registry`, `Intrusion Prediction`) consuming live FastAPI endpoints.
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Install specialized UX, 3D, motion & taste skills, Observatory tokens, and ESLint
- [x] Plan 5.2: Implement initial 3D Federated Security Observatory on `phase-5-visual-redesign`
- [x] Plan 5.3: Multi-viewport QA & GitHub push on `phase-5-visual-redesign`
- [x] Plan 5.4: Figma-first Design System & Editorial Daylight / Sculptural 3D Platform reimagination (`Syne`, `DM Sans`, `IBM Plex Mono`, `#F4F1E9`, `#C5ED70`, `#294B3A`, `#E98262`, `#B8ACD8`) on `phase-5-reimagination` (awaiting user review before Git commit/push)

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 0 | ✅ | 1/1 | 2026-12-03 |
| 1 | ✅ | 3/3 | 2026-12-03 |
| 2 | ✅ | 1/1 | 2026-12-03 |
| 3 | ✅ | 1/1 | 2026-12-03 |
| 4 | ✅ | 1/1 | 2026-12-03 |
| 5 | ✅ | 3/3 | 2026-12-03 |
