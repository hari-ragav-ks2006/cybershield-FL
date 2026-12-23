# CyberShield FL — Database Schema, PostgreSQL Setup & API Guide (Phase 4)

## 1. PostgreSQL Database Schema

The central database stores **only experiment metadata, aggregated round/client metrics, and model registry references**. Raw network traffic, feature vectors, labels, and client training datasets are **never** stored in PostgreSQL.

### Tables & Relationships

1. **`experiments`**
   - **Primary Key**: `id` (`Integer`, autoincrement)
   - **Unique / Indexed**: `experiment_name` (`String(128)`, unique, indexed), `experiment_type` (`String(32)`, indexed: `centralized`, `iid`, `non_iid`)
   - **Fields**: `algorithm`, `status`, `configuration` (`JSON`), `total_clients`, `total_rounds`, `best_round`, `best_validation_loss`, `test_loss`, `test_accuracy`, `test_precision`, `test_recall`, `test_f1`, `test_roc_auc`, `test_pr_auc`, `confusion_matrix` (`JSON`), `training_duration_seconds`, `started_at`, `completed_at`, `created_at`
   - **Relationships**: `1:N` cascade delete to `round_metrics`, `client_metrics`, and `model_registry`.

2. **`round_metrics`**
   - **Primary Key**: `id` (`Integer`)
   - **Foreign Key**: `experiment_id` -> `experiments.id` (`ON DELETE CASCADE`, indexed)
   - **Unique Constraint**: `uq_round_experiment_number` (`experiment_id`, `round_number`)
   - **Fields**: `round_number`, `training_loss`, `validation_loss`, `accuracy`, `precision`, `recall`, `f1_score`, `roc_auc`, `pr_auc`, `duration_seconds`

3. **`client_metrics`**
   - **Primary Key**: `id` (`Integer`)
   - **Foreign Key**: `experiment_id` -> `experiments.id` (`ON DELETE CASCADE`, indexed)
   - **Unique Constraint**: `uq_client_round_experiment` (`experiment_id`, `round_number`, `client_id`)
   - **Fields**: `round_number`, `client_id` (indexed), `training_samples`, `aggregation_weight`, `training_loss`, `training_duration_seconds`, `benign_count`, `malicious_count`

4. **`model_registry`**
   - **Primary Key**: `id` (`Integer`)
   - **Foreign Key**: `experiment_id` -> `experiments.id` (`ON DELETE CASCADE`, indexed)
   - **Unique / Indexed**: `model_name` (`String(128)`, unique, indexed)
   - **Fields**: `model_type`, `checkpoint_path` (internal server path; **omitted** from API responses), `feature_count` (`48`), `architecture`, `is_best`, `created_at`

---

## 2. PostgreSQL Setup, Migration & Import Instructions

### Step 1: Install PostgreSQL & Create Database
1. Install PostgreSQL 16+ on Windows (or via Docker) and ensure the service is listening on port `5432`.
2. Connect as `postgres` superuser (`psql -U postgres`) and create the role and database:
```sql
CREATE USER cybershield WITH PASSWORD 'your_strong_local_password';
CREATE DATABASE cybershield_db OWNER cybershield;
GRANT ALL PRIVILEGES ON DATABASE cybershield_db TO cybershield;
```

### Step 2: Configure `.env`
Copy `.env.example` to `.env` (never commit `.env` to Git) and set your password:
```env
POSTGRES_USER=cybershield
POSTGRES_PASSWORD=your_strong_local_password
POSTGRES_SERVER=localhost
POSTGRES_PORT=5432
POSTGRES_DB=cybershield_db
DATABASE_URL=postgresql+psycopg://cybershield:your_strong_local_password@localhost:5432/cybershield_db
```

### Step 3: Run Alembic Migrations & Idempotent Experiment Import
```powershell
$env:PYTHONPATH = '.'
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m database.scripts.init_db
```
Or run both in one command:
```powershell
.\.venv\Scripts\python.exe -m database.scripts.init_db --migrate
```
Running the importer multiple times is idempotent and will skip already-imported experiments without creating duplicate rows.

### Verified local setup

The local PostgreSQL 17 instance uses a loopback listener and a separate read-only application role. The existing migration and report importer populated three experiments, 33 round or epoch metrics, 95 client metrics and five registered checkpoints. The API and browser successfully read these results. Choose the port configured for your own instance.

The Models endpoint reports `integrity_verified` and `is_available` only for checkpoints matching the current release manifest. Credentials, database dumps, training data and checkpoint binaries must stay outside Git. PostgreSQL backup restoration and production TLS still need separate validation.

---

## 3. FastAPI Endpoints Reference

Interactive OpenAPI / Swagger UI is served automatically at `http://127.0.0.1:8000/docs` (ReDoc at `/redoc`).

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Application status, service name, version, environment |
| `GET` | `/api/health/database` | Live database `SELECT 1` health check (returns `503` if unavailable) |
| `GET` | `/api/experiments` | Paginated experiment list (`limit`, `offset`, optional `experiment_type`) |
| `GET` | `/api/experiments/compare` | Centralized vs. IID vs. Non-IID comparison table & metric deltas |
| `GET` | `/api/experiments/{experiment_id}` | Full experiment summary, configuration, and confusion matrix |
| `GET` | `/api/experiments/{experiment_id}/rounds` | Paginated round/epoch validation metrics |
| `GET` | `/api/experiments/{experiment_id}/rounds/{round_number}` | Single round/epoch metric record |
| `GET` | `/api/experiments/{experiment_id}/clients` | Client aggregate summaries and per-round participation metrics |
| `GET` | `/api/models` | Registered models with availability status (internal paths hidden) |
| `GET` | `/api/models/{model_id}` | Single model registry metadata |
| `POST` | `/api/predict` | Binary intrusion detection over **48 preprocessed numerical features** |

### Prediction Endpoint Contract (`POST /api/predict`)
- **Input requirement**: `features` must be a list of **exactly 48 finite floats** already preprocessed in the exact order defined in `ml/preprocessing/artifacts/feature_names.json` (32 StandardScaled numerical + 16 One-Hot categorical features).
- **Optional fields**: `model_name` (e.g., `"baseline_best"`, `"federated_iid_best"`, `"federated_non_iid_best"`), `threshold` (default `0.5`).
- **Response**: `malicious_probability`, `predicted_class` (`0` or `1`), `classification_label` (`"Benign"` or `"Malicious"`), `threshold_used`, `model_name`, `model_type`, `feature_count`.

### Starting the Backend Server
```powershell
$env:PYTHONPATH = '.'
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```
