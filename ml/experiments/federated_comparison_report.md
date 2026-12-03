# CyberShield FL – Centralized vs. Federated (IID & Non-IID) Comparison Report

**Execution Timestamp (UTC)**: `2026-12-03T03:17:42Z`  
**Evaluation Dataset**: `ml/data/processed/test.pt` (`340,231` isolated samples, threshold = `0.5`)  
**Model**: `MLPClassifier` (`48 -> 256 -> 128 -> 64 -> 1`, `54,657` parameters)

---

## 1. Master Test Performance Comparison

| Model | Accuracy | Precision (Mal) | Recall (Mal) | F1 (Mal) | ROC-AUC | PR-AUC | Test Loss | Duration (s) | Steps Completed |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Centralized Baseline MLP** | 0.9052 | 0.9066 | 0.7290 | 0.8082 | 0.9312 | 0.8844 | 0.6475 | 763.52 | 12 epochs (best=7) |
| **Federated IID + FedAvg** | 0.8787 | 0.7867 | 0.7646 | 0.7755 | 0.9297 | 0.8811 | 0.5734 | 538.95 | 10 rounds (best=10) |
| **Federated Non-IID + FedAvg** | 0.9009 | 0.9077 | 0.7105 | 0.7971 | 0.9296 | 0.8831 | 0.5052 | 574.50 | 9 rounds (best=5) |

## 2. Confusion Matrices (`test.pt`)

### Centralized Baseline MLP
- **TN**: `240,017` | **FP**: `6,998` | **FN**: `25,257` | **TP**: `67,959`
### Federated IID + FedAvg
- **TN**: `227,690` | **FP**: `19,325` | **FN**: `21,946` | **TP**: `71,270`
### Federated Non-IID + FedAvg
- **TN**: `240,284` | **FP**: `6,731` | **FN**: `26,990` | **TP**: `66,226`

## 3. Client Data-Size & FedAvg Weight Distribution

| Client | IID Samples | IID Weight | Non-IID Samples | Non-IID Weight | Non-IID Benign % |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `client_1` | 309,670 | 0.2000 | 824,662 | 0.5326 | 89.02% |
| `client_2` | 309,672 | 0.2000 | 136,072 | 0.0879 | 53.94% |
| `client_3` | 309,671 | 0.2000 | 112,138 | 0.0724 | 22.79% |
| `client_4` | 309,672 | 0.2000 | 148,330 | 0.0958 | 37.83% |
| `client_5` | 309,672 | 0.2000 | 327,155 | 0.2113 | 72.84% |

## 4. Per-Round Validation Performance

### Experiment A — IID Federated Learning

| Round | Train Loss (Weighted) | Val Loss | Val Acc | Val Precision | Val Recall | Val F1 | Val ROC-AUC | Val PR-AUC |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 0 | — | 1.0162 | 0.7294 | 0.0000 | 0.0000 | 0.0000 | 0.3476 | 0.2343 |
| 1 | 0.4821 | 0.4183 | 0.9138 | 0.9805 | 0.6953 | 0.8136 | 0.9320 | 0.8912 |
| 2 | 0.4201 | 0.4079 | 0.9156 | 0.9875 | 0.6970 | 0.8172 | 0.9337 | 0.8902 |
| 3 | 0.4142 | 0.4053 | 0.9162 | 0.9900 | 0.6976 | 0.8184 | 0.9341 | 0.8908 |
| 4 | 0.4115 | 0.4032 | 0.9165 | 0.9888 | 0.6993 | 0.8192 | 0.9343 | 0.8950 |
| 5 | 0.4100 | 0.4034 | 0.9158 | 0.9851 | 0.6995 | 0.8181 | 0.9341 | 0.8946 |
| 6 | 0.4085 | 0.4014 | 0.9168 | 0.9907 | 0.6992 | 0.8198 | 0.9344 | 0.8942 |
| 7 | 0.4076 | 0.4011 | 0.9041 | 0.8960 | 0.7305 | 0.8048 | 0.9345 | 0.8943 |
| 8 | 0.4066 | 0.4000 | 0.8939 | 0.8364 | 0.7556 | 0.7939 | 0.9348 | 0.8944 |
| 9 | 0.4060 | 0.4004 | 0.9163 | 0.9876 | 0.6996 | 0.8190 | 0.9348 | 0.8943 |
| 10 | 0.4056 | 0.3994 | 0.8938 | 0.8363 | 0.7556 | 0.7939 | 0.9353 | 0.8950 |

### Experiment B — Non-IID Federated Learning (Dirichlet α = 0.5)

| Round | Train Loss (Weighted) | Val Loss | Val Acc | Val Precision | Val Recall | Val F1 | Val ROC-AUC | Val PR-AUC |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 0 | — | 1.0162 | 0.7294 | 0.0000 | 0.0000 | 0.0000 | 0.3476 | 0.2343 |
| 1 | 0.4410 | 0.4356 | 0.9146 | 0.9916 | 0.6904 | 0.8141 | 0.9301 | 0.8894 |
| 2 | 0.3829 | 0.4133 | 0.9155 | 0.9845 | 0.6986 | 0.8172 | 0.9333 | 0.8935 |
| 3 | 0.3713 | 0.4133 | 0.9165 | 0.9925 | 0.6967 | 0.8187 | 0.9340 | 0.8946 |
| 4 | 0.3683 | 0.4132 | 0.9162 | 0.9883 | 0.6986 | 0.8186 | 0.9339 | 0.8945 |
| 5 | 0.3620 | 0.4100 | 0.9162 | 0.9879 | 0.6989 | 0.8186 | 0.9347 | 0.8960 |
| 6 | 0.3575 | 0.4112 | 0.9167 | 0.9904 | 0.6990 | 0.8196 | 0.9347 | 0.8962 |
| 7 | 0.3542 | 0.4108 | 0.9166 | 0.9893 | 0.6993 | 0.8194 | 0.9347 | 0.8961 |
| 8 | 0.3499 | 0.4133 | 0.9170 | 0.9917 | 0.6992 | 0.8202 | 0.9349 | 0.8966 |
| 9 | 0.3472 | 0.4139 | 0.9169 | 0.9908 | 0.6993 | 0.8199 | 0.9343 | 0.8955 |

## 5. IID vs. Non-IID Performance Analysis & Limitations

- **IID FedAvg vs. Centralized Baseline**: Δ Accuracy = `-0.0265`, Δ Malicious F1 = `-0.0327`, Δ ROC-AUC = `-0.0015`.
- **Non-IID (α=0.5) vs. IID FedAvg**: Δ Accuracy = `+0.0222`, Δ Malicious F1 = `+0.0216`, Δ ROC-AUC = `-0.0002`.
- **BatchNorm Handling**: All `float32` weights, biases, and BatchNorm `running_mean`/`running_var` buffers (20 tensors) are aggregated using sample-count-weighted FedAvg, while `int64` `num_batches_tracked` counters are excluded from parameter averaging to prevent integer truncation/corruption.

## 6. Privacy and Security Limitations

- Raw network traffic records remain strictly on client partitions and are never uploaded.
- Ordinary FedAvg transmits raw model parameter updates (weights, biases, BatchNorm running stats) to the server.
- Transmitted parameter updates can still leak information via gradient inversion or membership inference.
- Differential privacy (DP-SGD / Gaussian mechanism) is NOT yet implemented in Phase 3.
- Secure aggregation (cryptographic masking of updates) is NOT yet implemented in Phase 3.
- Poisoning-resistant / Byzantine-robust aggregation (Krum, Trimmed Mean, Median) is NOT yet implemented in Phase 3.
