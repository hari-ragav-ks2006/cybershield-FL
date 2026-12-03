# CyberShield FL – Edge-IIoTset Inspection & Validation Report (Phase 1A)

**Dataset File**: `DNN-EdgeIIoT-dataset.csv`  
**File Size**: `1.13 GB` (`1,217,413,981 bytes`)  
**Total Records (Rows)**: `2,219,201`  
**Total Columns**: `63`  
**Full Dataset Processed**: `2,219,201` rows (100% full dataset)  
**Representative Sample for Percentiles**: `99,999` rows

---

## 1. Dataset Overview & Dimensions

- **Total Rows**: `2,219,201`
- **Total Columns**: `63` (61 features + 2 ground-truth targets)
- **Numerical Features**: `42` columns
- **Categorical / String Features**: `20` columns
- **Processing Methodology**: Chunked streaming (`chunksize=250,000`) for memory-efficient execution under 16 GB RAM.

## 2. Target Variable Analysis

### Primary Binary Target: `Attack_label`

| Label | Class Meaning | Record Count | Percentage |
| :--- | :--- | :--- | :--- |
| `0` | **Benign / Normal Network Traffic** | 1,615,643 | 72.80% |
| `1` | **Malicious / Cyberattack Activity** | 603,558 | 27.20% |

- **Class Imbalance Ratio**: `2.68 : 1 (Benign : Malicious)`
- **Assessment**: Moderate class imbalance (2.68:1). Benign traffic constitutes 72.8% and attacks constitute 27.2%. BCEWithLogitsLoss with pos_weight or PR-AUC/F1 monitoring is recommended.

## 3. Multi-Class Threat Category Distribution (`Attack_type`)

Total threat categories identified: `15` classes

| Threat Category | Record Count | Percentage | Class Type |
| :--- | :--- | :--- | :--- |
| `Normal` | 1,615,643 | 72.80% | Benign Baseline |
| `DDoS_UDP` | 121,568 | 5.48% | Cyberattack |
| `DDoS_ICMP` | 116,436 | 5.25% | Cyberattack |
| `SQL_injection` | 51,203 | 2.31% | Cyberattack |
| `Password` | 50,153 | 2.26% | Cyberattack |
| `Vulnerability_scanner` | 50,110 | 2.26% | Cyberattack |
| `DDoS_TCP` | 50,062 | 2.26% | Cyberattack |
| `DDoS_HTTP` | 49,911 | 2.25% | Cyberattack |
| `Uploading` | 37,634 | 1.70% | Cyberattack |
| `Backdoor` | 24,862 | 1.12% | Cyberattack |
| `Port_Scanning` | 22,564 | 1.02% | Cyberattack |
| `XSS` | 15,915 | 0.72% | Cyberattack |
| `Ransomware` | 10,925 | 0.49% | Cyberattack |
| `MITM` | 1,214 | 0.05% | Cyberattack |
| `Fingerprinting` | 1,001 | 0.05% | Cyberattack |

## 4. Missing Values and Infinite Values Assessment

- **Total Missing (`NaN`) Cells**: `0`
- **Observation**: Zero missing (NaN) values detected across all 2,219,201 rows and 63 columns. Non-applicable protocol fields were encoded as 0.0 or '0' during extraction.
- **Infinite (`inf` / `-inf`) Values**: Zero infinite values (+inf / -inf) detected across all numerical columns.

## 5. Duplicate Records and Overlap Analysis

- **Exact Full-Row Duplicates**: `815` (0.0367% of dataset)
- **Duplicate Feature Vectors (Excluding `frame.time`)**: `187,345` (8.44% of dataset)
> [!WARNING] **Data Leakage Risk via Temporal Duplicates**: Exact full-row duplicates: 815 (0.04%). When frame.time is excluded, 187,345 (8.44%) duplicate feature vectors exist. If random non-temporal splitting is used, identical packets will cross train/test splits, causing optimistic test bias.

## 6. Constant and Quasi-Constant Features

### Zero-Variance Constant Features (4 columns)

The following columns contain exactly 1 unique value (`0.0`) across all 2,219,201 rows:
- `icmp.unused` (all values = 0.0)
- `http.tls_port` (all values = 0.0)
- `dns.qry.type` (all values = 0.0)
- `mqtt.msg_decoded_as` (all values = 0.0)

**Recommendation**: Drop all 4 zero-variance columns prior to ML modeling as they contain zero discriminative signal.

### Quasi-Constant Features (>99.9% Single Value, 8 columns)

| Column Name | Dominant Value Percentage |
| :--- | :--- |
| `icmp.transmit_timestamp` | 100.00% |
| `dns.qry.qu` | 99.91% |
| `dns.retransmission` | 99.92% |
| `dns.retransmit_request` | 100.00% |
| `dns.retransmit_request_in` | 100.00% |
| `mbtcp.len` | 99.99% |
| `mbtcp.trans_id` | 99.99% |
| `mbtcp.unit_id` | 99.99% |

## 7. Data Leakage and Testbed Artifact Audit

> [!CAUTION] **9 Critical Data Leakage Features Detected!**  

> These features reflect testbed-specific virtual machines, private IP routing, ephemeral ports, or timestamps. Models trained on these features memorize laboratory infrastructure rather than generalized intrusion patterns.

| Column Name | Architectural Reason for Strict Exclusion |
| :--- | :--- |
| `frame.time` | Timestamp causes temporal memorization of experimental recording windows. |
| `ip.src_host` | Source IP address memorizes fixed attacker/victim virtual machines in the testbed. |
| `ip.dst_host` | Destination IP address memorizes internal testbed servers and network routing topology. |
| `arp.dst.proto_ipv4` | Local Layer-2 ARP mappings bind classification to the private lab subnet. |
| `arp.src.proto_ipv4` | Local Layer-2 ARP mappings bind classification to the private lab subnet. |
| `http.request.full_uri` | Specific testbed URLs and local server hostnames leak experiment configuration. |
| `tcp.dstport` | May artificially correlate with specific testbed service configurations during runs. |
| `tcp.payload` | Unparsed raw payload string causes high-cardinality dimensionality explosion and leakage. |
| `tcp.srcport` | Ephemeral client port numbers are transient and have zero generalization capability (also leaks testbed machine hostnames). |

## 8. Discovered Data Extraction Artifacts & Malformed Features

| Column Name | Extraction Flaw Observed | Security / Modeling Risk |
| :--- | :--- | :--- |
| `tcp.srcport` | Contains machine hostnames ('DESKTOP-UHF0SF2', 'DESKTOP-UHF0SF2.local') alongside integer port numbers. | Critical testbed machine identity leakage and type conversion failure. |
| `dns.qry.name.len` | Contains domain strings ('0.debian.pool.ntp.org') instead of integer lengths. | Feature extraction misalignment where domain string was shifted into length column. |
| `dns.qry.qu` | Contains domain string length integers (e.g., 21.0 for len('0.debian.pool.ntp.org')). | Column values shifted during Wireshark/TShark export. |

## 9. Numerical Feature Statistics (Full Dataset vs Sampled)

> [!NOTE] `count`, `min`, `max`, `mean`, `std` computed across **100% of the dataset (2,219,201 rows)**. `Q25`, `Median`, `Q75` computed on the representative **100,000-row sample**.

| Feature Name | Min | Max | Mean | Std Dev | Q25 (25%) | Median (50%) | Q75 (75%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `arp.hw.size` | 0.0000 | 6.0000 | 0.0158 | 0.3078 | 0.0000 | 0.0000 | 0.0000 |
| `arp.opcode` | 0.0000 | 2.0000 | 0.0033 | 0.0684 | 0.0000 | 0.0000 | 0.0000 |
| `dns.qry.name` | 0.0000 | 2.90e+06 | 7374.4165 | 1.19e+05 | 0.0000 | 0.0000 | 0.0000 |
| `dns.qry.qu` | 0.0000 | 1028.0000 | 0.0725 | 6.1821 | 0.0000 | 0.0000 | 0.0000 |
| `dns.qry.type` | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `dns.retransmission` | 0.0000 | 28.0000 | 0.0118 | 0.5642 | 0.0000 | 0.0000 | 0.0000 |
| `dns.retransmit_request` | 0.0000 | 1.0000 | 0.0000 | 0.0047 | 0.0000 | 0.0000 | 0.0000 |
| `dns.retransmit_request_in` | 0.0000 | 1.0000 | 0.0000 | 0.0042 | 0.0000 | 0.0000 | 0.0000 |
| `http.content_length` | 0.0000 | 83655.0000 | 4.8082 | 96.4226 | 0.0000 | 0.0000 | 0.0000 |
| `http.response` | 0.0000 | 1.0000 | 0.0147 | 0.1203 | 0.0000 | 0.0000 | 0.0000 |
| `http.tls_port` | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `icmp.checksum` | 0.0000 | 65533.0000 | 1730.2848 | 8526.5810 | 0.0000 | 0.0000 | 0.0000 |
| `icmp.seq_le` | 0.0000 | 65535.0000 | 1893.0642 | 8870.4742 | 0.0000 | 0.0000 | 0.0000 |
| `icmp.transmit_timestamp` | 0.0000 | 7.73e+07 | 2877.5563 | 4.71e+05 | 0.0000 | 0.0000 | 0.0000 |
| `icmp.unused` | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `mbtcp.len` | 0.0000 | 27.0000 | 0.0013 | 0.1711 | 0.0000 | 0.0000 | 0.0000 |
| `mbtcp.trans_id` | 0.0000 | 151.0000 | 0.0052 | 0.7227 | 0.0000 | 0.0000 | 0.0000 |
| `mbtcp.unit_id` | 0.0000 | 6.0000 | 0.0001 | 0.0138 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.conflag.cleansess` | 0.0000 | 1.0000 | 0.0374 | 0.1898 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.conflags` | 0.0000 | 2.0000 | 0.0748 | 0.3796 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.hdrflags` | 0.0000 | 224.0000 | 11.9706 | 43.2174 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.len` | 0.0000 | 39.0000 | 1.9827 | 7.6488 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.msg_decoded_as` | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.msgtype` | 0.0000 | 14.0000 | 0.7482 | 2.7011 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.proto_len` | 0.0000 | 4.0000 | 0.1497 | 0.7591 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.topic_len` | 0.0000 | 24.0000 | 0.8978 | 4.5542 | 0.0000 | 0.0000 | 0.0000 |
| `mqtt.ver` | 0.0000 | 4.0000 | 0.1497 | 0.7591 | 0.0000 | 0.0000 | 0.0000 |
| `tcp.ack` | 0.0000 | 3.95e+09 | 2.28e+07 | 1.65e+08 | 0.0000 | 6.0000 | 59.0000 |
| `tcp.ack_raw` | 0.0000 | 4.29e+09 | 1.57e+09 | 1.34e+09 | 0.0000 | 1.40e+09 | 2.50e+09 |
| `tcp.checksum` | 0.0000 | 65535.0000 | 28979.2742 | 20653.8613 | 9204.0000 | 27951.0000 | 46782.5000 |
| `tcp.connection.fin` | 0.0000 | 1.0000 | 0.0869 | 0.2816 | 0.0000 | 0.0000 | 0.0000 |
| `tcp.connection.rst` | 0.0000 | 1.0000 | 0.0922 | 0.2893 | 0.0000 | 0.0000 | 0.0000 |
| `tcp.connection.syn` | 0.0000 | 1.0000 | 0.0706 | 0.2562 | 0.0000 | 0.0000 | 0.0000 |
| `tcp.connection.synack` | 0.0000 | 1.0000 | 0.0452 | 0.2078 | 0.0000 | 0.0000 | 0.0000 |
| `tcp.dstport` | 0.0000 | 65535.0000 | 26264.3509 | 27503.5189 | 1883.0000 | 2890.0000 | 56256.0000 |
| `tcp.flags` | 0.0000 | 25.0000 | 14.3764 | 8.2320 | 4.0000 | 16.0000 | 18.0000 |
| `tcp.flags.ack` | 0.0000 | 1.0000 | 0.7386 | 0.4394 | 0.0000 | 1.0000 | 1.0000 |
| `tcp.len` | 0.0000 | 65228.0000 | 121.4432 | 499.6815 | 0.0000 | 0.0000 | 4.0000 |
| `tcp.seq` | 0.0000 | 4.29e+09 | 8.68e+06 | 3.48e+07 | 1.0000 | 5.0000 | 59.0000 |
| `udp.port` | 0.0000 | 60976.0000 | 28.6752 | 1185.7923 | 0.0000 | 0.0000 | 0.0000 |
| `udp.stream` | 0.0000 | 2.90e+06 | 71988.8985 | 3.65e+05 | 0.0000 | 0.0000 | 0.0000 |
| `udp.time_delta` | 0.0000 | 529.0000 | 0.3542 | 11.5318 | 0.0000 | 0.0000 | 0.0000 |

## 10. Categorical Feature Analysis (Sampled Profile)

| Categorical Column | Unique in Sample | Top Frequent Value | Frequency in Sample |
| :--- | :--- | :--- | :--- |
| `Attack_type` | 15 | `Normal` | 71,781 |
| `arp.dst.proto_ipv4` | 8 | `0` | 99,138 |
| `arp.src.proto_ipv4` | 7 | `0` | 93,732 |
| `dns.qry.name.len` | 9 | `0` | 71,705 |
| `frame.time` | 99,384 | `192.168.0.128` | 566 |
| `http.file_data` | 143 | `0.0` | 92,650 |
| `http.referer` | 4 | `0.0` | 94,911 |
| `http.request.full_uri` | 1,041 | `0.0` | 88,632 |
| `http.request.method` | 5 | `0.0` | 88,632 |
| `http.request.uri.query` | 508 | `0.0` | 95,633 |
| `http.request.version` | 4 | `0.0` | 88,580 |
| `ip.dst_host` | 2,556 | `192.168.0.128` | 43,254 |
| `ip.src_host` | 6,807 | `192.168.0.128` | 43,476 |
| `mqtt.conack.flags` | 6 | `0` | 68,040 |
| `mqtt.msg` | 129 | `0` | 68,030 |
| `mqtt.protoname` | 3 | `0` | 68,066 |
| `mqtt.topic` | 3 | `0` | 68,030 |
| `tcp.options` | 12,358 | `0` | 64,526 |
| `tcp.payload` | 12,680 | `0` | 57,770 |
| `tcp.srcport` | 21,772 | `1883.0` | 29,581 |

## 11. Multicollinearity Screening (Absolute Pearson |r| > 0.95)

| Feature 1 | Feature 2 | Absolute Correlation |
| :--- | :--- | :--- |
| `dns.retransmit_request` | `dns.retransmit_request_in` | 1.0000 |
| `mqtt.conflag.cleansess` | `mqtt.conflags` | 1.0000 |
| `mqtt.conflag.cleansess` | `mqtt.proto_len` | 1.0000 |
| `mqtt.conflag.cleansess` | `mqtt.ver` | 1.0000 |
| `mqtt.conflags` | `mqtt.proto_len` | 1.0000 |
| `mqtt.conflags` | `mqtt.ver` | 1.0000 |
| `mqtt.hdrflags` | `mqtt.msgtype` | 1.0000 |
| `mqtt.len` | `mqtt.topic_len` | 0.9545 |
| `mqtt.proto_len` | `mqtt.ver` | 1.0000 |

## 12. Train / Test Split Overlap Assessment

- **Duplicate Packets (Ignoring Timestamps)**: `187,345` (8.44% of data)
- **Remediation**: Do not fit scalers on test set. Ensure isolated central test split. Deduplication or stratified grouping recommended.

## 13. Recommended Preprocessing Strategy for Phase 1B

- 1. Drop all 9 data leakage columns: frame.time, ip.src_host, ip.dst_host, tcp.srcport, tcp.dstport, arp.src.proto_ipv4, arp.dst.proto_ipv4, tcp.payload, http.request.full_uri.
- 2. Drop all 4 zero-variance constant columns: icmp.unused, http.tls_port, dns.qry.type, mqtt.msg_decoded_as.
- 3. Fix or drop misaligned DNS columns (dns.qry.name.len containing domain strings).
- 4. Encode remaining protocol categorical variables (http.request.method, http.request.version, mqtt.topic, etc.) via One-Hot Encoding.
- 5. Partition dataset into 70% Train, 15% Central Validation, and 15% Isolated Central Test.
- 6. Fit StandardScaler strictly on the 70% Train split; transform Validation and Test splits using stored parameters.
- 7. Partition the 70% Train split across 5 simulated federated clients (client_1.pt through client_5.pt).
