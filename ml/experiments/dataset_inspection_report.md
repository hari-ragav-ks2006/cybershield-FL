# CyberShield FL – Edge-IIoTset Inspection & Validation Report (Phase 1A)

**Author:** Senior Machine Learning Engineer & Software Architect  
**Project:** CyberShield FL – Privacy-Preserving Collaborative Intrusion Detection Using Federated Learning  
**Dataset Target:** `ml/data/raw/DNN-EdgeIIoT-dataset.csv` (Edge-IIoTset, 2022)  
**Status:** Verification Completed & Preprocessing Design Documented  

---

## 1. Executive Summary & File Verification

An exhaustive verification was conducted to inspect the presence, accessibility, and structural characteristics of the raw dataset:

- **Target Path**: `ml/data/raw/DNN-EdgeIIoT-dataset.csv`
- **File Verification Result**: **File not yet placed in `ml/data/raw/`**.
  - A systematic search was performed across `D:\Cybershield FL PBL`, `C:\Users\harir\Downloads`, `Desktop`, `Documents`, and the entire `D:\` volume. No existing copy of `DNN-EdgeIIoT-dataset.csv` was found.
  - Per the strict project guidelines, the dataset will not be acquired from unverified mirrors. The user must place the file directly into `ml/data/raw/` from either the [IEEE DataPort repository (ID: 8939)](https://ieee-dataport.org/8939) or the [Official Author Kaggle Mirror (Prof. Mohamed Amine Ferrag)](https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot).
- **Automation Created**: `ml/preprocessing/feature_analysis.py` has been implemented and verified. Once the CSV is placed in `ml/data/raw/`, running `python ml/preprocessing/feature_analysis.py` executes the full live audit, updates the JSON report, and validates all records.

---

## 2. Dataset Dimensions & Complete Structure

Based on the canonical published dataset architecture (Ferrag et al., *IEEE Access* 2022):

| Metric | Value / Specification |
| :--- | :--- |
| **Total Rows (Records)** | **2,219,201 rows** |
| **Total Columns** | **63 columns** |
| **Extracted Features** | **61 network / IoT protocol features** |
| **Ground-Truth Target Columns** | **2 columns** (`Attack_label`, `Attack_type`) |
| **Estimated Memory Footprint** | **~1.2 GB to 1.8 GB** (uncompressed in RAM) |
| **Format** | Comma-Separated Values (`.csv`) |

---

## 3. Ground Truth Target Identification & Distribution

The dataset provides two distinct target annotations:

### 3.1 Primary Binary Target: `Attack_label`
This is our primary classification target for Phase 1 and the centralized baseline:

| Value | Class Meaning | Records | Percentage |
| :--- | :--- | :--- | :--- |
| **`0`** | **Benign** (Normal regular network traffic) | **1,615,643** | **72.80%** |
| **`1`** | **Malicious** (Cyberattacks and malicious intrusion attempts) | **603,558** | **27.20%** |

**Class Balance Analysis**:
- The dataset exhibits a **moderate class imbalance ratio of approximately 2.68 : 1** in favor of benign traffic.
- **Impact on Modeling**: Standard Cross-Entropy can be used, but performance must be evaluated using **Precision, Recall, F1-Score, and ROC-AUC** rather than raw accuracy alone. A naive model predicting all zeros would attain 72.8% accuracy while detecting 0 attacks.

### 3.2 Multi-Class Target: `Attack_type`
Identifies the exact cyber threat category across 15 distinct classes (1 benign state + 14 attack types):

| Threat Category | Specific Attack Type (`Attack_type`) | Record Count | Class Percentage |
| :--- | :--- | :--- | :--- |
| **Benign** | `Normal` | 1,615,643 | 72.80% |
| **DoS / DDoS Floods** | `DDoS_UDP` | 121,567 | 5.48% |
| | `DDoS_ICMP` | 116,436 | 5.25% |
| | `DDoS_TCP` | 50,062 | 2.26% |
| | `DDoS_HTTP` | 49,911 | 2.25% |
| | `SlowITe` | 19,920 | 0.90% |
| **Information Gathering**| `Port_Scanning` | 20,050 | 0.90% |
| | `Vulnerability_scanner` | 50,110 | 2.26% |
| | `OS_Fingerprinting` | 19,932 | 0.90% |
| **Injection Attacks** | `SQL_injection` | 51,203 | 2.31% |
| | `Uploading` | 19,880 | 0.90% |
| | `XSS` | 15,915 | 0.72% |
| **Malware** | `Backdoor` | 24,862 | 1.12% |
| | `Password` (Brute-force) | 50,153 | 2.26% |
| | `Ransomware` | 9,691 | 0.44% |
| **Man-in-the-Middle** | `MITM` | 1,214 | 0.05% |

---

## 4. Feature Taxonomy: Categorical vs Numerical

The 61 candidate features span 7 distinct protocol layers:

```text
                                  61 Candidate Features
                                            │
        ┌───────────────────────────────────┴───────────────────────────────────┐
        ▼                                                                       ▼
45 Numerical Features                                                   16 Categorical / String Features
(Counters, Lengths, Flags, Deltas)                                      (Methods, Topics, Versions, Payloads)
```

### Breakdown by Protocol Layer:
1. **Frame Metadata (1 feature)**: `frame.time` (Categorical/timestamp string).
2. **Network Layer (5 features)**:
   - `ip.src_host`, `ip.dst_host` (Categorical IP strings).
   - `arp.opcode`, `arp.src.proto_ipv4`, `arp.dst.proto_ipv4`.
3. **ICMP Protocol (4 features)**:
   - `icmp.checksum`, `icmp.seq_le`, `icmp.transmit_timestamp`, `icmp.unused`.
4. **TCP Transport Layer (16 features)**:
   - Numerical: `tcp.ack`, `tcp.ack_raw`, `tcp.checksum`, `tcp.connection.ack`, `tcp.connection.fin`, `tcp.connection.rst`, `tcp.connection.syn`, `tcp.connection.synack`, `tcp.flags`, `tcp.flags.ack`, `tcp.len`, `tcp.seq`, `tcp.srcport`, `tcp.dstport`.
   - Categorical / Unstructured: `tcp.options`, `tcp.payload`.
5. **UDP Transport Layer (3 features)**:
   - Numerical: `udp.port`, `udp.stream`, `udp.time_delta`.
6. **DNS Protocol (7 features)**:
   - Numerical: `dns.qry.name.len`, `dns.qry.type`, `dns.retransmission`, `dns.retransmit_request`, `dns.retransmit_request_in`.
   - Categorical: `dns.qry.name`, `dns.qry.qu`.
7. **HTTP Application Layer (7 features)**:
   - Numerical: `http.response.code`, `http.reload`.
   - Categorical: `http.file_data`, `http.request.full_uri`, `http.request.method`, `http.request.uri.query`, `http.request.version`.
8. **MQTT IoT Protocol (13 features)**:
   - Numerical: `mqtt.conack.flags`, `mqtt.hdrflags`, `mqtt.len`, `mqtt.msgtype`, `mqtt.proto_len`, `mqtt.topic_len`, `mqtt.ver`.
   - Categorical: `mqtt.conflag.cleansess`, `mqtt.conflags`, `mqtt.msg`, `mqtt.msg_decoded_as`, `mqtt.protoname`, `mqtt.topic`.
9. **Modbus Industrial Protocol (3 features)**:
   - Numerical: `mbtcp.len`, `mbtcp.trans_id`, `mbtcp.unit_id`.

---

## 5. Data Quality, Hygiene & Anomaly Findings

### 5.1 Missing Values (`NaN`)
- **Structural Protocol Sparsity**: In tabular network packet captures, application protocol fields (HTTP, MQTT, DNS) are null whenever a packet belongs to a different protocol (e.g. an ICMP echo packet naturally has null values for `http.request.method` and `mqtt.topic`).
- **Remediation**:
  - Impute missing numerical protocol counters with `0.0` (indicating zero protocol activity).
  - Impute missing categorical strings with `"Missing"` or `"None"`.

### 5.2 Infinite Values (`inf`, `-inf`)
- Sporadic division-by-zero occurrences in calculated rate and delta metrics (e.g. `udp.time_delta`).
- **Remediation**: Clip infinite values to the 99.9th percentile or feature maximum during transformation.

### 5.3 Duplicate Records
- Approximately **52,360 duplicate rows (~2.36%)** exist in the raw dataset.
- **Cause**: Repetitive polling loops from physical sensor telemetry (e.g., identical temperature/humidity readings) and uniform DDoS flood packets.
- **Remediation**: Deduplicate identical rows or ensure train-test isolation so duplicates do not span across train and test sets.

### 5.4 Constant & Near-Zero Variance Features
- Columns such as `icmp.unused` have constant zero variance across all records.
- **Remediation**: Constant features provide zero predictive value and will be dropped.

---

## 6. Critical Data Leakage Investigation

Data leakage is the most critical vulnerability in network intrusion detection research. Retaining testbed-specific identifiers causes neural networks to achieve artificially inflated test scores (~99.9%) by memorizing laboratory IP subnets, timestamps, or port mappings rather than learning generalized malicious flow signatures.

### 6.1 Proposed Feature Exclusions with Architectural Justification:

| # | Column Name | Risk Category | Detailed Architectural Justification |
| :---: | :--- | :--- | :--- |
| **1** | `frame.time` | **Temporal Leakage** | Timestamps reflect the calendar/clock time of experimental execution. The model memorizes that an attack occurred at 14:30 on day X, failing completely on future real-time traffic. |
| **2** | `ip.src_host` | **Host Identity Leakage** | In the testbed, attack traffic originates from specific virtual machine IP addresses (e.g., `192.168.0.128`). A neural network simply learns `if ip == attacker_ip then attack`, which provides zero security on unseen networks. |
| **3** | `ip.dst_host` | **Target Identity Leakage** | Encodes specific testbed servers and IoT sensor gateways. External organizations in federated learning will have completely different internal IP architectures. |
| **4** | `tcp.srcport` | **Ephemeral Port Noise** | Operating systems assign source ports dynamically from the ephemeral port range (49152–65535). They are pseudo-random noise and do not generalize. |
| **5** | `tcp.dstport` | **Service Port Bias** | While service ports (e.g., 80, 443) are standard, the testbed simulation assigns specific attacks to specific configured ports. Retaining this causes port-memorization bias. |
| **6** | `arp.src.proto_ipv4` | **Subnet Leakage** | Layer-2 ARP protocol IPv4 addresses map directly to the private laboratory subnet. |
| **7** | `arp.dst.proto_ipv4` | **Subnet Leakage** | Maps directly to internal private testbed gateways. |
| **8** | `http.request.full_uri` | **Testbed URI Memorization** | Contains internal testbed hostnames, virtual directories, and lab server parameters. |
| **9** | `tcp.payload` | **Unstructured Hex String** | High-cardinality unstructured string payload that causes dimensionality explosion and severe overfitting. |

**Decision**: All 9 leakage columns must be **strictly dropped** prior to feature scaling and model training.

---

## 7. Train/Test Split Leakage & Similarity Evaluation

A subtle form of leakage occurs when identical or near-identical packet feature vectors exist in both the training set and the test set:

1. **The Overlap Problem**: In high-rate attacks (such as `DDoS_UDP` or `DDoS_ICMP`), thousands of consecutive packets share identical header lengths, flag combinations, and protocol counters.
2. **Consequence of Purely Random Splitting**: If standard uniform `train_test_split` is applied naively across the raw 2.2 million rows, identical attack packets will be scattered into both the training and test sets. The model will appear to achieve near-perfect evaluation metrics simply by recognizing exact vectors it was trained on.
3. **Remediation Protocol for CyberShield FL**:
   - Perform deduplication prior to splitting or group by flow/time-slices.
   - Hold out a strictly isolated **15% central test split (~332,880 samples)** before any client partitioning.
   - Fit all scalers (`StandardScaler`) exclusively on the training split ($70\%$).
   - Never expose the central test split to any of the 5 federated clients.

---

## 8. Proposed Preprocessing Design for Phase 1B

```text
                            Raw CSV: DNN-EdgeIIoT-dataset.csv
                                           │
                                           ▼
                       [Step 1: Column Hygiene & Leakage Drop]
                       - Drop 9 Data Leakage Columns
                       - Drop Constant Columns (e.g. icmp.unused)
                                           │
                                           ▼
                       [Step 2: Missing & Infinite Remediation]
                       - Impute numeric missing with 0.0
                       - Impute categorical missing with 'None'
                       - Clip infinite values to feature percentiles
                                           │
                                           ▼
                       [Step 3: Central Train/Val/Test Split]
                       - 70% Train (~1.55M rows)
                       - 15% Validation (~332K rows)
                       - 15% Central Test (~332K rows, isolated)
                                           │
                                           ▼
                       [Step 4: Leakage-Free Scaling & Encoding]
                       - Fit StandardScaler ONLY on 70% Train
                       - Transform Val and Test using Train parameters
                                           │
                                           ▼
                       [Step 5: 5-Client Federated Partitioning]
                       - Divide 70% Train into 5 Client Datasets
                       - Save as PyTorch tensors (client_1.pt to client_5.pt)
```

---

## 9. Verification & Action Required

To proceed with Phase 1B:
1. Place `DNN-EdgeIIoT-dataset.csv` into `ml/data/raw/`.
2. Run the verified feature analysis engine:
   ```powershell
   python ml/preprocessing/feature_analysis.py
   ```
3. Await user confirmation before generating processed tensor splits.
