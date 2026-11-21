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
- `0`: **Benign** (Normal regular network traffic) – **1,615,643 records (72.80%)**
- `1`: **Attack** (Malicious cyberattack activity) – **603,558 records (27.20%)**
- **Imbalance Ratio**: Approximately **2.68 : 1** in favor of benign traffic.

### 4.2 Multi-Class Classification (`Attack_type`)
Contains 15 distinct classes categorized into 5 major cyber threat categories:

| Threat Category | Specific Attack Type (`Attack_type`) | Record Count | Percentage |
| :--- | :--- | :--- | :--- |
| **Normal** | `Normal` | 1,615,643 | 72.80% |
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

## 5. Comprehensive 61-Feature Taxonomy

The 61 candidate features are extracted across 7 protocol layers:

| Layer | Feature Names | Count | Data Type |
| :--- | :--- | :---: | :--- |
| **Frame Metadata** | `frame.time` | 1 | Categorical / String |
| **Network (IP/ARP)**| `ip.src_host`, `ip.dst_host`, `arp.opcode`, `arp.src.proto_ipv4`, `arp.dst.proto_ipv4` | 5 | Categorical & Numeric |
| **ICMP** | `icmp.checksum`, `icmp.seq_le`, `icmp.transmit_timestamp`, `icmp.unused` | 4 | Numeric |
| **Transport (TCP)** | `tcp.ack`, `tcp.ack_raw`, `tcp.checksum`, `tcp.connection.ack`, `tcp.connection.fin`, `tcp.connection.rst`, `tcp.connection.syn`, `tcp.connection.synack`, `tcp.flags`, `tcp.flags.ack`, `tcp.len`, `tcp.options`, `tcp.payload`, `tcp.seq`, `tcp.srcport`, `tcp.dstport` | 16 | Numeric & String |
| **Transport (UDP)** | `udp.port`, `udp.stream`, `udp.time_delta` | 3 | Numeric |
| **DNS** | `dns.qry.name`, `dns.qry.name.len`, `dns.qry.qu`, `dns.qry.type`, `dns.retransmission`, `dns.retransmit_request`, `dns.retransmit_request_in` | 7 | Numeric & String |
| **HTTP** | `http.file_data`, `http.request.full_uri`, `http.request.method`, `http.request.uri.query`, `http.request.version`, `http.response.code`, `http.reload` | 7 | Numeric & String |
| **MQTT** | `mqtt.conack.flags`, `mqtt.conflag.cleansess`, `mqtt.conflags`, `mqtt.hdrflags`, `mqtt.len`, `mqtt.msg`, `mqtt.msg_decoded_as`, `mqtt.msgtype`, `mqtt.proto_len`, `mqtt.protoname`, `mqtt.topic`, `mqtt.topic_len`, `mqtt.ver` | 13 | Numeric & String |
| **Modbus (IIoT)** | `mbtcp.len`, `mbtcp.trans_id`, `mbtcp.unit_id` | 3 | Numeric |

---

## 6. Critical Data Leakage & Feature Selection Analysis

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
| `http.request.full_uri` | **Testbed Hostname Memorization**: Contains internal testbed URLs and machine identifiers. |
| `tcp.payload` | **High-Cardinality Unstructured Strings**: Prone to memory saturation and severe overfitting. |

### Valid Generalizable Features to Retain:
- Flow length statistics (`frame.len`, `tcp.len`, `mqtt.len`, `mbtcp.len`)
- TCP flags and connection states (`tcp.flags`, `tcp.flags.ack`, `tcp.connection.syn`, `tcp.connection.rst`)
- Protocol-specific behavioral features (`http.request.method`, `http.response.code`, `mqtt.topic`, `mqtt.msgtype`, `mqtt.conack.flags`)
- DNS and ICMP behavioral counters (`dns.qry.name.len`, `icmp.checksum`, `icmp.seq_le`)

---

## 7. Official Acquisition Procedures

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

## 8. Dataset Preparation & Partitioning Blueprint

```text
                                  Raw Edge-IIoTset
                                (ml/data/raw/*.csv)
                                         │
                                         ▼
                         ┌───────────────────────────────┐
                         │   Data Cleaning & Filtering   │
                         │ - Drop 9 leakage columns      │
                         │ - Drop constant columns       │
                         │ - Impute NaN & infinite vals  │
                         │ - Deduplicate identical rows  │
                         └───────────────────────────────┘
                                         │
                                         ▼
                         ┌───────────────────────────────┐
                         │  Central Train / Test Split   │
                         │  (70% Train, 15% Val, 15% Test│
                         └───────────────────────────────┘
                                         │
                       ┌─────────────────┴─────────────────┐
                       │                                   │
                       ▼                                   ▼
             [Central Test Split]               [Total Training Set]
            (ml/data/splits/test.pt)             (70% of dataset)
            Held out permanently to                     │
            evaluate the global model                   ▼
            on unseen data.               ┌───────────────────────────┐
                                          │ Fit Scalers on Train Only │
                                          │ (StandardScaler / MinMax) │
                                          └───────────────────────────┘
                                                        │
                                                        ▼
                                          ┌───────────────────────────┐
                                          │ Federated 5-Client Split  │
                                          │ (ml/data/splits/client_*.pt)
                                          │ Supports IID and Non-IID  │
                                          └───────────────────────────┘
```

### Partitioning Rules:
1. **Fit Only on Train**: Numerical scalers and categorical encoders are fitted strictly on the central training split ($70\%$) to prevent any data snooping into validation or test data.
2. **Central Test Isolation**: The test dataset ($15\%$) is never shown to any federated client; it is used exclusively by the central server to assess global model generalization across rounds.
3. **Five Client Simulation**: The training split is partitioned into 5 independent client files (`client_1.pt` to `client_5.pt`).
