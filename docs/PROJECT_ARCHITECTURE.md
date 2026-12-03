# CyberShield FL – System Architecture & Engineering Blueprint

## 1. System Vision & Problem Statement

Modern cyber-physical systems, Industrial Internet of Things (IIoT), and enterprise networks face increasingly sophisticated distributed cyberattacks (such as DDoS floods, SQL injections, MITM attacks, and ransomware). Traditional centralized Intrusion Detection Systems (IDS) suffer from fundamental architectural limitations:

1. **Privacy & Regulatory Violations**: Transmitting raw packet payloads and internal network telemetry from decentralized industrial edge nodes to a single central server violates privacy standards (GDPR, HIPAA, and proprietary industrial confidentiality).
2. **Network Bandwidth Bottlenecks**: Streaming gigabytes of high-frequency packet captures (PCAPs) incurs immense latency and saturation on constrained wide-area networks.
3. **Single Point of Failure**: Central repositories become prime targets for adversarial compromise and data poisoning.

**CyberShield FL** addresses these challenges by implementing a **Privacy-Preserving Collaborative Intrusion Detection System using Federated Learning**. Instead of aggregating raw network traffic data, five simulated organizational edge clients train local neural network models on their private network traffic and transmit only parameterized model updates to a central aggregation coordinator. The coordinator aggregates these updates via **Federated Averaging (FedAvg)** to produce a globally generalized intrusion detection model without exposing client-specific network data.

---

## 2. High-Level Architectural Diagram

```text
+---------------------------------------------------------------------------------------+
|                                CYBERSHIELD FL ECOSYSTEM                               |
+---------------------------------------------------------------------------------------+
                                           |
                                           v
                   +-----------------------------------------------+
                   |             CENTRAL SERVER ENGINE             |
                   |  (Federated ServerApp + FedAvg Aggregator)    |
                   +-----------------------------------------------+
                                 ^         |
               Distributes       |         | Distributes
             Initial Model       |         | Global Model
                                 |         v
  +-----------------------------------------------------------------------------+
  |                        FEDERATED LEARNING ROUND CYCLE                       |
  +-----------------------------------------------------------------------------+
         |                      |                      |                 |
         v                      v                      v                 v
  +--------------+       +--------------+       +--------------+  ...  +--------------+
  | Client 1     |       | Client 2     |       | Client 3     |       | Client 5     |
  | Edge Sensor  |       | Edge Gateway |       | SCADA Node   |       | Cloud Proxy  |
  +--------------+       +--------------+       +--------------+       +--------------+
  | Local Data:  |       | Local Data:  |       | Local Data:  |       | Local Data:  |
  | Edge-IIoTset |       | Edge-IIoTset |       | Edge-IIoTset |       | Edge-IIoTset |
  | Partition 1  |       | Partition 2  |       | Partition 3  |       | Partition 5  |
  +--------------+       +--------------+       +--------------+       +--------------+
  | Local Train: |       | Local Train: |       | Local Train: |       | Local Train: |
  | PyTorch MLP  |       | PyTorch MLP  |       | PyTorch MLP  |       | PyTorch MLP  |
  +--------------+       +--------------+       +--------------+       +--------------+
         |                      |                      |                 |
         +----------------------+----------------------+-----------------+
                                           |
                                  Upload Model Weights
                                 (Delta W, Sample Count)
                                           |
                                           v
                   +-----------------------------------------------+
                   |              FEDAVG AGGREGATION               |
                   |      W_global = Sum( (N_k / N) * W_k )        |
                   +-----------------------------------------------+
                                           |
                                           v
                   +-----------------------------------------------+
                   |         EVALUATION & CENTRAL VALIDATION       |
                   |       (Independent Central Test Split)        |
                   +-----------------------------------------------+
```

---

## 3. Component Breakdown

### 3.1 Machine Learning Core (`ml/`)
- **`ml/models/architectures/mlp.py`**: Configurable PyTorch feed-forward architecture. Features modular input dimensionality, batch normalization, dropout regularization, configurable activations (ReLU/LeakyReLU/GELU), and numerically stable logits for binary cross-entropy loss.
- **`ml/training/trainer.py`**: Centralized baseline trainer implementing learning rate scheduling, validation checks, early stopping, and checkpoint management.
- **`ml/evaluation/metrics.py`**: Evaluation engine computing Accuracy, Precision, Recall, F1-Score, ROC-AUC, and True/False Positive breakdown.
- **`ml/preprocessing/`**: Dedicated, leakage-free transformation pipelines (MinMax/Standard scalers fitted exclusively on training sets).

### 3.2 Federated Learning Engine (`federated/`)
- **`federated/clients/`**: Client actors implemented via Flower (`flwr.client.NumPyClient` or `ClientApp`). Each client loads its local data slice, initializes model weights from the server, runs local epochs, and returns updated parameters.
- **`federated/server/`**: Server manager executing federated coordination rounds, parameter averaging, and evaluation callbacks.
- **`federated/strategies/`**: Federated Averaging (`FedAvg`) configuration controlling minimum clients required for fit, evaluation fractions, and weighted parameter averaging.

### 3.3 Backend API Service (`backend/`)
- **Framework**: FastAPI (asynchronous ASGI framework).
- **Function**: Exposes REST endpoints to inspect federated rounds, model metrics, client status, and trigger inference tests.
- **Database / ORM**: PostgreSQL with SQLAlchemy 2.0 and Alembic migrations to persist round metrics and client telemetry.

### 3.4 Frontend Dashboard (`frontend/`)
- **Framework**: React + Vite + Tailwind CSS.
- **Function**: Real-time visual monitoring of training rounds, loss curves, confusion matrices, client participation, and model comparison.

---

## 4. Federated Aggregation Formulation (FedAvg)

Given $K = 5$ participating clients where each client $k$ has $n_k$ local samples and total samples $n = \sum_{k=1}^K n_k$:

$$\theta_{t+1} = \sum_{k=1}^K \frac{n_k}{n} \theta_{t+1}^k$$

Where:
- $\theta_t$: Global model parameters at round $t$.
- $\theta_{t+1}^k$: Updated parameters sent by client $k$ after local gradient descent steps.
- $\theta_{t+1}$: Aggregated global model parameters broadcast back to clients for round $t+1$.

---

## 5. Security & Privacy Guarantees

1. **Zero Raw Data Exchange**: At no stage does client network traffic leave the local client boundary.
2. **Leakage Prevention**: Packet capture metadata (IP addresses, MAC addresses, timestamps) are stripped to prevent the global model from overfitting to internal client network topologies.
3. **Extensibility**: Future phases can incorporate Differential Privacy (DP-SGD) and Secure Aggregation (SecAgg) atop the Flower federated foundation.
