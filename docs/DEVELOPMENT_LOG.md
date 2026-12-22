# CyberShield FL – Development Log

## Project Information
- **Project Name**: CyberShield FL
- **Project Title**: Privacy-Preserving Collaborative Intrusion Detection Using Federated Learning
- **Institution**: College Project-Based Learning (PBL)
- **Phase**: Phase 0 – Project Initialization & Environment Setup
- **Status**: Completed

---

## Log Entries

### [2026-11-21] – Phase 0: Initialization, Hardware Audit, and Baseline Architecture

#### 1. Hardware & Operating Environment Assessment
- **Host Platform**: Windows 11 Home Single Language (Build 26300, 64-bit AMD64).
- **Compute Architecture**: Intel Core i7 (12 logical processors), Samsung Galaxy Book 4.
- **Physical Memory**: 15.69 GB Total RAM (~6.3 GB Available).
- **Storage Profile**:
  - D:\ Workspace Drive: 151.47 GB Available.
  - C:\ System Drive: 157.95 GB Available.
- **Hardware Acceleration**: Intel(R) Iris(R) Xe Graphics (Integrated GPU). No discrete NVIDIA CUDA GPU is present.
- **Execution Target**: Standard PyTorch CPU multi-threaded execution. For tabular network intrusion detection using Multi-Layer Perceptrons (MLP), CPU execution on 12 Intel cores is optimal, rapid, and eliminates CUDA library bloat.
- **Runtime Environment**:
  - Host Python detected: Python 3.12.10 (Microsoft Store package).
  - Isolated Virtual Environment created: `d:\Cybershield FL PBL\.venv` using Python 3.12.
  - Git verified: `git version 2.55.0.windows.5`.
  - Node.js & npm: Not installed on host. Deferred to future frontend phases.

#### 2. Directory Structure Scaffolding
- Built scalable directory layout separating:
  - `backend/`: FastAPI application, schemas, models, API routes, and tests.
  - `frontend/`: React + Vite + Tailwind CSS dashboard placeholder.
  - `ml/`: Data (`raw`, `processed`, `splits`), models (`architectures`, `checkpoints`), preprocessing, training, evaluation, experiments.
  - `federated/`: Flower client, server, and FedAvg strategy implementations.
  - `database/`: PostgreSQL migration scripts and schemas.
  - `docs/`: System architecture, dataset documentation, and development log.
  - `scripts/`: Diagnostic and verification utilities.
- Added strict `.gitignore` preventing commits of raw/processed datasets (`*.csv`, `*.pcap`), model checkpoints (`*.pt`, `*.pth`), virtual environments (`.venv/`), and secrets (`.env`).
- Added `.env.example` defining non-hardcoded environment configuration.

#### 3. Dataset Acquisition Blueprint (Edge-IIoTset)
- Documented official IEEE DataPort repository (ID: 8939) and official author Kaggle mirror (Prof. Mohamed Amine Ferrag).
- Selected the curated machine learning file: `DNN-EdgeIIoT-dataset.csv` (~2.21 million rows, 63 columns).
- Identified ground-truth target columns:
  - Binary target: `Attack_label` (`0` = Normal, `1` = Attack).
  - Multi-class target: `Attack_type` (15 classes: 1 normal + 14 attacks across DoS/DDoS, Information Gathering, MITM, Injection, Malware).
- **Critical Data Leakage Analysis**: Identified testbed-specific columns that cause synthetic memorization rather than generalized behavioral intrusion detection:
  - `frame.time` (temporal overfitting)
  - `ip.src_host`, `ip.dst_host` (attacker/victim VM IP memorization)
  - `tcp.srcport`, `tcp.dstport` (ephemeral port noise and testbed service bias)
  - Documented strict policy to drop these features during transformation.

#### 4. Baseline Machine Learning Architecture
- Created `ml/models/architectures/mlp.py`:
  - `MLPClassifier`: Configurable input dimension, hidden layers `[128, 64, 32]`, Dropout ($p=0.2$), Batch Normalization, and configurable activation functions (`relu`, `leaky_relu`, `gelu`).
  - Output layer outputs raw logits for numerically stable `BCEWithLogitsLoss`.
  - Methods: `forward()`, `predict_proba()`, `predict()`, `save_checkpoint()`, `load_checkpoint()`.
- Created `ml/training/trainer.py`: Centralized baseline trainer with validation tracking and early stopping.
- Created `ml/evaluation/metrics.py`: Computes Accuracy, Precision, Recall, F1-Score, ROC-AUC, and Confusion Matrix.
- Created `ml/experiments/baseline_config.yaml`: Central hyperparameter and experiment configuration.

#### 5. Scripts & Automation
- Created `scripts/verify_environment.py`: Inspects OS, RAM, disk, PyTorch, and installed dependencies.
- Created `scripts/inspect_dataset.py`: Non-destructive dataset inspector reporting dimensions, nulls, duplicates, label balance, and automated data leakage flagging.

---

## Current Status & Next Implementation Steps

### [2026-11-23] – Phase 0B: Environment and Dependency Audit
- Conducted exhaustive hardware and environment inspection:
  - System: Windows 11 (10.0.26300), AMD64, 12-core Intel Core i7, 15.69 GB RAM.
  - Python: 3.12.10 at `.venv\Scripts\python.exe`.
  - PyTorch: `2.15.0+cpu` verified with tensor ops, MLP forward/backward pass.
  - Flower: `1.44.0` verified; FedAvg and NumPyClient APIs inspected and documented.
  - Identified Windows Application Control (WDAC) block affecting compiled SQLAlchemy Cython binary (`_util_cy.pyd`) for backend.
- Verified test suite: 3/3 tests passed in `ml/experiments/test_mlp.py`.
- Generated `docs/ENVIRONMENT_AUDIT.md` and `ml/experiments/environment_audit.json`.

---

### [2026-11-23] – Phase 0C: Federated Learning Experiment Design
- Established technical specifications for 5-client collaborative intrusion detection network.
- Defined Organization profiles:
  - Client 1 (Smart Manufacturing - Modbus/SCADA)
  - Client 2 (Healthcare IoT - MQTT/HTTP)
  - Client 3 (Smart Home Hub - HTTP/DNS/UDP)
  - Client 4 (Enterprise Cloud - HTTP/HTTPS/TCP)
  - Client 5 (Academic Research - Mixed traffic)
- Formulated FedAvg aggregation workflow with sample-count weighted averaging.
- Designed IID (stratified random) and Non-IID (Dirichlet label distribution with $\alpha \in \{0.1, 0.3, 0.5, 1.0\}$, class-skewed, and binary-skewed) experiments.
- Defined evaluation metrics prioritizing Recall, F1-Score, and False Negative Rate for security.
- Documented privacy limitations (gradient inversion, poisoning) and future mitigations (DP-FedAvg, SecAgg, FedProx).
- Created `docs/FL_EXPERIMENT_DESIGN.md` and `federated/config/experiment_config.yaml`.

---

### [2026-11-29] – Phase 1A: Dataset Verification & Full-Scale Inspection on Actual Live Data

#### 1. Dataset Verification & File Discovery
- Verified presence of dataset at: `ml/data/raw/DNN-EdgeIIoT-dataset.csv`.
- Confirmed file size: **1.13 GB** (`1,217,413,981 bytes`).
- Verified encoding (UTF-8) and delimiter (standard comma).
- Line count confirmed: **2,219,202 lines** (header + exactly **2,219,201 data rows**).

#### 2. Full-Scale Chunked Streaming Analysis
- Enhanced `ml/preprocessing/feature_analysis.py` to stream the dataset in chunks of 250,000 rows to maintain low memory footprint (< 500 MB peak RAM) on the 16 GB laptop.
- Computed **100% full-dataset exact statistics** across all 2,219,201 rows:
  - Total records: 2,219,201 rows, 63 columns (61 features + 2 target columns).
  - Primary Binary Target (`Attack_label`):
    - `0` (Normal): 1,615,643 (72.80%)
    - `1` (Attack): 603,558 (27.20%)
    - Imbalance ratio: 2.68 : 1
  - Threat Categories (`Attack_type`): Exactly 15 classes:
    - Normal (1,615,643), DDoS_UDP (121,568), DDoS_ICMP (116,436), SQL_injection (51,203), Password (50,153), Vulnerability_scanner (50,110), DDoS_TCP (50,062), DDoS_HTTP (49,911), Uploading (37,634), Backdoor (24,862), Port_Scanning (22,564), XSS (15,915), Ransomware (10,925), MITM (1,214), Fingerprinting (1,001).
  - Missing values (`NaN`): 0 missing cells across all 63 columns (non-applicable protocol fields encoded as 0.0 or '0').
  - Infinite values: 0 infinite values across all columns.
  - Exact full-row duplicates: 815 records (0.04%).
  - Duplicates excluding `frame.time`: 187,345 records (8.44%), revealing significant temporal packet duplication.
  - Zero-variance constant features: Exactly 4 columns (`icmp.unused`, `http.tls_port`, `dns.qry.type`, `mqtt.msg_decoded_as`).
  - Feature taxonomy: 42 purely numerical features, 19 categorical/string-containing features.
  - Exact running numerical statistics: count, min, max, mean, std calculated on 100% full dataset.
- Computed **representative sampled statistics** on a 100,000-row sample:
  - Quartiles (Q25, Median, Q75) for all numerical features.
  - Top 5 frequent values and unique counts for categorical features.
  - Collinearity screening (|r| > 0.95) and correlation with binary target.
- Discovered critical data extraction artifacts:
  - Hostname leakage in `tcp.srcport` (`DESKTOP-UHF0SF2`, `DESKTOP-UHF0SF2.local`).
  - Column misalignment in DNS features (`dns.qry.name.len` contains domain strings, `dns.qry.qu` contains string lengths).

#### 3. Deliverables Completed
- `ml/preprocessing/feature_analysis.py` (enhanced, memory-safe, reproducible).
- `ml/experiments/dataset_inspection_report.json` (fully populated from live calculations, valid JSON).
- `ml/experiments/dataset_inspection_report.md` (comprehensive 13-section Markdown report).
- `docs/DATASET_DOCUMENTATION.md` (updated with verified empirical findings).
- `ml/experiments/test_mlp.py` (verified: 3/3 tests PASS).

### [2026-12-01] – Phase 1B: Leakage-Aware Data Preprocessing & Split Generation

#### 1. Preprocessing Pipeline Engineering & Feature Audit
- Built `ml/preprocessing/preprocessor.py` (`CyberShieldPreprocessor` with `.transform()` inference API) supporting chunked streaming over 100% of the 2,219,201-row Edge-IIoTset CSV.
- Applied empirically documented feature exclusion (24 excluded, 37 retained):
  - **4 Constant Columns Excluded**: `icmp.unused`, `http.tls_port`, `dns.qry.type`, `mqtt.msg_decoded_as`.
  - **6 Temporal & Identity Leakage Columns Excluded**: `frame.time`, `ip.src_host`, `ip.dst_host`, `arp.src.proto_ipv4`, `arp.dst.proto_ipv4`, `http.request.full_uri` (explicitly embeds `http://192.168.0.128/DVWA/...`).
  - **3 Individually Investigated Suspicious Columns Excluded**:
    - `tcp.srcport`: Contains hostnames (`DESKTOP-UHF0SF2`, `_googlecast._tcp.local`, 367 rows) + transient ephemeral ports.
    - `tcp.dstport`: Severe testbed collection bias (Port `1883`: 666,128 benign vs 2 attack; Port `80`: 0 benign vs 169,702 attack), not identity leakage.
    - `tcp.payload`: High-cardinality unstructured hex + raw sensor ASCII (`Temperature_and_Humidity23.63`).
  - **6 Corrupted / Quasi-Constant DNS Columns Excluded**: `dns.qry.name`, `dns.qry.name.len`, `dns.qry.qu`, `dns.retransmission`, `dns.retransmit_request`, `dns.retransmit_request_in` (not shifted or reinterpreted).
  - **5 Unstructured Text/Hex Payloads Excluded**: `http.file_data`, `http.request.uri.query`, `http.referer`, `tcp.options`, `mqtt.msg`.
  - **37 Features Retained**: 32 numerical, 5 categorical (`http.request.method`, `http.request.version`, `mqtt.conack.flags`, `mqtt.protoname`, `mqtt.topic`).

#### 2. Format-Leakage Remediation, Duplicate Audit & Group-Aware Splitting
- Discovered and fixed `'0'` (benign) vs `'0.0'` (malicious) CSV serialization artifact in MQTT categorical columns by normalizing `'0'`, `'0.0'`, blanks, and `'nan'` to `'None'`.
- Verified deterministic Blake2b duplicate statistics across all 2,219,201 rows:
  - Exact full-row duplicates (63 cols): `815`.
  - Timestamp-independent duplicates (60 non-time raw cols): `187,372` across `2,031,829` unique groups (`0` conflicting labels).
  - Retained-37-feature duplicates (after `'0'`/`'0.0'` normalization): `334,942` (`15.09%`) across `1,884,259` unique groups, with **`18,951` conflicting groups** (`73,375` rows: `42,728` benign, `30,647` malicious) representing genuine behavioral ambiguity when IPs/ports/payloads are removed.
- Implemented 3-stratum group-aware stratified splitting (`pure_benign`, `pure_attack`, `mixed_conflict`) plus final `float32`-vector cross-split reconciliation (`0` overlapping transformed vectors across `train`, `val`, and `test`, resolving the `13` train–val, `12` train–test, and `7` val–test quantization/OHE collisions atomically into `train` while preserving train-only fitting):
  - **Train**: 1,548,357 records (69.77%) | Benign: 1,127,486 (72.82%), Malicious: 420,871 (27.18%).
  - **Val**: 330,613 records (14.90%) | Benign: 241,142 (72.94%), Malicious: 89,471 (27.06%).
  - **Test**: 340,231 records (15.33%) | Benign: 247,015 (72.60%), Malicious: 93,216 (27.40%).

#### 3. Transformation & PyTorch Tensor Generation
- Fitted `StandardScaler` (32 numerical, `n_samples_seen_ = 1548250`) and `OneHotEncoder` (5 categorical across 100% of initial training rows, `min_frequency=10`, `handle_unknown="infrequent_if_exist"` -> 16 one-hot columns) strictly on training data.
- Saved clean `float32` PyTorch tensors (`input_dim = 48`):
  - `ml/data/processed/train.pt`: `X` (1548357, 48), `y` (1548357, 1).
  - `ml/data/processed/val.pt`: `X` (330613, 48), `y` (330613, 1).
  - `ml/data/processed/test.pt`: `X` (340231, 48), `y` (340231, 1).
- Saved fitted `scaler.joblib`, `encoder.joblib`, `preprocessor.joblib`, and `feature_names.json` in `ml/preprocessing/artifacts/`.
- Verified 0 NaNs, 0 Infs, valid labels $\in \{0.0, 1.0\}$, and exact `0` cross-split `float32` overlap.

#### 4. Testing & Verification Suite
- Added strict zero-overlap regression assertion in `ml/experiments/test_preprocessing.py`.
- Executed full Phase 1B pytest suite: **12 passed in 45.05s** (3 MLP tests + 9 preprocessing tests).

---

### [2026-12-02] – Phase 1C: Federated Five-Client Data Partitioning (IID & Non-IID)

#### 1. Step 0 Preflight & Partitioner Engineering
- Implemented `ml/preprocessing/partitioner.py` (`FederatedPartitioner`) executing automated Step 0 preflight verification over `processed_metadata.json`, `feature_names.json`, `train.pt`, `val.pt`, and `test.pt` (`48` features, `0` cross-split `float32` overlap, SHA-256 baseline check).
- Strictly isolated `val.pt` and `test.pt` from client allocation and verified SHA-256 digests remain unchanged post-execution.

#### 2. IID & Non-IID Partition Results (`train.pt` = 1,548,357 records)
- **IID Experiment (`ml/data/splits/iid/`, seed=42)**:
  - Stratified equal-sized partitioning across all 15 `Attack_type` classes: `309,670` to `309,672` samples per client (`20.00%` each), preserving `72.82%` Benign / `27.18%` Malicious and all `15/15` attack categories across `client_1` through `client_5`.
- **Non-IID Experiment (`ml/data/splits/non_iid/`, Dirichlet α=0.5, seed=42)**:
  - Dirichlet class allocation over `Attack_type` metadata (satisfied per-client minimum binary viability thresholds in 2 sampling attempts; rare categories such as `MITM=364` and `Fingerprinting=702` allocated via deterministic floor + largest-remainder rounding):
    - `client_1`: `824,662` (`89.02%` Benign / `10.98%` Malicious)
    - `client_2`: `136,072` (`53.94%` Benign / `46.06%` Malicious)
    - `client_3`: `112,138` (`22.79%` Benign / `77.21%` Malicious)
    - `client_4`: `148,330` (`37.83%` Benign / `62.17%` Malicious)
    - `client_5`: `327,155` (`72.84%` Benign / `27.16%` Malicious)

#### 3. Verification & Reporting Deliverables
- Generated `ml/data/splits/iid/partition_metadata.json`, `ml/data/splits/non_iid/partition_metadata.json`, `ml/experiments/partition_report.json`, and `ml/experiments/partition_report.md`.
- Implemented `ml/experiments/test_partitioning.py` verifying file existence, processed split SHA-256 immutability, exact multiset record conservation (`1,548,357` samples, `0` lost, `0` duplicated), `0` val/test vector leakage, and seed reproducibility.

---

### [2026-12-03] – Phase 2: Centralized Baseline MLP Training & Test Evaluation

#### 1. Model & Training Pipeline Upgrades
- Updated `ml/experiments/baseline_config.yaml` (`48 -> 256 -> 128 -> 64 -> 1`, `dropout_rate=0.2`, `BatchNorm1d`, `ReLU`, `Adam lr=0.001`, `batch_size=2048`, `epochs=30`, `patience=5`, `seed=42`).
- Upgraded `ml/evaluation/metrics.py` with exact `pr_auc` (Average Precision) support alongside `accuracy`, `precision`, `recall`, `f1_score`, `roc_auc`, and confusion matrix counts.
- Fixed `(N, 1)` target tensor alignment in `ml/training/trainer.py`, added finite-loss assertions, full epoch validation metric history, and configurable `baseline_best.pt` checkpoint saving.
- Created `ml/training/train_baseline.py` (with `FastTensorBatchLoader` vectorized mini-batch slicing and Step 0 preflight checks) and `ml/evaluation/evaluate_baseline.py` for single-pass isolated evaluation on `test.pt`.

#### 2. Centralized Baseline Training Results
- **Architecture**: `MLPClassifier` (`48 -> 256 -> 128 -> 64 -> 1`), **54,657 trainable parameters**.
- **Class Weighting**: `pos_weight = 1,127,486 / 420,871 = 2.678935` computed strictly from `train.pt`.
- **Training Summary**: Completed `12` epochs (`763.52s` total CPU runtime); early stopping triggered at Epoch `12`. Best checkpoint selected at **Epoch `7`** (`val_loss = 0.391168`, `val_acc = 0.9207`, `val_f1 = 0.8306`, `val_roc_auc = 0.9372`, `val_pr_auc = 0.9007`) and saved to `ml/models/checkpoints/baseline_best.pt`.

#### 3. Isolated Central Test Set Evaluation (`test.pt` = 340,231 samples, threshold = 0.5)
- **Test Loss**: `0.647464`
- **Accuracy**: `0.9052`
- **Malicious Precision**: `0.9066` | **Malicious Recall**: `0.7290` | **Malicious F1**: `0.8082`
- **ROC-AUC**: `0.9312` | **PR-AUC**: `0.8844`
- **Confusion Matrix**: `TN = 240,017`, `FP = 6,998`, `FN = 25,257`, `TP = 67,959`.

---

### [2026-12-03] – Phase 3: Federated Learning with Flower (`1.44.0`) and Sample-Count-Weighted FedAvg

#### 1. Flower Environment & BatchNorm Strategy
- Verified installed Flower (`flwr==1.44.0`). Because `ray` is not installed on the Windows host, implemented Flower execution cleanly using `flwr.server.Server`, `flwr.server.SimpleClientManager`, `flwr.server.strategy.FedAvg` (`CyberShieldFedAvg`), `flwr.client.NumPyClient` (`CyberShieldFlowerClient`), and `InProcessClientProxy(ClientProxy)`.
- Created `federated/config/federated_config.yaml`, `federated/clients/pytorch_client.py`, `federated/strategies/fedavg_strategy.py`, `federated/server/federated_server.py`, `ml/training/federated_trainer.py`, and `ml/evaluation/evaluate_federated.py`.
- **BatchNorm Aggregation Policy**: Serialized all `20` floating-point `state_dict` tensors (`weight`, `bias`, `running_mean`, `running_var`) as `float32` NDArrays for sample-count-weighted FedAvg (`inplace=False` using `float64` accumulation before casting to `float32`), while excluding the `3` integer `num_batches_tracked` (`int64`) buffers so integer batch counters are never truncated or corrupted during averaging.
- **Weighting**: Verified Flower's `FedAvg.aggregate_fit` weights client updates strictly by actual `num_examples` (`n_k / 1,548,357`).

#### 2. Independent Five-Client Experiments (`seed = 42`, `lr = 0.001`, `batch_size = 2048`, `local_epochs = 1`)
- Both IID and Non-IID started from identical initial weights (`Round 0 val_loss = 1.016151`).
- **Experiment A — IID (`ml/experiments/federated/iid/`)**:
  - Completed `10 / 10` rounds (`538.95s`); best global checkpoint at **Round `10`** (`val_loss = 0.399411`, `val_acc = 0.8938`, `val_f1 = 0.7939`, `val_roc_auc = 0.9353`, `val_pr_auc = 0.8950`).
  - Central Test (`test.pt`): `Acc = 0.8787`, `Mal Prec = 0.7867`, `Mal Rec = 0.7646`, `Mal F1 = 0.7755`, `ROC-AUC = 0.9297`, `PR-AUC = 0.8811`, `Test Loss = 0.5734` (`TN=227,690`, `FP=19,325`, `FN=21,946`, `TP=71,270`).
- **Experiment B — Non-IID (`ml/experiments/federated/non_iid/`, `Dirichlet α = 0.5`)**:
  - Completed `9 / 10` rounds (`574.50s`; early stopping triggered at Round `9` with `patience = 4`); best global checkpoint at **Round `5`** (`val_loss = 0.410031`, `val_acc = 0.9162`, `val_f1 = 0.8186`, `val_roc_auc = 0.9347`, `val_pr_auc = 0.8960`).
  - Central Test (`test.pt`): `Acc = 0.9009`, `Mal Prec = 0.9077`, `Mal Rec = 0.7105`, `Mal F1 = 0.7971`, `ROC-AUC = 0.9296`, `PR-AUC = 0.8831`, `Test Loss = 0.5052` (`TN=240,284`, `FP=6,731`, `FN=26,990`, `TP=66,226`).

#### 3. Comparison Reports & Privacy Limitations
- Generated `ml/experiments/federated_comparison_report.md` and `ml/experiments/federated_comparison_report.json` comparing Centralized Baseline vs. IID FedAvg vs. Non-IID FedAvg without modifying Phase 2 baseline outputs.
- Explicitly documented Phase 3 privacy/security boundaries: raw records stay local, but parameter updates transmitted to the server are unencrypted/unmasked (Differential Privacy, Secure Aggregation, and Byzantine-robust aggregation are deferred).

---

### [2026-12-03] – Phase 4: FastAPI Backend & PostgreSQL / Alembic Integration

#### 1. Environment & Dependency Audit
- Verified `fastapi==0.138.2`, `uvicorn==0.49.0`, `pydantic==2.14.4`, `sqlalchemy==2.1.9`, `alembic==1.20.1`, `httpx==0.28.1`, `torch==2.15.0+cpu`.
- Installed only the missing backend dependencies (`pydantic-settings==2.16.3`, `psycopg[binary]==3.3.9`) and updated `backend/requirements.txt` and `.env.example` (placeholder credentials only).
- Confirmed PostgreSQL server is not yet installed/running on the development host (`127.0.0.1:5432` unreachable). Configured PostgreSQL (`postgresql+psycopg://...`) as the production dialect in `backend/app/core/config.py` and `alembic.ini`, while using an isolated temporary SQLite database for automated testing.

#### 2. Database Schema, Migrations & Idempotent Importer
- Implemented SQLAlchemy 2.x ORM models (`backend/app/models/experiment.py`): `experiments`, `round_metrics`, `client_metrics`, `model_registry` with cascade relationships, unique constraints, and indexes. Raw traffic/feature vectors/labels are never stored in the database.
- Configured Alembic (`alembic.ini`, `database/migrations/env.py`, `database/migrations/versions/20261203_0001_initial_schema.py`) and CLI bootstrapper (`database/scripts/init_db.py`).
- Implemented idempotent importer (`backend/app/services/importer.py`) importing Phase 2 & Phase 3 summaries (`3` experiments, `33` round/epoch records, `95` client-round records, `5` registered model checkpoints) without modifying source JSON/PT artifacts.

#### 3. FastAPI Application, Inference Service & Documentation
- Built modular FastAPI app (`backend/app/main.py`) with CORS, structured logging, centralized exception handlers, Swagger UI (`/docs`), and routers:
  - `/api/health`, `/api/health/database`
  - `/api/experiments`, `/api/experiments/compare`, `/api/experiments/{id}`, `/api/experiments/{id}/rounds`, `/api/experiments/{id}/rounds/{round_number}`, `/api/experiments/{id}/clients`
  - `/api/models`, `/api/models/{model_id}` (omits internal server checkpoint paths)
  - `/api/predict` (validates 48 finite preprocessed features, loads trained PyTorch checkpoint via `InferenceService`, returns `malicious_probability`, `predicted_class`, and `classification_label`)
- Created `docs/DATABASE_AND_API_GUIDE.md` documenting schema, API contract, PostgreSQL setup, migrations, and untested PostgreSQL-specific runtime items.

---

## Current Status & Next Implementation Steps

### Implemented:
- [x] Phase 0: Environment Audit, Project Scaffolding & ML Baseline Architecture.
- [x] Phase 0B: Environment and Dependency Audit Report.
- [x] Phase 0C: Federated Learning Experiment Design & Specification.
- [x] Phase 1A: Dataset Verification, Full-Scale Inspection & Analysis on Actual Live Data.
- [x] Phase 1B: Leakage-Aware Data Preprocessing & Zero-Overlap `float32` Tensor Generation.
- [x] Phase 1C: Federated Five-Client IID & Non-IID (`α = 0.5`) Data Partitioning.
- [x] Phase 2: Centralized Baseline MLP Training & Isolated Test Evaluation.
- [x] Phase 3: Federated Learning with Flower (`1.44.0`) & Sample-Count-Weighted FedAvg (IID & Non-IID).
- [x] Phase 4: FastAPI Backend, SQLAlchemy/Alembic Schema, Idempotent Importer & `/api/predict` Inference API.
- [x] Phase 5: React + Vite + Tailwind CSS Frontend Dashboard, GSD Integration & GitHub Synchronization.

### Phase 5 Notes (Swiss Frontend Dashboard, Skill Installation, CORS & Vercel Compatibility):
- Installed `Ilm-Alan/frontend-design` (`MIT License`, `SKILL.md`) into `.agents/skills/frontend-design/` and `.gsd/skills/frontend-design/` (verified files locally without running external installers).
- Configured **Swiss** design system (`#F7F7F8` canvas, `#FFFFFF` panels, `#171717` primary ink, `#737373` secondary text, `#E5E5E5` 1px hairline borders, `#FF4F00` accent, Helvetica Neue sans, tabular numerals) with a **Federated Contribution Timeline** component backed strictly by `round_metrics` & `clients` endpoints.
- Implemented all 6 pages (`/` Overview, `/experiments` Comparison, `/experiments/:id` Details with Round 0 vs training rounds separation, `/clients` Client Analysis + timeline, `/models` Model Registry without exposing checkpoint paths, and `/predict` structured 48-field float32 inference form).
- Added `"http://127.0.0.1:5173"` to default `CORS_ORIGINS` (`backend/app/core/config.py`, `.env.example`) and added CORS preflight unit test in `backend/tests/test_api_and_db.py`.
- Added ESLint (`eslint.config.js`), `frontend/vercel.json` (SPA fallback rewrite), and `docs/FRONTEND_DEPLOYMENT_GUIDE.md`; verified Vercel authentication (`hari051006-6673`) without creating any Vercel project or initiating any deployment.

### Phase 5B Notes (Federated Security Observatory 3D Visual Redesign on `phase-5-visual-redesign`):
- Inspected and installed verified MIT-licensed design & 3D skills under `.agents/skills/`: `ui-ux-pro-max`, `design-taste-frontend`, `rcs-frontend`, and 10 relevant `threejs-*` skills (`threejs-r3f`, `threejs-animation`, `threejs-materials`, `threejs-lighting`, `threejs-shaders`, `threejs-performance`, `threejs-accessibility`, `threejs-testing`, `threejs-interaction`, `threejs-scene`), preserving existing `frontend-design` untouched. Recorded that `https://github.com/rejourneyco/yafa-ui-dashboard` returned HTTP 404 (unavailable).
- Established **CyberShield FL — The Federated Security Observatory** visual system (`#05080F` void obsidian, `#0D1526` graphite panels, `#22D3EE` electric cyan, `#10B981` benign, `#F43F5E` malicious, `#F59E0B` warning) with locally bundled `@fontsource` typography (`Space Grotesk`, `Manrope`, `IBM Plex Mono`) and Lucide React icons (zero emojis).
- Built lazy-loaded `ObservatoryCanvas3D` (`@react-three/fiber` v8, `@react-three/drei` v9, `three` 0.170.0) depicting five sample-scaled client pillars orbiting a central FedAvg coordinator with GLSL radar shader, instanced 40-packet update streams, demand-mode pause when offscreen, accessible HTML parity controls, WebGL/mobile/reduced-motion 2D SVG fallback (`ObservatoryFallback2D`), and interactive round/phase transitions.
- Redesigned all 6 routes with progressive-disclosure threat analysis groups, responsive mobile quick nav bar, honest single-host simulation + standard FedAvg privacy boundary notes, and zero changes to backend ML logic or API contracts.

### Phase 5C Notes (Figma-First Editorial & 3D Platform Reimagination on `phase-5-reimagination`):
- Executed a complete **Figma-first** design exploration in Figma (`https://www.figma.com/design/C2v3Xa1Olbh2en6anSv7ni`) across 3 structured pages (`01 · Brand Exploration & Design System`, `02 · 3D Landing & Overview`, `03 · App Screens & Responsive`) with Primitives/Semantic/Scale variable collections, Syne/DM Sans/IBM Plex Mono typography styles, reusable Auto Layout component sets (`Button`, `StatusBadge`, `MetricCard`, `TopNavBar`), and responsive Desktop (`1440px`), Tablet (`768px`), and Mobile (`390px`) screen frames inspected via `get_screenshot`.
- Replaced dark obsidian/cyan styling with a **Warm Architectural Daylight** design system (`#F4F1E9` Warm Ivory canvas, `#E8E4DA` Soft Stone surface, `#FAF8F3` Paper cards, `#202522` Charcoal primary ink, `#70766F` Graphite secondary ink, `#D7D3C9` 1px borders, `#C5ED70` Electric Lime CTA accent, `#294B3A` Forest Green secure anchor, `#E98262` Persimmon alert/skew accent, `#B8ACD8` Muted Lavender federated token) and locally bundled `@fontsource/syne`, `@fontsource/dm-sans`, and `@fontsource/ibm-plex-mono`.
- Built bespoke Landing view (`/`) featuring asymmetric editorial typography, live FastAPI status telemetry, scroll-linked 3-chapter architecture narrative, and daylight sculptural `ObservatoryCanvas3D` (`ObservatoryFallback2D` for compact/reduced-motion/non-WebGL viewports), while preserving 100% of backend API contracts across `/overview`, `/experiments`, `/experiments/:id`, `/clients`, `/models`, and `/predict`.
- Verified `npm run lint`, `tsc --noEmit`, `vite build`, live FastAPI + Vite HTTP smoke tests, and `32/32` Python backend/ML `pytest` checks. (Chrome DevTools remote debugging was unavailable in this session; interactive browser screenshots await user Chrome session or user preview review at `http://localhost:5173`.) Held uncommitted on branch `phase-5-reimagination` pending user review and approval.

### Phase 5D Notes (Approved Hybrid Editorial × Architectural Astrolabe Redesign on `phase-5-editorial-astrolabe`):
- Safely committed prior uncommitted exploration checkpoint onto `phase-5-reimagination` (`836065f`) before branching `phase-5-editorial-astrolabe`.
- Checked Figma MCP status: hit Starter plan tool call quota limit (`tier: "starter"`); honestly recorded quota limitation and exported W3C-compatible variables artifact to `docs/design-tokens-editorial-astrolabe.json`.
- Implemented **Concept C — Bold Editorial Cybersecurity** (`#F6F3EC` Alabaster, `#EDE7DC` Parchment, `#FCFBF8` Paper, `#6B1D2F` Burgundy, `#1C1C1E` Charcoal, `#D96B38` Muted Orange, `#A68446` Aged Brass, `#2F5A46` Mineral Sage) and locally bundled `Syne`, `Instrument Serif` (400 & 400 italic), `DM Sans`, and `Space Mono`.
- Built **Concept B — Architectural Astrolabe** 3D coordinator in `ObservatoryCanvas3D.tsx` with 3 interlocking brass/charcoal/burgundy gimbal rings, sample-scaled azimuth client plinths, GLSL meridian horizon shader, instanced packet transmission across `local_training -> upload -> aggregation -> broadcast`, and matching 2D Astrolabe blueprint fallback (`ObservatoryFallback2D.tsx`).
- Verified cleanly: `eslint .`, `tsc --noEmit`, `vite build` (`3001 modules`, `10.09 kB` lazy `ObservatoryCanvas3D` chunk), `.\.venv\Scripts\python.exe -m pytest -v backend/tests/ ml/experiments/` (`32 passed`), and live HTTP checks against `127.0.0.1:8000` and `localhost:5173`. Automated Chrome DevTools screenshot capture remains unavailable while remote debugging (`DevToolsActivePort`) is disabled on the host.

### Phase 6 Notes (Security Hardening & Defense-in-Depth on `phase-6-security-hardening`):
- Completed OWASP Top 10 & API Security Top 10 audit across FastAPI, PostgreSQL/SQLAlchemy, PyTorch checkpoints, frontend dependencies, `.env.example`, and Git commit history (`docs/SECURITY_ARCHITECTURE.md`, `docs/INCIDENT_RESPONSE_AND_RECOVERY.md`).
- Resolved all critical/high/medium audit findings without breaking ML accuracy or Phase 4/5 API contracts:
  - Enforced `weights_only=True` in `MLPClassifier.load_checkpoint` and canonical `Path.is_relative_to()` checkpoint containment in `InferenceService.resolve_checkpoint_path`.
  - Upgraded `react-router-dom` in `frontend/`, eliminating all `npm audit` vulnerabilities (`found 0 vulnerabilities`).
  - Added `SecurityHeadersMiddleware`, restrictive non-credentialed CORS (`allow_credentials=False`), `RequestGuardMiddleware` (64 KB body limit `413`, sliding-window rate limit `429`, URL-decoded SSRF/traversal/SQLi/XSS probe blocker `400`), Pydantic reflected-input sanitization, and hardened `frontend/vercel.json` CSP/security headers.
  - Added constant-time HMAC RBAC (`reader < operator < admin`), SHA-256 live token revocation (`POST /api/security/revoke`), fail-closed production startup checks (`validate_production_readiness()`), secret-redacting JSON security audit logs & critical burst alerting (`/api/security/audit`, `/api/security/alerts`), PostgreSQL `sslmode` TLS support, and SHA-256 verified DB backup/restore tooling (`database/scripts/backup_restore.py`).
- Verified `39 passed` in `pytest -v backend/tests/ ml/experiments/` (`backend/tests/test_security.py` 7 tests + `test_api_and_db.py` 6 tests + ML 26 tests), `eslint .`, `tsc --noEmit`, `vite build`, and `npm audit` (0 vulns).

### Phase 7 Notes (Multi-Environment Concept C + B Frontend Redesign & Visual QA on `phase-7-dramatic-redesign`):
- Verified Figma MCP status: Starter plan quota remained exhausted (`You've reached the Figma MCP tool call limit on the Starter plan`); exported updated W3C tokens to `docs/design-tokens-editorial-astrolabe.json` and documented the full multi-environment system in `docs/DESIGN_SPECIFICATION_EDITORIAL_ASTROLABE.md`.
- Implemented alternating four-environment Concept C + B design system across the entire SPA:
  - **Cosmic Obsidian (`#0D0D11`):** `100vh` asymmetric 3D Astrolabe hero, masthead (`ObservatoryShell.tsx`), footer, and WebGL/2D interactive stages.
  - **Deep Burgundy (`#6B1D2F` / `#4B1120`):** Manifesto strip, Benchmark Leader cards, Confusion Matrix blocks, Best Checkpoints, and reactive Malicious verdict cards.
  - **Editorial Paper (`#F6F3EC` / `#FCFBF8`):** Research comparison matrix with `AnimatedCounter`s, Experiment Ledgers, Loss curves, Precision/Volume bar charts.
  - **Technical Graphite (`#17171D` / `#202028`):** Client skew monitors, `FederatedContributionTimeline`, 48-feature prediction workbench, Model Registry metadata drawer.
- Enforced global typography (`Syne`, `Instrument Serif` 400 & italic, `DM Sans`, `Space Mono`) bundled locally via `@fontsource`, removed flat Recharts bar sweep animations (`isAnimationActive={false}`), fixed light/dark chart tooltip contrast, added inline shield SVG favicon (`index.html`), added `preserveDrawingBuffer: true` and `WEBGL_lose_context` probe cleanup (`webgl.ts`), and placed `CORSMiddleware` outermost in `backend/app/main.py` so `429`/guard error responses retain strict CORS headers without weakening Phase 6 controls.
- Verified with headless Chromium WebGL (`playwright-core`, devDependency cleanly audited with `0` vulnerabilities): `15` screenshots inspected across `/` (hero + 3 scrolled bands), `/overview`, `/experiments`, `/experiments/3`, `/clients`, `/models`, `/predict`, tablet (`768×1024`), mobile (`390×844`), and `prefers-reduced-motion: reduce` (`0` console errors, `0` page errors, `0` HTTP errors, `11/11` zero-overflow checks, verified interactive `Non-IID` + `Weighted FedAvg` + `C3` switching and live `POST /api/predict` Malicious verdict `99.77%`), alongside `eslint .`, `tsc --noEmit`, `vite build`, and `39/39` Python `pytest` checks.

### Phase 7B Notes (Landing Page Abstract Kinetic Sculpture & Interaction Refinement on `phase-7-landing-interaction-refinement`):
- Strictly preserved the visual identity (`#0D0D11` Obsidian, `#6B1D2F` Deep Burgundy, `#F6F3EC` Warm Alabaster, `#17171D` Technical Graphite; `Syne`, `Instrument Serif`, `DM Sans`, `Space Mono`), interior page layouts, and existing 2D/3D federated project topology on `/overview` and `/clients`.
- Replaced the `/` hero topology diagram with a purely decorative, sculptural kinetic gallery piece (`frontend/src/components/three/LandingSculpture3D.tsx` & `LandingSculptureFallback2D.tsx`): offline procedural studio HDRI cube reflections (`Environment` + `Lightformer` panels), smoked-chrome trefoil (`TorusKnotGeometry`), clearcoat-iridescent optical burgundy spline (`CatmullRomCurve3` + `TubeGeometry`), mirror-silver breathing core, and satin silver/copper precision hairline orbits (`TorusGeometry`) with damped mouse parallax, scroll transformations, and `Harmonic` / `Poised` tempo controls.
- Added Framer Motion spring `layoutId` active indicators across `ObservatoryShell.tsx` primary navigation and `ClientsPage.tsx` regime switch plus staggered scroll-triggered counter cards and CTA/card micro-interactions on `LandingPage.tsx`.
- Verified cleanly across `eslint .`, `tsc --noEmit`, `vite build` (`10.40s`), `npm audit` (`0` vulnerabilities), `39/39` Python `pytest` checks, and headless Chromium WebGL QA (`0` console/page/HTTP errors, `11/11` zero-overflow checks, `poised -> harmonic` toggle, `reduced-motion` `0` canvas fallback).
