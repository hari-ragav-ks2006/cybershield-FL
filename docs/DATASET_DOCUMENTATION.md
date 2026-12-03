# Edge-IIoTset: Dataset Documentation & Preparation Blueprint

## 1. Dataset Overview

**Edge-IIoTset** is a comprehensive, realistic cybersecurity dataset specifically designed for evaluating Machine Learning (ML) and Deep Learning (DL) based Intrusion Detection Systems (IDS) in IoT and Industrial IoT (IIoT) environments.

- **Official IEEE DataPort Reference**: [https://ieee-dataport.org/8939](https://ieee-dataport.org/8939)
- **Primary Research Paper**: 
  > M. A. Ferrag, O. Friha, D. Hamouda, L. Maglaras, and M. Janicke, *"Edge-IIoTset: A New Comprehensive Realistic Cyber Security Dataset of IoT and IIoT Applications for Centralized and Federated Learning"*, **IEEE Access**, vol. 10, pp. 40281-40306, 2022.  
  > DOI: [10.1109/ACCESS.2022.3165809](https://doi.org/10.1109/ACCESS.2022.3165809)
- **Official Author Kaggle Mirror**: [https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot](https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot)

---

## 2. Testbed Architecture & Traffic Generation

The dataset was generated using a custom multi-tier testbed comprising 7 architectural layers:
1. **Cloud Computing**: Cloud servers running big data processing and analytics.
2. **Network Functions Virtualization (NFV)**: Virtualized firewalls and software routers.
3. **Blockchain Layer**: Distributed ledger validation across nodes.
4. **Fog Computing**: Aggregation and caching gateways.
5. **Software-Defined Networking (SDN)**: Ryu SDN controllers dynamically orchestrating traffic.
6. **Edge Computing**: Industrial edge servers, Raspberry Pi, and compute gateways.
7. **Perception Layer (IoT/IIoT)**: More than 10 types of physical and digital sensors (temperature, humidity, flame, heart rate, soil moisture, ultrasonic distance) using protocols such as MQTT, Modbus, HTTP, TCP, UDP, and DNS.

---

## 3. Verified Dataset Specifications (Live Inspection - Phase 1A)

The official curated machine learning file was verified and inspected directly:

- **Target File**: `DNN-EdgeIIoT-dataset.csv`
- **Location**: `ml/data/raw/DNN-EdgeIIoT-dataset.csv`
- **File Size**: **1.13 GB** (`1,217,413,981 bytes`)
- **Total Records (Rows)**: Exactly **2,219,201 rows** (excluding header line).
- **Total Columns**: Exactly **63 columns** (61 extracted features + 2 target annotation columns).
- **Format**: Comma-Separated Values (`.csv`), UTF-8 encoded.
- **Verification Status**: Verified directly via `ml/preprocessing/feature_analysis.py` with memory-safe chunked streaming.

---

## 4. Ground-Truth Target Distributions (Verified Live Data)

The dataset provides dual-level ground truth annotations:

### 4.1 Binary Classification (`Attack_label`) – Primary Target
- `0`: **Benign** (Normal regular network traffic) – **1,615,643 records (72.80%)**
- `1`: **Attack** (Malicious cyberattack activity) – **603,558 records (27.20%)**
- **Imbalance Ratio**: **2.68 : 1** in favor of benign traffic.

### 4.2 Multi-Class Classification (`Attack_type`)
Contains exactly **15 distinct classes** verified from the live file:

| Threat Category | Specific Attack Type (`Attack_type`) | Record Count | Percentage | Class Type |
| :--- | :--- | :--- | :--- | :--- |
| **Normal** | `Normal` | 1,615,643 | 72.80% | Benign Baseline |
| **DoS / DDoS Floods** | `DDoS_UDP` | 121,568 | 5.48% | Cyberattack |
| | `DDoS_ICMP` | 116,436 | 5.25% | Cyberattack |
| | `DDoS_TCP` | 50,062 | 2.26% | Cyberattack |
| | `DDoS_HTTP` | 49,911 | 2.25% | Cyberattack |
| **Information Gathering**| `Vulnerability_scanner` | 50,110 | 2.26% | Cyberattack |
| | `Port_Scanning` | 22,564 | 1.02% | Cyberattack |
| | `Fingerprinting` | 1,001 | 0.05% | Cyberattack |
| **Injection Attacks** | `SQL_injection` | 51,203 | 2.31% | Cyberattack |
| | `Uploading` | 37,634 | 1.70% | Cyberattack |
| | `XSS` | 15,915 | 0.72% | Cyberattack |
| **Malware** | `Password` (Brute-force) | 50,153 | 2.26% | Cyberattack |
| | `Backdoor` | 24,862 | 1.12% | Cyberattack |
| | `Ransomware` | 10,925 | 0.49% | Cyberattack |
| **Man-in-the-Middle** | `MITM` | 1,214 | 0.05% | Cyberattack |

> [!IMPORTANT]
> **Key Differences from Published Literature Estimates**:
> 1. `SlowITe` is **not present** in the curated `DNN-EdgeIIoT-dataset.csv`.
> 2. The class name is `Fingerprinting` (1,001 records), not `OS_Fingerprinting`.
> 3. `Uploading` has **37,634 records** (paper estimated 19,880).
> 4. `Port_Scanning` has **22,564 records** (paper estimated 20,050).
> 5. `Ransomware` has **10,925 records** (paper estimated 9,691).

---

## 5. Feature Taxonomy & Data Quality Findings

Of the 61 features:
- **42 Features** are purely numerical (integer and floating-point).
- **19 Features** contain string/object data or mixed data types.

### 5.1 Data Quality Highlights
- **Missing (`NaN`) Values**: **0 missing cells** across all 2,219,201 rows. Non-matching protocol packets were encoded as `0.0` or `'0'` during feature extraction.
- **Infinite (`inf` / `-inf`) Values**: **0 infinite values** detected.
- **Exact Full-Row Duplicates**: **815 records** (0.04% of total dataset).
- **Duplicates Excluding `frame.time`**: **187,345 records** (8.44% of total dataset).
  - *Implication*: Multiple packets in the testbed have identical network flow vectors differing only by high-resolution timestamp.

### 5.2 Zero-Variance Constant Features (4 Columns)
The following columns contain exactly one value (`0.0`) across all 2,219,201 rows and must be dropped:
1. `icmp.unused`
2. `http.tls_port`
3. `dns.qry.type`
4. `mqtt.msg_decoded_as`

### 5.3 Extraction Artifacts and Mixed Types Discovered
1. **`tcp.srcport` Hostname Leakage**: Contains machine hostnames (`DESKTOP-UHF0SF2`, `DESKTOP-UHF0SF2.local`) alongside port numbers, leaking testbed workstation names.
2. **`dns.qry.name.len` Column Misalignment**: Contains domain strings (e.g., `'0.debian.pool.ntp.org'`) instead of integer lengths.
3. **`dns.qry.qu` Shift**: Contains domain name length integers (e.g., `21.0` for `len('0.debian.pool.ntp.org')`).

---

## 6. Critical Data Leakage & Feature Selection Analysis

A widespread flaw in published network intrusion detection research is **feature data leakage**. In Edge-IIoTset, 9 columns represent testbed-specific infrastructure, virtual machines, or temporal sequences:

| Column Name | Leakage Risk & Architectural Reason for Strict Removal |
| :--- | :--- |
| `frame.time` | **Temporal Memorization**: Timestamps cause the model to memorize the chronological order of experimental test runs rather than learning structural traffic distributions. |
| `ip.src_host` | **Host IP Memorization**: Source IPs map directly to fixed attacker virtual machines in the testbed. A model using this column simply memorizes IP addresses. |
| `ip.dst_host` | **Target Server Memorization**: Destination IPs identify internal testbed servers and cloud gateways. In production, unseen networks have entirely different IP subnets. |
| `tcp.srcport` | **Ephemeral Port Noise & Hostname Leakage**: TCP source ports are dynamically allocated by operating systems (ephemeral range) and also leak testbed hostnames (`DESKTOP-UHF0SF2`). |
| `tcp.dstport` | **Service Port Bias**: While certain well-known ports exist (80, 443), in the testbed they correlate artificially with specific scripted attack scenarios. |
| `arp.src.proto_ipv4` | **Local ARP Subnet Mapping**: Binds predictions to the local private testbed subnet. |
| `arp.dst.proto_ipv4` | **Local ARP Subnet Mapping**: Binds predictions to the local private testbed subnet. |
| `http.request.full_uri` | **Testbed Hostname Memorization**: Contains internal testbed URLs and machine identifiers. |
| `tcp.payload` | **High-Cardinality Unstructured Strings**: Prone to memory saturation and severe overfitting. |

---

## 7. Dataset Preparation & Partitioning Blueprint (Executed in Phase 1B)

```text
                                  Raw Edge-IIoTset
                        (ml/data/raw/DNN-EdgeIIoT-dataset.csv)
                               (2,219,201 rows, 63 cols)
                                         │
                                         ▼
                         ┌───────────────────────────────┐
                         │   Data Cleaning & Filtering   │
                         │ - Exclude 4 constant columns  │
                         │ - Exclude 6 temporal/ID leaks │
                         │ - Exclude 3 suspicious cols   │
                         │ - Exclude 6 corrupted DNS     │
                         │ - Exclude 5 raw text/hex cols │
                         │ Retained: 37 features         │
                         │ (32 numerical, 5 categorical) │
                         │ Normalize '0'/'0.0' -> 'None' │
                         └───────────────────────────────┘
                                         │
                                         ▼
                         ┌───────────────────────────────┐
                         │ 3-Stratum Group-Aware Split + │
                         │ Float32 Final Vector Reconcil.│
                         │ Group by: 48-dim model tensor │
                         │ Strata: pure_0, pure_1, mixed │
                         │ 0 Transformed Overlap Splits  │
                         └───────────────────────────────┘
                                         │
                     ┌───────────────────┼───────────────────┐
                     ▼                   ▼                   ▼
            [Central Train Split]   [Validation Split]  [Central Test Split]
            (ml/data/processed/     (ml/data/processed/ (ml/data/processed/
                 train.pt)               val.pt)             test.pt)
            1,548,357 rows (69.8%)  330,613 rows (14.9%) 340,231 rows (15.3%)
                     │
                     ▼
         ┌───────────────────────┐
         │ Transformers Fitted   │
         │ Strictly on Train:    │
         │ - StandardScaler (32) │
         │ - OneHotEncoder (16)  │
         │   min_freq=10,        │
         │   infrequent_if_exist │
         │ Final Dim = 48        │
         └───────────────────────┘
                     │
                     ▼
         [Next Phase 1C: 5-Client Partitioning]
```

### Partitioning Rules Implemented:
1. **Fit Only on Train**: `StandardScaler` (32 numericals) and `OneHotEncoder` (5 categoricals across 100% of training rows with `min_frequency=10`, `handle_unknown="infrequent_if_exist"`) were fitted strictly on the initial training split ($1,548,250$ samples) to prevent data snooping into validation or test data.
2. **Format-Leakage Remediation**: Raw `'0'` (benign) vs `'0.0'` (malicious) discrepancies in `mqtt.conack.flags`, `mqtt.protoname`, and `mqtt.topic` were normalized to `'None'` so the model cannot cheat on CSV serialization formatting.
3. **Central Test Isolation & Zero Float32 Overlap**: Any final `float32` model vector colliding due to `float32` scaling quantization or OHE bucketing was atomically reconciled into Train (`train∩val = 0`, `train∩test = 0`, `val∩test = 0`). The test dataset ($340,231$ samples, $15.33\%$) is held out permanently with **0 overlapping vectors** against train or val.
4. **Class Balance Preserved**:
   - Train: Benign = 72.82%, Malicious = 27.18% (Ratio 2.68:1)
   - Val: Benign = 72.94%, Malicious = 27.06% (Ratio 2.70:1)
   - Test: Benign = 72.60%, Malicious = 27.40% (Ratio 2.65:1)
5. **Final Model Input Dimension**: **48 features** (32 standardized numerical + 16 one-hot encoded categorical).

---

## 8. Saved Preprocessing Artifacts Manifest

| Artifact File | Path | Description |
| :--- | :--- | :--- |
| `train.pt` | `ml/data/processed/train.pt` | PyTorch dict: `X` (1548357, 48), `y` (1548357, 1), `attack_type` list |
| `val.pt` | `ml/data/processed/val.pt` | PyTorch dict: `X` (330613, 48), `y` (330613, 1), `attack_type` list |
| `test.pt` | `ml/data/processed/test.pt` | PyTorch dict: `X` (340231, 48), `y` (340231, 1), `attack_type` list |
| `scaler.joblib` | `ml/preprocessing/artifacts/scaler.joblib` | Fitted `StandardScaler` (32 numerical features, `n_samples_seen_ = 1548250`) |
| `encoder.joblib` | `ml/preprocessing/artifacts/encoder.joblib` | Fitted `OneHotEncoder` (5 categoricals -> 16 one-hot columns) |
| `preprocessor.joblib`| `ml/preprocessing/artifacts/preprocessor.joblib` | Fitted `CyberShieldPreprocessor` pipeline with `.transform()` inference API |
| `feature_names.json` | `ml/preprocessing/artifacts/feature_names.json` | Complete ordered list of 48 final feature names |
| `processed_metadata.json` | `ml/data/processed/processed_metadata.json` | Machine-readable manifest of feature exclusions, duplicate audit & split sizes |

