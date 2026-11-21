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

### Implemented in Phase 0:
- [x] Complete directory structure and `.gitignore` / `.env.example`.
- [x] Python 3.12 virtual environment (`.venv`).
- [x] Core dependencies defined in `requirements.txt`.
- [x] Dataset documentation and non-destructive inspector script.
- [x] PyTorch MLP architecture with configurable dimensions and checkpointing.
- [x] Centralized baseline trainer and evaluation metrics modules.
- [x] Comprehensive documentation suite.

### Out of Scope for Phase 0 (Planned for Subsequent Phases):
- **Phase 1: Dataset Acquisition & Preprocessing**: Download `DNN-EdgeIIoT-dataset.csv`, run inspection, clean invalid records, encode categorical features, scale numerical features, generate central test split and 5-client partitions (`client_1.pt` to `client_5.pt`).
- **Phase 2: Centralized Baseline Training**: Train centralized MLP on full training split to establish baseline performance metrics (F1, Accuracy, ROC-AUC).
- **Phase 3: Federated Learning Implementation**: Implement Flower `NumPyClient`, Flower ServerApp, and FedAvg strategy over 5 simulated clients.
- **Phase 4: Backend API Development**: FastAPI service exposing training telemetry, metrics, and model inference endpoints.
- **Phase 5: Frontend Dashboard**: React + Vite + Tailwind CSS interface for real-time round monitoring and confusion matrix visualization.
