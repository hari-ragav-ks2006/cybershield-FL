# CyberShield FL – Federated Learning Experiment Design (Phase 0C)

**Document Status:** Design Specification — No implementation completed  
**Phase:** 0C — Experiment Design and Technical Specification  
**Date:** 2026-11-23  
**Classification task:** Binary (Benign vs. Malicious network traffic)

> [!IMPORTANT]
> This document is a **design specification only**. No federated clients, Flower server, or training pipelines have been implemented. All numerical configuration values are **provisional starting points** pending experimental validation after Phase 1B preprocessing is complete. Actual dataset class distributions are unknown until Phase 1A live analysis runs.

---

## Table of Contents

1. [Project Objective](#1-project-objective)
2. [Five-Client Architecture](#2-five-client-architecture)
3. [IID and Non-IID Experiment Design](#3-iid-and-non-iid-experiment-design)
4. [FedAvg Workflow](#4-fedavg-workflow)
5. [Provisional Training Configuration](#5-provisional-training-configuration)
6. [Evaluation Metrics](#6-evaluation-metrics)
7. [Experiment Comparison Matrix](#7-experiment-comparison-matrix)
8. [Privacy and Security Model](#8-privacy-and-security-model)
9. [Future Enhancements](#9-future-enhancements)

---

## 1. Project Objective

CyberShield FL simulates a **privacy-preserving collaborative intrusion detection network** among five independent organizations. Each organization operates a network monitoring system that generates local network traffic data. Rather than sharing raw packet captures — which would violate data privacy, operational security, and potentially regulatory constraints — each organization trains a local PyTorch MLP model and shares only the resulting **model parameter updates** with a central coordination server.

The central server aggregates these updates using **Federated Averaging (FedAvg)** to build a continuously improving global intrusion detection model. The global model benefits from the collective experience of all five organizations without any raw data ever leaving its origin.

**Classification task:**

| Label | Meaning |
|---|---|
| `0` | Benign — normal, expected network traffic |
| `1` | Malicious — cyberattack or anomalous traffic |

**Dataset:** Edge-IIoTset (`DNN-EdgeIIoT-dataset.csv`) — a network traffic dataset capturing IoT/IIoT traffic in an experimental testbed environment, capturing 14 attack categories across DDoS, ransomware, backdoor, SQL injection, XSS, port scanning, MITM, and others.

---

## 2. Five-Client Architecture

### 2.1 Client Roles

Each simulated client represents an independent organization with its own local network environment:

| Client ID | Organization | Simulated Profile | Local Data Characteristic |
|---|---|---|---|
| `client_1` | Organization A | Smart Manufacturing Plant | High proportion of Modbus/SCADA industrial traffic; potential Modbus TCP attack exposure |
| `client_2` | Organization B | Healthcare IoT Network | MQTT device telemetry-heavy traffic; vulnerability to ransomware and data exfiltration |
| `client_3` | Organization C | Smart Home / Consumer IoT Hub | Mixed HTTP + DNS traffic; exposed to DDoS amplification |
| `client_4` | Organization D | Cloud-Connected Enterprise | High-volume HTTP/HTTPS flows; SQL injection and XSS attack surface |
| `client_5` | Organization E | Academic Research Network | Diverse mixed traffic; exposes port scanning, OS fingerprinting, and password attacks |

> [!NOTE]
> In the IID experiment, these character profiles have no effect on data distribution — all clients receive approximately equal class proportions. In the non-IID experiment, the profiles above motivate the skewed attack-category distribution each client receives.

### 2.2 Data Locality Principle

Each client's local dataset is an **independent, non-overlapping partition** of the global Edge-IIoTset training split. The raw data never leaves the client boundary. Only model parameters (floating-point weight tensors) are transmitted.

```
Raw traffic data:  client_1/ ──┐
                  client_2/ ──┤
                  client_3/ ──┤  ← NEVER TRANSMITTED
                  client_4/ ──┤
                  client_5/ ──┘

Transmitted:       Δw₁, Δw₂, Δw₃, Δw₄, Δw₅  ← weight tensors only
```

### 2.3 Architecture Diagram

```mermaid
flowchart TD
    subgraph SERVER["🖥️  Flower Server (Central Aggregator)"]
        GLOBAL["Global Model\n w_global"]
        FEDAVG["FedAvg Strategy\n weighted average"]
        EVAL["Central Evaluation\n (held-out test set)"]
    end

    subgraph C1["🏭 Client 1 — Organization A\n(Smart Manufacturing)"]
        D1["Local Dataset\nPartition 1"]
        M1["Local MLP"]
        T1["Local Training\n(e.g. 2 epochs)"]
    end

    subgraph C2["🏥 Client 2 — Organization B\n(Healthcare IoT)"]
        D2["Local Dataset\nPartition 2"]
        M2["Local MLP"]
        T2["Local Training\n(e.g. 2 epochs)"]
    end

    subgraph C3["🏠 Client 3 — Organization C\n(Smart Home Hub)"]
        D3["Local Dataset\nPartition 3"]
        M3["Local MLP"]
        T3["Local Training\n(e.g. 2 epochs)"]
    end

    subgraph C4["🏢 Client 4 — Organization D\n(Enterprise Cloud)"]
        D4["Local Dataset\nPartition 4"]
        M4["Local MLP"]
        T4["Local Training\n(e.g. 2 epochs)"]
    end

    subgraph C5["🎓 Client 5 — Organization E\n(Academic Network)"]
        D5["Local Dataset\nPartition 5"]
        M5["Local MLP"]
        T5["Local Training\n(e.g. 2 epochs)"]
    end

    GLOBAL -- "Broadcast\nglobal weights" --> M1 & M2 & M3 & M4 & M5
    M1 --> T1 --> |"Upload Δw₁, n₁"| FEDAVG
    M2 --> T2 --> |"Upload Δw₂, n₂"| FEDAVG
    M3 --> T3 --> |"Upload Δw₃, n₃"| FEDAVG
    M4 --> T4 --> |"Upload Δw₄, n₄"| FEDAVG
    M5 --> T5 --> |"Upload Δw₅, n₅"| FEDAVG
    FEDAVG -- "Updated\nw_global" --> GLOBAL
    GLOBAL --> EVAL
```

### 2.4 Communication Protocol (Per Round)

| Step | Direction | Payload |
|---|---|---|
| 1. Broadcast | Server → All Clients | Global model weights as `NDArrays` (float32) |
| 2. Local train | Client only | Nothing sent — local gradient descent |
| 3. Upload | Client → Server | Updated weight tensors + local sample count `n_k` |
| 4. Aggregate | Server only | FedAvg computation |
| 5. Update | Server only | Overwrite `w_global` |

---

## 3. IID and Non-IID Experiment Design

> [!WARNING]
> Exact class proportions and feature statistics are **provisional** until Phase 1A live dataset analysis is completed and Phase 1B preprocessing partitions the data. The design below specifies the approach; numerical parameters will be updated post-Phase 1B.

### 3.1 Experiment A — IID (Independent and Identically Distributed)

**Goal:** Each client receives a dataset that is statistically representative of the full training set.

**Partitioning method:** Stratified random sampling by `Attack_label`.

**Procedure:**
1. Shuffle the full 70% training split with a fixed random seed.
2. Use `sklearn.model_selection.StratifiedKFold` or equivalent to split into 5 folds, ensuring each fold preserves the global benign/malicious ratio.
3. Assign fold `k` to `client_k`.

**Expected outcome:**

| Client | Expected Benign% | Expected Malicious% | Expected Size |
|---|---|---|---|
| client_1 | ~72.8%* | ~27.2%* | ~20% of train set |
| client_2 | ~72.8%* | ~27.2%* | ~20% of train set |
| client_3 | ~72.8%* | ~27.2%* | ~20% of train set |
| client_4 | ~72.8%* | ~27.2%* | ~20% of train set |
| client_5 | ~72.8%* | ~27.2%* | ~20% of train set |

> *Percentages are from published Edge-IIoTset literature. Actual values will be confirmed from live dataset analysis in Phase 1A.

**Purpose:** Establishes an upper performance bound. IID FL should converge closest to centralized training performance, as each client's gradient reflects the true data distribution.

### 3.2 Experiment B — Non-IID (Heterogeneous Distribution)

**Goal:** Simulate realistic deployment where organizations encounter different proportions of normal and attack traffic types.

**Partitioning strategy options** (one will be selected post Phase 1B):

#### Option B-1: Dirichlet Label Distribution (Preferred)

Each client receives data sampled from a Dirichlet distribution over attack types.

```
p_k ~ Dir(α)   where α controls heterogeneity

Small α (e.g. 0.1):   extreme label skew — clients specialize in 1-2 attack types
Large α (e.g. 1.0):   moderate skew
α → ∞:                approaches IID
```

The concentration parameter `α` is a **tunable hyperparameter**. Planned values to explore: `α ∈ {0.1, 0.3, 0.5, 1.0}`.

#### Option B-2: Class-Skewed Partitioning (Simpler baseline)

Pre-assign dominant attack categories to specific clients:

| Client | Dominant Attack Types (Provisional) |
|---|---|
| client_1 | Modbus-related + DDoS_TCP |
| client_2 | Ransomware + Backdoor |
| client_3 | DDoS_UDP + DDoS_ICMP |
| client_4 | SQL_injection + XSS |
| client_5 | Port_Scanning + OS_Fingerprinting |

Each client gets 60–80% from its designated categories, 20–40% from remaining classes.

#### Option B-3: Binary Imbalance Skew

Vary the benign/malicious ratio per client:

| Client | Benign% | Malicious% |
|---|---|---|
| client_1 | 90% | 10% |
| client_2 | 60% | 40% |
| client_3 | 50% | 50% |
| client_4 | 40% | 60% |
| client_5 | 20% | 80% |

**Purpose:** Measures FL robustness when clients have heterogeneous data. Expected outcome: lower convergence speed, potential global model degradation, but still superior privacy properties compared to data pooling.

---

## 4. FedAvg Workflow

### 4.1 Mathematical Formulation

FedAvg computes the new global model as a **sample-count-weighted average** of client model parameters:

$$w_{\text{global}}^{(t+1)} = \sum_{k=1}^{K} \frac{n_k}{n_{\text{total}}} \cdot w_k^{(t)}$$

Where:

| Symbol | Meaning |
|---|---|
| $w_{\text{global}}^{(t+1)}$ | Updated global model weights after round $t$ |
| $K$ | Number of participating clients (up to 5) |
| $w_k^{(t)}$ | Weight tensor returned by client $k$ after local training in round $t$ |
| $n_k$ | Number of training samples on client $k$ used in this round |
| $n_{\text{total}}$ | Total samples across all participating clients: $\sum_{k=1}^{K} n_k$ |

**Rationale:** Clients with larger datasets exert proportionally greater influence on the global model update. For equal-sized IID partitions (IID experiment), this reduces to a simple unweighted average. For non-IID partitions or when clients have different-sized datasets, weighting by sample count prevents smaller clients from dominating unfairly.

**Example for 5 equal clients (IID):**

$$w_{\text{global}} = \frac{1}{5}(w_1 + w_2 + w_3 + w_4 + w_5)$$

### 4.2 Complete FL Round Workflow

```mermaid
flowchart TD
    A(["START\nInitialize Global Model w₀\n(random or pre-trained weights)"]) --> B

    B["Round t = 1, 2, ..., T\nServer selects K clients\n(all 5 for CyberShield FL)"]

    B --> C["Broadcast w_global\nto selected clients\nas NumPy NDArrays"]

    C --> D1["Client 1\nSet local weights ← w_global\nTrain E local epochs\non local dataset D₁\nCompute updated w₁, return n₁"]
    C --> D2["Client 2\nSet local weights ← w_global\nTrain E local epochs\non local dataset D₂\nCompute updated w₂, return n₂"]
    C --> D3["Client 3\nSet local weights ← w_global\nTrain E local epochs\non local dataset D₃\nCompute updated w₃, return n₃"]
    C --> D4["Client 4\nSet local weights ← w_global\nTrain E local epochs\non local dataset D₄\nCompute updated w₄, return n₄"]
    C --> D5["Client 5\nSet local weights ← w_global\nTrain E local epochs\non local dataset D₅\nCompute updated w₅, return n₅"]

    D1 & D2 & D3 & D4 & D5 --> E

    E["Server receives\nw₁, w₂, w₃, w₄, w₅\nand n₁, n₂, n₃, n₄, n₅"]

    E --> F["FedAvg Aggregation\nw_global = Σ (nₖ / n_total) × wₖ\nfor k = 1..5"]

    F --> G{"Round t < T?"}

    G -- "Yes → next round" --> B
    G -- "No → training complete" --> H

    H["Evaluate w_global\non held-out central test set\nReport: Acc, P, R, F1, ROC-AUC\nFPR, FNR, Confusion Matrix"]

    H --> I(["END"])
```

### 4.3 Flower Implementation Mapping (Future Reference)

When implementation begins, the above maps to Flower 1.44.0 as follows:

| Workflow Step | Flower Component |
|---|---|
| Initialize global model | `ServerApp` + `initial_parameters` in `FedAvg` |
| Select clients | `FedAvg.configure_fit()` using `fraction_fit` |
| Broadcast weights | `FitIns.parameters` (via gRPC) |
| Local training | `NumPyClient.fit()` override |
| Upload updates | `FitRes.parameters` + `FitRes.num_examples` |
| FedAvg aggregation | `FedAvg.aggregate_fit()` — built-in weighted average |
| Update global model | `ServerApp` state management |
| Central evaluation | `FedAvg.evaluate_fn` or `NumPyClient.evaluate()` |

---

## 5. Provisional Training Configuration

> [!WARNING]
> All values below are **provisional starting points** only. They have not been validated experimentally. Final values will be determined through hyperparameter tuning after Phase 1B preprocessing and Phase 2 centralized baseline training are complete.

### 5.1 Federated Learning Configuration

| Parameter | Provisional Value | Rationale |
|---|---|---|
| Number of clients | 5 | Simulates five independent organizations |
| Federated rounds | 20 | Sufficient for convergence observation; adjustable |
| Client participation | 100% (all 5 per round) | Full participation in simulation mode |
| Local epochs per round | 2 | Low local epochs prevent client drift (catastrophic forgetting) |
| Batch size | 64 | Balances gradient quality and memory on 16 GB RAM |
| Optimizer | Adam | Adaptive learning rate; appropriate for tabular MLP |
| Learning rate | 0.001 | Standard Adam default; subject to tuning |
| LR scheduler | None initially | Add cosine decay or step decay if convergence is slow |
| Aggregation strategy | FedAvg | Phase 1 baseline; FedProx optional for non-IID |
| Classification mode | Binary | `Attack_label`: 0=Benign, 1=Malicious |
| Loss function | `BCEWithLogitsLoss` | Numerically stable; supports `pos_weight` for imbalance |
| Gradient clipping | Optional (norm ≤ 1.0) | Prevents exploding gradients; especially for non-IID |

### 5.2 MLP Architecture Configuration

| Parameter | Provisional Value |
|---|---|
| Input dimension | TBD — determined post Phase 1B preprocessing |
| Hidden layers | `[128, 64, 32]` |
| Dropout rate | 0.2 |
| Batch normalization | Enabled |
| Activation | ReLU |
| Output | 1 neuron (logit) |

### 5.3 Data Split Configuration

| Split | Proportion | Purpose |
|---|---|---|
| Training | 70% | Partitioned across 5 FL clients |
| Validation | 15% | Centralized validation and hyperparameter monitoring |
| Test (held-out) | 15% | Never seen by any client; final unbiased evaluation only |

> [!IMPORTANT]
> The test set is **strictly isolated**. It is never distributed to any federated client and never used to inform any training or tuning decision. It is used only once — for final performance reporting.

### 5.4 Memory Footprint Estimate (Provisional — 16 GB RAM, CPU)

| Item | Approximate Size |
|---|---|
| Full dataset in RAM (2.2M × ~52 float32 features) | ~440 MB |
| Per-client partition (1/5 of training split, ~70%) | ~62 MB |
| MLP model parameters (`[52→128→64→32→1]`) | ~50 KB |
| 5 client model copies in memory | ~250 KB |
| PyTorch overhead + gradients per client | ~5–10 MB |
| **Total estimated peak RAM** | **~700 MB – 1.2 GB** |

This is well within the 15.69 GB available RAM.

---

## 6. Evaluation Metrics

### 6.1 Why Accuracy Alone is Insufficient

For intrusion detection, raw accuracy is a dangerously misleading metric because the dataset is **class-imbalanced** (~72.8% benign, ~27.2% malicious in Edge-IIoTset per published literature). A trivial model that predicts "Benign" for every sample would achieve **~72.8% accuracy** while detecting zero attacks.

For a security system, **the cost of false negatives vastly exceeds the cost of false positives**:
- A **false negative** (missed attack) means malicious traffic is let through undetected → real security breach
- A **false positive** (benign flagged as malicious) causes alert fatigue → manageable operational cost

We therefore prioritize **Recall**, **F1-score**, and **False Negative Rate** over raw accuracy.

### 6.2 Primary Evaluation Metrics

| Metric | Formula | Priority | Interpretation for IDS |
|---|---|---|---|
| **Accuracy** | $(TP + TN) / N$ | Low | Misleading with imbalance; reported for completeness |
| **Precision** | $TP / (TP + FP)$ | Medium | Low FP rate → fewer false alarms |
| **Recall (Sensitivity)** | $TP / (TP + FN)$ | **HIGH** | Fraction of real attacks detected — critical |
| **F1-Score** | $2 \cdot P \cdot R / (P + R)$ | **HIGH** | Balanced precision-recall; primary reporting metric |
| **ROC-AUC** | Area under ROC curve | High | Threshold-independent discriminative performance |
| **False Positive Rate (FPR)** | $FP / (FP + TN)$ | Medium | Fraction of normal traffic incorrectly flagged |
| **False Negative Rate (FNR)** | $FN / (FN + TP)$ | **HIGH** | Fraction of attacks missed — must be minimized |
| **Confusion Matrix** | TP, FP, TN, FN counts | High | Complete picture of classification outcomes |

### 6.3 Training Process Metrics

| Metric | Purpose |
|---|---|
| Training loss per round | Monitor FL convergence behaviour |
| Validation loss per round | Detect overfitting or divergence |
| Communication rounds to convergence | Measure FL efficiency |
| Total wall-clock training time | CPU feasibility assessment |
| Communication overhead (MB/round) | Quantify model transmission cost |
| Client participation rate | Confirm all 5 clients active each round |
| Per-client local loss | Detect non-IID divergence between clients |

### 6.4 Confusion Matrix Layout

```
                  Predicted
                  Benign    Malicious
Actual  Benign  [   TN    |    FP   ]
        Attack  [   FN    |    TP   ]
```

- **TN** — Correctly identified normal traffic
- **TP** — Correctly identified attacks (detected intrusions)
- **FP** — Normal traffic incorrectly flagged (false alarms)
- **FN** — Attacks missed by the model **(most critical failure mode)**

---

## 7. Experiment Comparison Matrix

> [!CAUTION]
> This matrix is a **planning template only**. All result cells are intentionally empty. Fabricating or estimating results before experiments run would constitute academic dishonesty. Results will be filled in during the execution phases.

### 7.1 Planned Experiments

| ID | Experiment | Description |
|---|---|---|
| E1 | Centralized Baseline | Single model trained on 100% of training data (no FL) |
| E2 | FL — IID | FedAvg with 5 clients, equal class distribution |
| E3 | FL — Non-IID (Dir α=0.5) | FedAvg with Dirichlet-partitioned clients |
| E4 | FL — Non-IID (Class-skewed) | FedAvg with attack-category-skewed clients |
| E5 | FL — Non-IID (Binary skew) | FedAvg with varied benign/malicious ratios |

### 7.2 Performance Comparison Table (Template)

| Metric | E1: Centralized | E2: FL IID | E3: FL Non-IID (Dir) | E4: FL Class-skew | E5: FL Binary-skew |
|---|---|---|---|---|---|
| Accuracy | — | — | — | — | — |
| Precision | — | — | — | — | — |
| Recall | — | — | — | — | — |
| F1-Score | — | — | — | — | — |
| ROC-AUC | — | — | — | — | — |
| FPR | — | — | — | — | — |
| FNR | — | — | — | — | — |
| Training Time | — | — | — | — | — |
| Comm. Overhead | N/A | — | — | — | — |
| FL Rounds to conv. | N/A | — | — | — | — |

### 7.3 Expected Research Outcomes (Hypotheses — Not Results)

The following are **hypotheses** to be tested, not claimed results:

1. **H1:** Centralized training (E1) will achieve the highest F1-score, serving as an unattainable upper bound for federated approaches.
2. **H2:** FL with IID data (E2) will closely approach centralized performance, demonstrating FL viability when data is homogeneous.
3. **H3:** FL with non-IID data (E3–E5) will exhibit lower convergence speed and potentially lower F1-score compared to E1 and E2.
4. **H4:** All FL experiments will achieve comparable or superior privacy protection compared to centralized training, since raw data never leaves clients.
5. **H5:** Increasing local epochs per round will improve communication efficiency but risk increasing client drift in non-IID settings.

---

## 8. Privacy and Security Model

### 8.1 What Remains Local (Never Transmitted)

| Data | Location | Transmitted? |
|---|---|---|
| Raw network traffic packets | Client partition files | ❌ **NEVER** |
| Packet payload content | Client local disk | ❌ **NEVER** |
| IP addresses and port numbers | Client local disk | ❌ **NEVER** |
| Client organization identity (beyond ID) | Client | ❌ Not required |
| Local dataset size `n_k` | Client | ✅ Sent as metadata |
| Local model weights after training | Client | ✅ Sent each round |

### 8.2 What is Exchanged

| Data | Direction | Format |
|---|---|---|
| Global model weights | Server → Client | `List[np.ndarray]` (float32) |
| Updated local weights | Client → Server | `List[np.ndarray]` (float32) |
| Local sample count | Client → Server | Integer scalar |
| Training metrics (optional) | Client → Server | Dict (loss, accuracy) |

### 8.3 Current Limitations and Acknowledged Risks

> [!WARNING]
> **Federated learning is not equivalent to privacy-preserving learning.** The following risks exist in the current CyberShield FL design:

| Risk | Description | Severity |
|---|---|---|
| **Gradient inversion attack** | An adversary observing model updates can reconstruct approximate training samples | High |
| **Membership inference** | An adversary can determine whether a specific sample was in a client's training set | Medium |
| **Model poisoning** | A malicious client can submit deliberately corrupted model updates to degrade the global model | High |
| **Data poisoning** | A client with tampered local data produces biased updates | Medium |
| **Server compromise** | A compromised central server can observe all client weight updates | Medium |
| **Communication interception** | Weight tensors in transit can be intercepted without transport encryption | Low (mitigated by gRPC TLS) |
| **Client collusion** | Multiple compromised clients coordinating poisoned submissions | High |

### 8.4 Scope of Current Implementation

The **Phase 1–3 implementation** provides:
- ✅ Data locality: raw traffic data never leaves clients
- ✅ Parameter-only communication
- ✅ Simulation-only: no real network exposure

The current implementation does **NOT** provide:
- ❌ Differential privacy (gradient noise injection)
- ❌ Secure aggregation (cryptographic protection of individual updates)
- ❌ Client authentication or update validation
- ❌ Anomaly detection for poisoned updates

---

## 9. Future Enhancements

These mechanisms are documented for future phases and are **not part of the current implementation scope**.

### 9.1 Differential Privacy (DP-FedAvg)

Add calibrated Gaussian or Laplace noise to client model updates before transmission, bounding the maximum privacy leakage per training round.

```
w_k_private = w_k + N(0, σ² · C²)
```

Where `C` is the gradient clipping threshold and `σ` is the noise multiplier. Flower provides `DPFedAvgFixed` and `DPFedAvgAdaptive` strategies for this purpose.

**Trade-off:** Privacy budget (ε, δ) decreases with more rounds; model utility degrades with higher noise.

### 9.2 Secure Aggregation (SecAgg)

Cryptographically ensure that the server can only observe the **aggregate** of client updates, not individual client contributions. Uses secret sharing and masking schemes.

Flower supports SecAgg via `flwr.server.strategy.SecAggPlusStrategy` (experimental).

### 9.3 FedProx (Proximal Term Regularization)

Add a proximal term to each client's local loss function to penalize excessive deviation from the global model:

$$\min_{w_k} \mathcal{L}(w_k; D_k) + \frac{\mu}{2} \|w_k - w_{\text{global}}\|^2$$

FedProx is particularly beneficial for non-IID settings where aggressive local optimization causes client drift. Available as `flwr.server.strategy.FedProx`.

### 9.4 Byzantine-Robust Aggregation

Replace FedAvg with aggregation strategies resistant to malicious updates:

| Strategy | Mechanism | Available in Flower |
|---|---|---|
| Krum | Select update closest to its neighbors | ✅ `flwr.server.strategy.Krum` |
| Bulyan | Geometric median-based | ✅ `flwr.server.strategy.Bulyan` |
| FedMedian | Coordinate-wise median | ✅ `flwr.server.strategy.FedMedian` |
| FedTrimmedAvg | Trim extreme updates before averaging | ✅ `flwr.server.strategy.FedTrimmedAvg` |

### 9.5 Personalized Federated Learning

Allow clients to maintain a personalized local model that adapts the global model to their specific network environment, improving performance on heterogeneous non-IID data.

---

*Document version: Phase 0C design spec — 2026-11-23*  
*All experiment results cells are intentionally empty until execution phases are complete.*
