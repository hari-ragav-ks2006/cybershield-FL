# CyberShield FL

> **Privacy-Preserving Collaborative Intrusion Detection Using Federated Learning**

[![Python 3.12](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![PyTorch](https://img.shields.io/badge/PyTorch-2.x-EE4C2C.svg)](https://pytorch.org/)
[![Flower FL](https://img.shields.io/badge/Flower-Federated%20Learning-gold.svg)](https://flower.ai/)
[![License](https://img.shields.io/badge/License-Apache%202.0-green.svg)](LICENSE)

---

## Run the dashboard

CyberShield FL compares a centralized intrusion detector with two FedAvg experiments across five simulated clients. Scroll through the shield on the landing page, then open the dashboard to inspect training rounds, compare clients and score a sample.

From the repository root, with Node.js and npm installed, run

```powershell
npm.cmd ci --prefix frontend
npm.cmd run dev --prefix frontend -- --host 127.0.0.1 --port 5173 --strictPort
```

Open the [dashboard](http://127.0.0.1:5173/overview). **Recorded results** uses a snapshot of the completed experiments. **Connected** reads the imported results through FastAPI. Neither mode starts a new training run.

### Connect PostgreSQL and run predictions

1. Set up the Python environment in section 5. Use a dedicated PostgreSQL database and a role that owns it. Follow the [database setup guide](docs/DATABASE_AND_API_GUIDE.md) to configure the local ignored `.env` file. Check the target before initializing it.
2. From the repository root in a second terminal, initialize the new database once and start the API. The importer reads the existing experiment summaries and registers checkpoint paths.

```powershell
.\.venv\Scripts\python.exe -m database.scripts.init_db --migrate
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

3. Check [database health](http://127.0.0.1:8000/api/health/database) and [model availability](http://127.0.0.1:8000/api/models). A fresh clone includes the architecture, training code and evaluation reports. The datasets, credentials, database and trained weights stay local. For inference, supply at least one trusted checkpoint matching its release fingerprint at the registered path.

| Run | Local checkpoint path |
| --- | --- |
| Centralized | `ml/models/checkpoints/baseline_best.pt` |
| Federated IID | `ml/experiments/federated/iid/global_best.pt` or `global_final.pt` in the same folder |
| Federated non-IID | `ml/experiments/federated/non_iid/global_best.pt` or `global_final.pt` in the same folder |

4. In [Predictions](http://127.0.0.1:5173/predict), select an available model, choose **Sample: Scaled HTTP GET** and click **Submit Prediction**. Custom inputs require 48 preprocessed numbers in [feature order](ml/preprocessing/artifacts/feature_names.json). The displayed probability and threshold determine the binary classification. Sample vectors are illustrative.

---

## Security and verification

The [Models page](http://127.0.0.1:5173/models) checks local checkpoint files against the [release fingerprints](backend/app/services/checkpoint_integrity.py). **Verify again** refreshes their status. Every prediction checks the file again, including cache hits. Missing, changed and unregistered checkpoints are blocked.

The fingerprints record the five local files used for this release. They establish a baseline for detecting changes. They cannot prove how those files were trained or protect a compromised application server. Keep the manifest under review separately from the weights. For a new training run, evaluate the new weights and independently verify their provenance before approving new fingerprints.

Run these checks from the repository root with the project dependencies installed. Browser checks use an installed Chrome browser.

```powershell
# Check tracked and staged filenames for common private artifacts
.\.venv\Scripts\python.exe -m scripts.check_release
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run test:preview
npm.cmd --prefix frontend audit

# Full local setup with the original dataset, processed files and checkpoints
.\.venv\Scripts\python.exe -m scripts.check_release --models
.\.venv\Scripts\python.exe -m pytest -q backend/tests ml/experiments
# Requires the local UI, API and PostgreSQL instance
npm.cmd --prefix frontend run test:live
```

The filename check complements manual review of the staged diff. It does not inspect file contents or Git history. The preview test expects an unconfigured API URL and checks that a hosted preview makes no API requests. The live test submits illustrative inputs to all five checkpoints.

### Hosting boundaries

- The local demo uses loopback addresses. Keep development mode local. For static hosting, build without `VITE_API_BASE_URL` to present recorded results on a non-local host.
- For public inference, use a trusted HTTPS gateway that authenticates users and enforces access by role. Keep service keys on the server. A static website cannot keep an API key secret.
- Use separate credentials for database setup and runtime. Give the runtime role read access only to the required experiment and model tables. Set exact HTTPS origins and configure certificate verification for a hosted database.
- Review the [security controls and remaining limitations](docs/SECURITY_ARCHITECTURE.md) before any public service launch.

## 1. Project Overview & Problem Statement

Modern enterprise networks, Industrial Internet of Things (IIoT), and cyber-physical systems are continuously targeted by sophisticated, distributed attacks (e.g., Distributed Denial-of-Service, SQL injection, MITM, ransomware). Traditional Intrusion Detection Systems (IDS) rely on centralized data collection, requiring distributed edge nodes to transmit raw packet captures (PCAP) to a single repository.

This centralized paradigm creates severe challenges:
1. **Data Privacy & Compliance**: Raw network traffic contains sensitive internal enterprise communications, proprietary sensor readings, and personally identifiable data (violating regulations such as GDPR).
2. **Bandwidth Saturation**: Streaming massive gigabyte-scale packet dumps causes wide-area network congestion.
3. **Single Point of Vulnerability**: Central repositories present high-value targets for data theft and adversarial model tampering.

**CyberShield FL** solves these challenges by implementing a **decentralized, privacy-preserving collaborative intrusion detection system** using **Federated Learning (FL)**. Multiple simulated organizational clients (5 independent edge nodes) train localized neural network models using their own private network traffic data. Instead of transmitting raw packet logs, clients share only model weight updates with a central aggregation server. The central coordinator aggregates updates via **Federated Averaging (FedAvg)** to build an effective global intrusion detection model.

---

## 2. Project Objectives

- **Privacy Preservation**: Zero raw network traffic exchange; only parameterized model gradients/weights are shared.
- **Collaborative Intelligence**: Enable independent organizations to benefit from threat intelligence observed across other networks.
- **Binary Classification (Phase 1 Baseline)**: Accurately distinguish between:
  - `0`: **Benign** (Normal regular operational traffic)
  - `1`: **Malicious** (Cyberattacks and malicious intrusion attempts)
- **Extensible Multi-Class Capability**: Architecture prepared for 15-class threat categorization across 5 attack families.
- **Robust Generalization**: Strict data leakage prevention (excluding testbed-specific IP addresses, timestamps, and transient port numbers).

---

## 3. Technology Stack

| Layer | Technology | Approved Version / Specification | Purpose |
| :--- | :--- | :--- | :--- |
| **Language** | Python | `3.12` | Core computing runtime across all ML & FL pipelines |
| **Deep Learning** | PyTorch | `2.x` (CPU multi-threaded optimized) | Neural network definitions, training loops, tensor operations |
| **Federated Learning**| Flower (`flwr`) | `>= 1.8.0` | Client/server federated orchestration, communication, FedAvg |
| **Aggregation Strategy**| Federated Averaging | `FedAvg` | Weighted model parameter aggregation |
| **Data Processing** | NumPy, Pandas, Scikit-learn | Latest stable | Tabular cleaning, feature scaling, evaluation metrics |
| **Backend API** | FastAPI + Uvicorn | `fastapi >= 0.110.0` | Asynchronous REST service for metrics, status, inference |
| **Database & ORM** | PostgreSQL + SQLAlchemy | `SQLAlchemy >= 2.0` | Round metrics and client telemetry persistence |
| **Frontend UI** | React + Vite + Tailwind CSS| Node.js / React 18 | Interactive training dashboard and confusion matrix |
| **Dataset** | Edge-IIoTset | 2022 Release | Realistic IoT/IIoT cybersecurity dataset (~2.21M records) |

---

## 4. Project Directory Structure

```text
CyberShield-FL/
│
├── backend/                        # FastAPI REST API
│   ├── app/
│   │   ├── api/                    # Route endpoints
│   │   ├── core/                   # Configuration & security
│   │   ├── models/                 # SQLAlchemy ORM models
│   │   ├── schemas/                # Pydantic schemas
│   │   ├── services/               # Federated engine connectors
│   │   └── main.py                 # FastAPI application entrypoint
│   ├── tests/                      # Backend tests
│   └── requirements.txt            # Backend dependencies
│
├── frontend/                       # React + Vite + Tailwind CSS
│
├── ml/                             # Machine Learning Core
│   ├── data/
│   │   ├── raw/                    # Raw, immutable Edge-IIoTset files (.gitignore protected)
│   │   ├── processed/              # Cleaned, encoded, scaled datasets
│   │   └── splits/                 # Train / Validation / Central Test splits
│   ├── models/
│   │   ├── architectures/          # PyTorch models (MLPClassifier, etc.)
│   │   └── checkpoints/            # Serialized model weights (.pt / .pth)
│   ├── preprocessing/              # Data cleaning, scaling, feature encoders
│   ├── training/                   # Centralized trainer & early stopping
│   ├── evaluation/                 # Metrics (Accuracy, Precision, Recall, F1, ROC-AUC)
│   └── experiments/                # Experiment configs & evaluation logs
│
├── federated/                      # Flower Federated Learning System
│   ├── clients/                    # Flower ClientApp & NumPyClient
│   ├── server/                     # Flower ServerApp & aggregation loops
│   ├── strategies/                 # FedAvg aggregation strategy
│   └── config/                     # Federated hyperparameter configs
│
├── database/                       # PostgreSQL Migrations & Schemas
│   ├── migrations/                 # Alembic migration revisions
│   └── scripts/                    # Database init and seed scripts
│
├── docs/                           # Architecture & Technical Documentation
│   ├── PROJECT_ARCHITECTURE.md     # High-level architecture and component interaction
│   ├── DATASET_DOCUMENTATION.md    # Edge-IIoTset schema, leakage audit & preparation plan
│   └── DEVELOPMENT_LOG.md          # Chronological engineering log
│
├── scripts/                        # Operational & Verification Scripts
│   ├── inspect_dataset.py          # Non-destructive dataset inspector
│   └── verify_environment.py       # Hardware and environment verification
│
├── .env.example                    # Environment variable template
├── .gitignore                      # Git exclusion rules
├── README.md                       # Project documentation
└── requirements.txt                # Unified Python requirements
```

---

## 5. Installation & Environment Setup

### 5.1 Prerequisites
- **Operating System**: Windows 11 (or Linux/macOS)
- **Python**: Version `3.10` through `3.12` (Validated on Python 3.12.10 Windows AMD64)
- **Git**: Installed and available in terminal

### 5.2 Virtual Environment Setup (Windows PowerShell)

```powershell
# 1. Clone repository and navigate to project directory
git clone https://github.com/hari-ragav-ks2006/cybershield-FL.git
Set-Location cybershield-FL

# 2. Create an isolated virtual environment
python -m venv .venv

# 3. Activate the virtual environment
.\.venv\Scripts\Activate.ps1

# 4. Upgrade pip and packaging tools
python -m pip install --upgrade pip setuptools wheel

# 5. Install dependencies
python -m pip install -r requirements.txt -r backend/requirements.txt
```

### 5.3 Verify Installation & Hardware

```powershell
python scripts/verify_environment.py
```

Expected output confirms OS, 12-core CPU, memory profile, and PyTorch CPU multi-threaded execution.

---

## 6. Dataset Acquisition (Edge-IIoTset)

Our primary experimental dataset is **Edge-IIoTset**:
- **Reference**: [IEEE DataPort (ID: 8939)](https://ieee-dataport.org/8939)
- **Target File**: `DNN-EdgeIIoT-dataset.csv` (~2.21M records, ~63 columns)

### Download Options:

1. **Option A – IEEE DataPort**:
   - Access [https://ieee-dataport.org/8939](https://ieee-dataport.org/8939).
   - Sign in with an IEEE account (or institutional university credentials).
   - Download the curated `Selected dataset for ML and DL` archive.
   - Extract `DNN-EdgeIIoT-dataset.csv` into `ml/data/raw/`.

2. **Option B – Official Author Kaggle Mirror**:
   - Access [Prof. Mohamed Amine Ferrag's Kaggle repository](https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot).
   - Download `DNN-EdgeIIoT-dataset.csv`.
   - Place into `ml/data/raw/DNN-EdgeIIoT-dataset.csv`.

### Non-Destructive Inspection:

```powershell
python scripts/inspect_dataset.py
```

The script inspects row counts, null values, class distributions (`Attack_label`, `Attack_type`), and runs an automated **data leakage audit** to identify testbed-specific columns (`frame.time`, `ip.src_host`, `ip.dst_host`, `tcp.srcport`, `tcp.dstport`) that must be excluded from feature vectors.

---

## 7. Results on the held-out test set

All three runs used the same 340,231 test samples and a classification threshold of 0.5. Recall and F1 refer to the malicious class.

| Training setup | Accuracy | Recall | F1 | Best epoch or round |
| --- | ---: | ---: | ---: | ---: |
| Centralized MLP | 90.52% | 72.90% | 0.8082 | Epoch 7 |
| FedAvg, IID | 87.87% | 76.46% | 0.7755 | Round 10 |
| FedAvg, non-IID | 90.09% | 71.05% | 0.7971 | Round 5 |

The IID model detected the largest share of malicious samples. The centralized model had the highest overall accuracy. See the [comparison report](ml/experiments/federated_comparison_report.md) for false positives, confusion matrices and per-client weights.

This project simulates five clients on one machine. Clients share model updates during aggregation. These experiments use standard FedAvg without secure aggregation or differential privacy.
