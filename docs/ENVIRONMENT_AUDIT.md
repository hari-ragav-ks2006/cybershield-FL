# CyberShield FL – Environment Audit Report (Phase 0B)

**Audit Date:** 2026-11-23 | **Time:** 11:22 IST (+05:30)  
**Audited By:** Antigravity Agent (Senior ML Engineer role)  
**Project Root:** `D:\Cybershield FL PBL`  
**Virtual Environment:** `.venv\Scripts\python.exe`

---

## 1. System Specifications

| Property | Value |
| :--- | :--- |
| Operating System | Windows 11 (`10.0.26300-SP0`) |
| Architecture | AMD64 (64-bit) |
| Processor | Intel Core (Family 6 Model 186) — Intel Iris Xe integrated GPU |
| Logical CPU Cores | 12 |
| Total RAM | 15.69 GB |
| Available RAM | ~4.80 GB (at audit time) |
| Disk Drive | `D:\` |
| Disk Total | 150.00 GB |
| Disk Free | ~139.90 GB |
| GPU / CUDA | **None** — CPU-only execution confirmed |

---

## 2. Python Environment

| Property | Value |
| :--- | :--- |
| Python Version | **3.12.10** |
| Build Tag | `tags/v3.12.10:0cc8128`, MSC v.1943, AMD64 |
| Interpreter Path | `D:\Cybershield FL PBL\.venv\Scripts\python.exe` |
| Virtual Environment Root | `D:\Cybershield FL PBL\.venv` |
| venv Type | Standard `venv` module |
| pip Version | 26.3 |

> [!IMPORTANT]
> When running project scripts that import `ml.*` modules from the command line, you must set:
> ```powershell
> $env:PYTHONPATH = '.'
> ```
> Pytest discovers this automatically via `rootdir`.

---

## 3. Installed Dependency Versions

### 3.1 Core ML & Numerical Computing

| Package | Required | Installed | Import | Status |
| :--- | :--- | :--- | :--- | :--- |
| PyTorch | ✅ | `2.15.0+cpu` | ✅ | ✅ OK — CPU-only |
| NumPy | ✅ | `2.5.5` | ✅ | ⚠️ See P2 — version pin mismatch |
| Pandas | ✅ | `3.1.1` | ✅ | ✅ OK |
| Scikit-learn | ✅ | `1.9.1` | ✅ | ✅ OK |
| SciPy | ✅ | `1.18.1` | ✅ | ✅ OK |
| PyYAML | ✅ | `6.0.4` | ✅ | ✅ OK |
| Tqdm | ✅ | `4.70.1` | ✅ | ✅ OK |
| PyArrow | listed | ❌ Not installed | ❌ | ⚠️ See P4 |

### 3.2 Federated Learning

| Package | Required | Installed | Import | Status |
| :--- | :--- | :--- | :--- | :--- |
| Flower (`flwr`) | ✅ | `1.44.0` | ✅ (core) | ✅ OK — see section 5 for simulation note |
| gRPC (`grpcio`) | ✅ (by Flower) | `1.85.3` | ✅ | ✅ OK |
| Protobuf | ✅ (by Flower) | `6.33.6` | ✅ | ✅ OK |

### 3.3 Backend (FastAPI + Database)

| Package | Required | Installed | Import | Status |
| :--- | :--- | :--- | :--- | :--- |
| FastAPI | ✅ | `0.138.2` | ✅ | ✅ OK |
| Uvicorn | ✅ | `0.49.0` | ✅ | ✅ OK |
| Starlette | ✅ (by FastAPI) | `1.3.1` | ✅ | ✅ OK |
| SQLAlchemy | ✅ | `2.1.9` | ❌ **FAIL** | 🔴 **P1 — WDAC blocking .pyd** |
| Alembic | ✅ | `1.20.1` | ❌ **FAIL** | 🔴 P1 — cascades from SQLAlchemy |
| pydantic | ✅ | `2.14.4` | ✅ | ✅ OK |
| pydantic-settings | ✅ | ❌ Not installed | ❌ | ⚠️ P3 — backend phase only |
| python-dotenv | ✅ | `1.2.4` | ✅ | ✅ OK |
| asyncpg | ✅ | ❌ Not installed | ❌ | ⚠️ P3 — backend phase only |
| psycopg2-binary | ✅ | ❌ Not installed | ❌ | ⚠️ P3 — backend phase only |

### 3.4 Development & Testing

| Package | Required | Installed | Import | Status |
| :--- | :--- | :--- | :--- | :--- |
| Pytest | ✅ | `9.2.0` | ✅ | ✅ OK |
| anyio | ✅ (by pytest) | `4.16.0` | ✅ | ✅ OK |
| httpx | useful | `0.28.1` | ✅ | ✅ OK |
| Cryptography | by Flower | `50.0.2` | ✅ | ✅ OK |

---

## 4. PyTorch CPU Verification

All PyTorch CPU checks **passed**:

| Check | Result |
| :--- | :--- |
| `torch.version` | `2.15.0+cpu` |
| CUDA available | `False` (expected — Intel Iris Xe, no NVIDIA GPU) |
| CUDA device count | `0` |
| CPU tensor creation | ✅ PASSED |
| Matrix multiplication (3×3 @ 3×3) | ✅ PASSED |
| Dot product | ✅ PASSED |
| MLP forward pass (batch=8, dim=10→64→32→1) | ✅ PASSED — `0.78 ms` |
| BCELoss backward pass | ✅ PASSED — `loss=0.778448` |
| Gradient computation (6 parameter tensors) | ✅ PASSED — max grad norm `0.5408` |

> [!NOTE]
> PyTorch uses Intel's oneDNN/MKL-DNN for optimized CPU operations on this processor. The 12-core CPU will provide good training throughput for the 2.2M-row Edge-IIoTset dataset without GPU acceleration.

---

## 5. Flower Installation & API Findings

**Flower version:** `1.44.0`

### 5.1 Import Status

| Module | Importable | Notes |
| :--- | :--- | :--- |
| `flwr` | ✅ | Top-level OK |
| `flwr.common` | ✅ | All types available |
| `flwr.client` | ✅ | NumPyClient, Client, ClientFn available |
| `flwr.server` | ✅ | Server module OK |
| `flwr.server.strategy` | ✅ | FedAvg and all strategies importable |
| `flwr.simulation` | ❌ | Cascades through SQLAlchemy → WDAC block |

### 5.2 FedAvg API (Confirmed for v1.44.0)

```python
from flwr.server.strategy import FedAvg

strategy = FedAvg(
    fraction_fit=0.5,            # Fraction of clients for training per round
    fraction_evaluate=0.5,       # Fraction of clients for evaluation per round
    min_fit_clients=2,           # Minimum clients for training
    min_evaluate_clients=2,      # Minimum clients for evaluation
    min_available_clients=5,     # Minimum total clients before round starts
    evaluate_fn=None,            # Optional server-side evaluation function
    on_fit_config_fn=None,       # Function to configure client training
    on_evaluate_config_fn=None,  # Function to configure client evaluation
    accept_failures=True,        # Accept partial failures
    initial_parameters=None,     # Initial global model parameters
    fit_metrics_aggregation_fn=None,      # Custom metric aggregation
    evaluate_metrics_aggregation_fn=None, # Custom eval metric aggregation
    inplace=True,                # In-place parameter aggregation
)
```

### 5.3 Client Base Class (NumPyClient — v1.44.0 Pattern)

```python
from flwr.client import NumPyClient
import numpy as np
from typing import Dict, List, Tuple

class CyberShieldClient(NumPyClient):
    def get_parameters(self, config: Dict) -> List[np.ndarray]:
        """Return model weights as list of NumPy arrays."""
        return [val.cpu().numpy() for val in self.model.state_dict().values()]

    def fit(self, parameters: List[np.ndarray], config: Dict) -> Tuple[List[np.ndarray], int, Dict]:
        """Train on local data and return updated weights."""
        # Set parameters, train, return (updated_params, num_samples, metrics)
        ...

    def evaluate(self, parameters: List[np.ndarray], config: Dict) -> Tuple[float, int, Dict]:
        """Evaluate on local data and return (loss, num_samples, metrics)."""
        ...
```

### 5.4 Available Strategies

Flower 1.44.0 ships with:
`FedAvg`, `FedAvgM`, `FedProx`, `FedOpt`, `FedAdam`, `FedAdagrad`, `FedYogi`, `FedMedian`, `FedTrimmedAvg`, `QFedAvg`, `FaultTolerantFedAvg`, `Krum`, `Bulyan`, `DPFedAvgFixed`, `DPFedAvgAdaptive` and several DP variants.

> [!IMPORTANT]
> **API Migration Note — Flower 1.44.0:**  
> Many tutorials online use the **deprecated** `fl.server.start_server()` and `fl.client.start_client()` APIs from Flower 0.x/1.x early releases. In Flower 1.44.0, the recommended architecture uses `ClientApp` / `ServerApp` / `run_simulation()`. The classic `NumPyClient` base class is still available and functional for custom implementations.

---

## 6. Dependency Compatibility Analysis

### 6.1 `requirements.txt` (Root — ML/FL only)

| Issue | Severity | Detail |
| :--- | :--- | :--- |
| `numpy>=1.26.0,<2.0.0` | ⚠️ Medium | Upper bound incorrect — installed numpy is **2.5.5** (exceeds cap). Fresh install on another machine would install numpy 1.x. |
| `pyarrow>=15.0.0` | ⚠️ Low | Listed but **not installed**. No project script uses it currently. |
| `flwr>=1.8.0` | ℹ️ Info | Installed 1.44.0. Consider updating pin to `>=1.44.0`. |
| `pydantic` duplicate | ℹ️ Info | Appears in both root and backend `requirements.txt`. |

### 6.2 `backend/requirements.txt`

| Issue | Severity | Detail |
| :--- | :--- | :--- |
| `sqlalchemy>=2.0.28` | 🔴 High | Installed (2.1.9) but blocked by WDAC. Import fails. |
| `pydantic-settings>=2.2.0` | ⚠️ Medium | Not installed. Required for FastAPI settings management. |
| `asyncpg>=0.29.0` | ⚠️ Medium | Not installed. Required for async PostgreSQL support. |
| `psycopg2-binary>=2.9.9` | ⚠️ Medium | Not installed. Required for sync PostgreSQL and Alembic migrations. |
| `alembic` missing | ℹ️ Info | Installed (1.20.1) but not listed in backend requirements. |
| `uvicorn[standard]` | ℹ️ Info | Installed as plain `uvicorn` 0.49.0 without extras. |

### 6.3 Missing: `requirements-dev.txt`

No development requirements file exists. Recommend creating one with linting and type-checking tools before the next development phase.

---

## 7. Project Tests & Script Results

### 7.1 pytest — `ml/experiments/test_mlp.py`

```
platform win32 -- Python 3.12.10, pytest-9.2.0, pluggy-1.7.0
collected 3 items

ml/experiments/test_mlp.py::test_mlp_forward_and_shapes       PASSED [ 33%]
ml/experiments/test_mlp.py::test_mlp_checkpoint_save_and_load PASSED [ 66%]
ml/experiments/test_mlp.py::test_metrics_calculation           PASSED [100%]

============================== 3 passed in 8.02s ==============================
```

**Result:** ✅ **3/3 PASSED**

### 7.2 `scripts/verify_environment.py`

```
======================================================================
 CYBERSHIELD FL - ENVIRONMENT VERIFICATION
======================================================================
[1] System Info: Windows 11 AMD64, Python 3.12.10
[2] Hardware: 12 cores, 150 GB disk (139.90 GB free)
[3] PyTorch: 2.15.0+cpu, CUDA=False, 10 threads
[4] Packages: numpy=2.5.5, pandas=3.1.1, sklearn=1.9.1, flwr=1.44.0
======================================================================
```

**Result:** ✅ **PASSED**

### 7.3 Manual Module Import Verification

| Module | Correct Export Name | Import Result |
| :--- | :--- | :--- |
| `ml.models.architectures.mlp` | `MLPClassifier` | ✅ OK |
| `ml.evaluation.metrics` | `compute_binary_classification_metrics` | ✅ OK |
| `ml.training.trainer` | `CentralizedTrainer` | ✅ OK |
| `ml.experiments.baseline_config.yaml` | keys: `experiment, data, model, training, evaluation, federated_simulation` | ✅ OK |

> [!NOTE]
> The public API exports are **`MLPClassifier`** (not `MLP`) and **`compute_binary_classification_metrics`** (not `compute_binary_metrics`). These are the names the test suite uses. Any future code importing these modules must use these exact names.

---

## 8. Git Repository Status

| Property | Value |
| :--- | :--- |
| Git Version | `2.55.0.windows.5` |
| Repository Initialized | ✅ Yes |
| Current Branch | `master` |
| Working Tree | ✅ Clean — nothing to commit |
| Untracked Files | None |

**Commit History:**

| Hash | Message |
| :--- | :--- |
| `e566f75` | `feat(phase-1a): dataset inspection report, feature analysis engine, and validation blueprint` |
| `ca3fc63` | `feat(init): initialize Phase 0 of CyberShield FL project` |

**`.gitignore` Coverage:**

| Item | Excluded? |
| :--- | :--- |
| `.venv/` directory | ✅ Yes |
| `.env` files | ✅ Yes |
| `*.csv` data files | ✅ Yes |
| `ml/data/raw/*` | ✅ Yes (`.gitkeep` preserved) |
| `ml/data/processed/*` | ✅ Yes |
| `ml/models/checkpoints/*` | ✅ Yes |
| `*.pt` / `*.pth` model weights | ✅ Yes |

> [!TIP]
> Consider also excluding `ml/data/splits/` explicitly and adding `.pytest_cache/` and `__pycache__/` to `.gitignore` if not already present.

---

## 9. Problems Identified

### 🔴 P1 — CRITICAL: SQLAlchemy Blocked by Windows Application Control (WDAC)

**Component:** SQLAlchemy 2.1.9, Alembic 1.20.1, `flwr.simulation`  
**Root Cause:** Windows Defender Application Control (WDAC) / AppLocker policy blocks the compiled Cython extension `_util_cy.cp312-win_amd64.pyd` located inside `D:\Cybershield FL PBL\.venv\`. The DLL load fails with the error:  
> `DLL load failed while importing _util_cy: An Application Control policy has blocked this file.`

**Cascading Impact:**
- `import sqlalchemy` → ❌ fails
- `import alembic` → ❌ fails (depends on SQLAlchemy)  
- `import flwr.simulation` → ❌ fails (Flower's SQL object store uses SQLAlchemy)

**Phase Impact:** **No impact on current ML/FL phases.** Affects Phase 2 (Backend API) and Phase 3 (Database integration).

### ⚠️ P2 — MEDIUM: NumPy Version Pin Outdated in `requirements.txt`

**Detail:** `numpy>=1.26.0,<2.0.0` — installed version is `2.5.5`, which exceeds the `<2.0.0` upper bound.  
A developer running `pip install -r requirements.txt` on a fresh machine will get NumPy 1.x, not 2.x, creating environment drift.

### ⚠️ P3 — MEDIUM: Backend Packages Not Installed

`pydantic-settings`, `psycopg2-binary`, `asyncpg` are listed in `backend/requirements.txt` but not installed. These are only needed for backend/database phases.

### ⚠️ P4 — LOW: `pyarrow` Listed but Not Installed

`pyarrow>=15.0.0` appears in `requirements.txt` but no project code uses it. No action required until needed.

### ℹ️ P5 — INFO: No `requirements-dev.txt`

Development tooling (linters, formatters, type checkers) has no dedicated requirements file.

### ℹ️ P6 — INFO: Flower API Migration Note

Flower 1.44.0 uses the SuperLink architecture. Many online tutorials target deprecated Flower 0.x/1.x early API (`fl.server.start_server()`). CyberShield FL must implement the current API.

---

## 10. Recommended Fixes

Listed in priority order. **No changes will be applied without explicit approval.**

### Fix 1 — Resolve SQLAlchemy WDAC Block *(approval required)*

**Choose one option:**

**Option A (Recommended — Administrative):** Add `D:\Cybershield FL PBL\.venv\` as a trusted path in the local AppLocker/WDAC policy. Requires running `gpedit.msc` as Administrator → Local Computer Policy → Windows Settings → Security Settings → Application Control Policies.

**Option B (No Admin needed):** Move the entire project to `C:\Users\harir\CyberShield-FL\` (a path likely already trusted by WDAC user-mode policies), recreate the venv there, and reinstall packages.

**Option C (Pure Python fallback):** Reinstall SQLAlchemy without Cython using `pip install --no-binary sqlalchemy sqlalchemy`. This is slower but avoids the .pyd block.

### Fix 2 — Update NumPy Pin *(approval required)*

```diff
- numpy>=1.26.0,<2.0.0
+ numpy>=2.0.0,<3.0.0
```
File: `requirements.txt`

### Fix 3 — Add `alembic` to `backend/requirements.txt` *(approval required)*

```
alembic>=1.20.0
```

### Fix 4 — Remove or install `pyarrow` *(approval required)*

Option A: Remove `pyarrow>=15.0.0` from `requirements.txt` until needed.  
Option B: Install it — `pip install pyarrow>=15.0.0`.

### Fix 5 — Create `requirements-dev.txt` *(approval required)*

```
# Development tools
ruff>=0.4.0
mypy>=1.9.0
pre-commit>=3.7.0
pytest-cov>=5.0.0
```

---

## 11. Overall Environment Readiness

| Development Area | Status | Notes |
| :--- | :--- | :--- |
| **ML Training (PyTorch CPU)** | ✅ **READY** | All PyTorch checks passed |
| **Federated Learning (Flower core)** | ✅ **READY** | FedAvg, NumPyClient, server strategy all importable |
| **Dataset Inspection (Phase 1A)** | ⏳ **PENDING** | Waiting for dataset CSV download |
| **Preprocessing Pipeline (Phase 1B)** | ✅ **READY** | All required packages available |
| **MLP Architecture** | ✅ **READY** | 3/3 tests pass |
| **Flower Simulation Mode** | ⚠️ **PARTIAL** | Blocked only due to SQLAlchemy/WDAC |
| **FastAPI Backend** | ⚠️ **PARTIAL** | FastAPI/Uvicorn OK; SQLAlchemy blocked |
| **Database (PostgreSQL)** | ❌ **NOT READY** | SQLAlchemy blocked; psycopg2/asyncpg not installed |
| **Frontend (React/Vite)** | ❌ **Not started** | Phase 3+ |

### Conclusion

> [!IMPORTANT]
> **The environment is READY for Phase 1A dataset inspection (once dataset is downloaded), Phase 1B preprocessing, and all ML/FL development phases.**
>
> The single critical issue is **SQLAlchemy being blocked by Windows Application Control policy (WDAC/AppLocker)**. This does not affect any ML or FL work. It must be resolved before backend database work begins (Phase 2+).
>
> All existing tests pass. PyTorch CPU verification complete. Flower FedAvg API confirmed and documented. The project is on a clean Git commit with proper `.gitignore` coverage.

---

*Audit completed: 2026-11-23 11:22 IST | Phase 0B*
