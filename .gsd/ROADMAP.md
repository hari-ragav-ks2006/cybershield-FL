---
milestone: CyberShield FL v1.0
version: 1.0.0
updated: 2026-12-03T09:30:00+05:30
---

# Roadmap

> **Current Phase:** 7B - Landing Page Kinetic Sculpture & Interaction Refinement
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
**Status:** ✅ Complete (`phase-5-editorial-astrolabe`)
**Objective:** Implement Concept C Bold Editorial Cybersecurity × Concept B Architectural Astrolabe 3D Observatory across the landing page and all application views, backed by live FastAPI endpoints.
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Install specialized UX, 3D, motion & taste skills, Observatory tokens, and ESLint
- [x] Plan 5.2: Implement initial 3D Federated Security Observatory on `phase-5-visual-redesign`
- [x] Plan 5.3: Multi-viewport QA & GitHub push on `phase-5-visual-redesign`
- [x] Plan 5.4: Figma-first Design System & Warm Ivory exploration (`836065f` preserved on `phase-5-reimagination`)
- [x] Plan 5.5: Concept C Editorial Cybersecurity (`#F6F3EC`, `#6B1D2F`, `#1C1C1E`, `#D96B38`; `Syne`, `Instrument Serif`, `DM Sans`, `Space Mono`) × Concept B Architectural Astrolabe 3D Observatory verified (`lint`, `tsc`, `build`, `pytest 32 passed`) & pushed on `phase-5-editorial-astrolabe`

---

### Phase 6: Security Hardening & Defense-in-Depth
**Status:** ✅ Complete (`phase-6-security-hardening`)
**Objective:** Conduct OWASP Top 10 / API Top 10 security audit and implement prevention, detection, response, recovery, dependency patching, and automated security tests across CyberShield FL.
**Depends on:** Phase 5

**Plans:**
- [x] Plan 6.1: Vulnerability audit, threat model, prevention/detection/recovery controls (`config.py`, `security.py`, `security_audit.py`, `middleware.py`, `inference.py`, `mlp.py`, `backup_restore.py`, `vercel.json`), frontend `npm audit` fix (0 vulns), `39/39` pytest pass, & GitHub push on `phase-6-security-hardening`

---

### Phase 7: Multi-Environment Concept C + B Frontend Redesign & Visual QA
**Status:** ✅ Complete (`phase-7-dramatic-redesign`)
**Objective:** Reimagine the entire frontend across four alternating architectural environments (Cosmic Obsidian `100vh` 3D Astrolabe hero, Deep Burgundy Manifesto, Bright Editorial Off-White benchmarks, Technical Graphite telemetry workbench) with global `Syne` / `Instrument Serif` / `DM Sans` / `Space Mono` typography, interactive client/phase/round controls, and full Chromium WebGL visual QA across desktop, tablet, mobile, and reduced-motion viewports.
**Depends on:** Phase 6

**Plans:**
- [x] Plan 7.1: Full multi-environment visual design system (`tailwind.config.js`, `ObservatoryUI.tsx`, `ObservatoryShell.tsx`), 4-gimbal WebGL Astrolabe (`ObservatoryCanvas3D.tsx`, `ObservatoryFallback2D.tsx`), asymmetric `100vh` landing & all 6 app routes, `DESIGN_SPECIFICATION_EDITORIAL_ASTROLABE.md`, headless Playwright visual QA (15 screenshots, 0 console/page/HTTP errors), and GitHub synchronization on `phase-7-dramatic-redesign`

---

### Phase 7B: Landing Page Abstract Kinetic Sculpture & Interaction Refinement
**Status:** ✅ Complete (`phase-7-landing-interaction-refinement`)
**Objective:** Replace the landing hero's project-topology diagram with an abstract, sculptural liquid-chrome and translucent optical burgundy-glass kinetic installation (`LandingSculpture3D.tsx`, `LandingSculptureFallback2D.tsx`) with procedural HDRI reflections (`Environment` + `Lightformer`), damped pointer parallax, scroll transformation, kinetic tempo controls, and spring micro-interactions (`layoutId` nav & segmented pills) while strictly preserving the palette, fonts, other routes, and 2D/3D observatory visualizations.
**Depends on:** Phase 7

**Plans:**
- [x] Plan 7.2: Abstract sculptural landing 3D centerpiece, abstract 2D responsive fallback, tactile Framer Motion pill/hover micro-interactions, full Chromium WebGL QA, and GitHub synchronization on `phase-7-landing-interaction-refinement`

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 0 | ✅ | 1/1 | 2026-12-03 |
| 1 | ✅ | 3/3 | 2026-12-03 |
| 2 | ✅ | 1/1 | 2026-12-03 |
| 3 | ✅ | 1/1 | 2026-12-03 |
| 4 | ✅ | 1/1 | 2026-12-03 |
| 5 | ✅ | 5/5 | 2026-12-18 |
| 6 | ✅ | 1/1 | 2026-12-18 |
| 7 | ✅ | 2/2 | 2026-12-22 |
