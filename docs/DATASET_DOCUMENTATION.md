# Edge-IIoTset: Dataset Documentation & Preparation Blueprint

## 1. Dataset Overview

**Edge-IIoTset** is a comprehensive cybersecurity dataset designed specifically for evaluating Machine Learning (ML) and Deep Learning (DL) Intrusion Detection Systems (IDS) in IoT and Industrial IoT (IIoT) environments.

- **Official IEEE DataPort Reference**: [https://ieee-dataport.org/8939](https://ieee-dataport.org/8939)
- **Primary Research Paper**: 
  > M. A. Ferrag, O. Friha, D. Hamouda, L. Maglaras, and M. Janicke, *"Edge-IIoTset: A New Comprehensive Realistic Cyber Security Dataset of IoT and IIoT Applications for Centralized and Federated Learning"*, **IEEE Access**, vol. 10, pp. 40281-40306, 2022.  
  > DOI: [10.1109/ACCESS.2022.3165809](https://doi.org/10.1109/ACCESS.2022.3165809)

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

## 3. Recommended File for CyberShield FL

The master repository contains both raw `.pcap` files and parsed tabular `.csv` files. For our MLP and Federated Learning architecture, we utilize the official curated dataset:

- **Target File**: `DNN-EdgeIIoT-dataset.csv`
- **Location**: Store in `ml/data/raw/DNN-EdgeIIoT-dataset.csv` (never modify original).
- **Total Records (Rows)**: Approximately **2,219,201 rows**.
- **Total Columns**: **63 columns** (61 extracted features + 2 target annotation columns).
- **Format**: Comma-Separated Values (`.csv`).

---

## 4. Target Labels & Class Distributions

The dataset provides dual-level ground truth annotations:

### 4.1 Binary Classification (`Attack_label`) – Primary Target
- `0`: **Normal** (Benign network traffic)
- `1`: **Attack** (Malicious cyberattack activity)

### 4.2 Multi-Class Classification (`Attack_type`)
Contains 15 distinct classes categorized into 5 major cyber threat categories:

| Category | Attack Types Included |
| :--- | :--- |
| **Normal** | `Normal` (benign operations across sensors and edge controllers) |
| **DoS / DDoS** | `DDoS_UDP`, `DDoS_TCP`, `DDoS_HTTP`, `DDoS_ICMP`, `DoS_UDP`, `DoS_TCP`, `DoS_HTTP` |
| **Information Gathering** | `Port_Scanning`, `OS_Fingerprinting`, `Vulnerability_scanner` |
| **Man-in-the-Middle (MitM)**| `MITM` (ARP cache poisoning and session interception) |
| **Injection Attacks** | `SQL_injection`, `XSS` (Cross-Site Scripting), `Uploading` |
| **Malware** | `Ransomware`, `Backdoor`, `Password` (Brute-force authentication attacks) |

---

## 5. Critical Data Leakage & Feature Selection Analysis

A widespread flaw in published network intrusion detection research is **feature data leakage**. In Edge-IIoTset, several columns represent testbed-specific identifiers rather than generalized traffic behaviors.

### Columns That MUST Be Excluded to Prevent Leakage:

| Column Name | Leakage Risk & Architectural Reason for Removal |
| :--- | :--- |
| `frame.time` | **Temporal Memorization**: Timestamps cause the model to memorize the chronological order of experimental test runs rather than learning structural traffic distributions. |
| `ip.src_host` | **Host IP Memorization**: Source IPs map directly to fixed attacker virtual machines in the testbed. A model using this column simply memorizes IP addresses. |
| `ip.dst_host` | **Target Server Memorization**: Destination IPs identify internal testbed servers and cloud gateways. In production, unseen networks have entirely different IP subnets. |
| `tcp.srcport` | **Ephemeral Port Noise**: TCP source ports are dynamically allocated by operating systems from high-range ephemeral ports (e.g. 49152–65535) and have zero predictive value. |
| `tcp.dstport` | **Service Port Bias**: While certain well-known ports exist (80, 443), in the testbed they correlate artificially with specific scripted attack scenarios. |
| `arp.src.proto_ipv4`, `arp.dst.proto_ipv4` | **Local ARP Subnet Mapping**: Binds predictions to the local private testbed subnet. |
| `tcp.payload`, `http.request.full_uri` | **High-Cardinality Unstructured Strings**: Prone to memory saturation and overfitting. |

### Valid Generalizable Features to Retain:
- Flow length statistics (`frame.len`)
- TCP flags and window sizing (`tcp.flags`, `tcp.window_size`, `tcp.ack`, `tcp.seq`)
- Protocol-specific header features (`http.request.method`, `http.response.code`, `mqtt.topic`, `mqtt.proto_name`, `mqtt.conack.flags`)
- DNS and ICMP behavioral counters (`dns.qry.name.len`, `icmp.checksum`, `icmp.seq_le`)

---

## 6. Official Acquisition Procedures

### Option A: IEEE DataPort (Primary Official Source)
1. Navigate to: [https://ieee-dataport.org/8939](https://ieee-dataport.org/8939)
2. Log in using your IEEE Account. (If accessing through a university network or library proxy, sign in via Institutional Login to bypass the subscription paywall).
3. Under the **Files** section, locate the archive containing `Selected dataset for ML and DL`.
4. Download and extract `DNN-EdgeIIoT-dataset.csv`.
5. Place the file at: `ml/data/raw/DNN-EdgeIIoT-dataset.csv`.

### Option B: Official Author Public Mirror (Kaggle)
1. Navigate to: [https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot](https://www.kaggle.com/datasets/mohamedamineferrag/edgeiiotset-cyber-security-dataset-of-iot-iiot)
2. Log in with a standard free Kaggle account.
3. Download the dataset archive.
4. Extract `DNN-EdgeIIoT-dataset.csv` into `ml/data/raw/`.

---

## 7. Dataset Preparation & Partitioning Blueprint

```text
                                  Raw Edge-IIoTset
                                (ml/data/raw/*.csv)
                                         |
                                         v
                         +-------------------------------+
                         |   Data Cleaning & Filtering   |
                         | - Drop leakage columns        |
                         | - Handle NaN / Infinite vals  |
                         | - Deduplicate identical rows  |
                         +-------------------------------+
                                         |
                                         v
                         +-------------------------------+
                         |  Central Train / Test Split   |
                         |  (70% Train, 15% Val, 15% Test|
                         +-------------------------------+
                                         |
                       +-----------------+-----------------+
                       |                                   |
                       v                                   v
             [Central Test Split]               [Total Training Set]
            (ml/data/splits/test.pt)             (70% of dataset)
            Held out permanently to                     |
            evaluate the global model                   v
            on unseen data.               +---------------------------+
                                          | Fit Scalers on Train Only |
                                          | (StandardScaler / MinMax) |
                                          +---------------------------+
                                                        |
                                                        v
                                          +---------------------------+
                                          | Federated 5-Client Split  |
                                          | (ml/data/splits/client_*.pt)|
                                          | Supports IID and Non-IID  |
                                          +---------------------------+
```

### Partitioning Rules:
1. **Fit Only on Train**: Numerical scalers and categorical encoders are fitted strictly on the central training split to prevent any data snooping into validation or test data.
2. **Central Test Isolation**: The test dataset ($15\%$) is never shown to any federated client; it is used exclusively by the central server to assess global model generalization across rounds.
3. **Five Client Simulation**: The training split is partitioned into 5 independent client files (`client_1.pt` to `client_5.pt`).
