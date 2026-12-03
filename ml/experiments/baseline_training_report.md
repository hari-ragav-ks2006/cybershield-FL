# CyberShield FL – Centralized Baseline MLP Training Report (Phase 2)

**Execution Timestamp (UTC)**: `2026-12-03T02:47:03Z`  
**Experiment**: `baseline_mlp_binary_ids`  
**Device**: `cpu` | **Seed**: `42`

---

## 1. Model Architecture & Parameter Count

- **Class**: `MLPClassifier`
- **Topology**: `48 -> 256 -> 128 -> 64 -> 1`
- **Activation**: `relu` | **BatchNorm1d**: `True` | **Dropout**: `0.2`
- **Total Parameters**: `54,657` (`54,657` trainable)

## 2. Training Configuration

- **Optimizer**: `Adam` (`lr = 0.001`)
- **Loss**: `BCEWithLogitsLoss(pos_weight=2.678935)` (computed strictly from training labels: `1,127,486 / 420,871`)
- **Batch Size**: `2,048` | **Max Epochs**: `30` | **Early Stopping Patience**: `5` (monitor=`val_loss`)

## 3. Training Progress Summary

- **Epochs Completed**: `12`
- **Best Epoch**: `7` | **Best Validation Loss**: `0.391168`
- **Total Training Duration**: `763.52s`
- **Saved Best Checkpoint**: `ml\models\checkpoints\baseline_best.pt`

### Epoch History

| Epoch | Train Loss | Val Loss | Val Acc | Val Precision | Val Recall | Val F1 | Val ROC-AUC | Val PR-AUC | Time (s) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 0.428631 | 0.404079 | 0.9164 | 0.9886 | 0.6993 | 0.8192 | 0.9340 | 0.8946 | 158.29 |
| 2 | 0.408137 | 0.401480 | 0.9164 | 0.9882 | 0.6993 | 0.8190 | 0.9349 | 0.8957 | 27.90 |
| 3 | 0.405121 | 0.399805 | 0.9172 | 0.9926 | 0.6992 | 0.8204 | 0.9349 | 0.8959 | 44.69 |
| 4 | 0.403451 | 0.396835 | 0.9083 | 0.9176 | 0.7263 | 0.8108 | 0.9355 | 0.8973 | 40.71 |
| 5 | 0.402055 | 0.396738 | 0.9204 | 0.9939 | 0.7104 | 0.8286 | 0.9363 | 0.8993 | 46.00 |
| 6 | 0.400912 | 0.397704 | 0.8946 | 0.8370 | 0.7580 | 0.7955 | 0.9356 | 0.8971 | 51.84 |
| 7 | 0.399229 | 0.391168 | 0.9207 | 0.9847 | 0.7182 | 0.8306 | 0.9372 | 0.9007 | 51.05 |
| 8 | 0.398769 | 0.393935 | 0.9146 | 0.9527 | 0.7202 | 0.8203 | 0.9363 | 0.8989 | 57.91 |
| 9 | 0.397101 | 0.391511 | 0.9167 | 0.9622 | 0.7207 | 0.8241 | 0.9365 | 0.8997 | 115.82 |
| 10 | 0.395344 | 0.554012 | 0.8167 | 0.6241 | 0.8115 | 0.7056 | 0.9231 | 0.8792 | 62.42 |
| 11 | 0.394185 | 0.398004 | 0.8764 | 0.7606 | 0.7931 | 0.7765 | 0.9353 | 0.8968 | 54.29 |
| 12 | 0.393540 | 0.471423 | 0.8574 | 0.7082 | 0.8045 | 0.7533 | 0.9324 | 0.8921 | 52.52 |

## 4. Final Isolated Central Test Evaluation

- **Evaluated Checkpoint**: `ml\models\checkpoints\baseline_best.pt` (Epoch `7`)
- **Test Dataset**: `ml\data\processed\test.pt` (`340,231` samples, threshold = `0.5`)
- **Test Loss**: `0.647464`

| Metric | Value |
| :--- | :---: |
| **Accuracy** | `0.9052` |
| **Malicious Precision (Class 1)** | `0.9066` |
| **Malicious Recall (Class 1)** | `0.7290` |
| **Malicious F1-Score (Class 1)** | `0.8082` |
| **ROC-AUC** | `0.9312` |
| **PR-AUC (Average Precision)** | `0.8844` |
| Benign Precision (Class 0) | `0.9048` |
| Benign Recall / Specificity (Class 0) | `0.9717` |
| Benign F1-Score (Class 0) | `0.9370` |

### Confusion Matrix (`test.pt`)

| Actual \ Predicted | Predicted Benign (0) | Predicted Malicious (1) |
| :--- | :---: | :---: |
| **Actual Benign (0)** | **TN = 240,017** | FP = 6,998 |
| **Actual Malicious (1)** | FN = 25,257 | **TP = 67,959** |
