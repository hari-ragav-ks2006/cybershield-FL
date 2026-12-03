# CyberShield FL – Preprocessing Execution Report (Phase 1B)

**Execution Timestamp (UTC)**: `2026-12-01T04:06:29Z`  
**Raw Dataset File**: `DNN-EdgeIIoT-dataset.csv` (`1,217,413,981` bytes)  
**Total Raw Records**: `2,219,201`  
**Raw Features Evaluated**: `61` non-target columns  
**Excluded Features**: `24` columns  
**Retained Raw Features**: `37` columns (32 numerical + 5 categorical)  
**Final Model Input Dimension**: **`48` features** (32 StandardScaled + 16 One-Hot)

---

## 1. Feature Investigation & Exclusion Decisions

| Feature Name | Category / Type | Empirical Observation (Live CSV) | Classification | Decision | Technical Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `icmp.unused` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |
| `http.tls_port` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |
| `dns.qry.type` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |
| `mqtt.msg_decoded_as` | Constant | 100% `0.0` across 2,219,201 rows | Zero Variance | **EXCLUDE** | Zero predictive signal. |
| `frame.time` | Temporal | Recording timestamp strings | Temporal Leakage | **EXCLUDE** | Causes session-window memorization instead of behavioral detection. |
| `ip.src_host` | Identity | Private lab IPs (`192.168.0.x`) | Host Identity Leakage | **EXCLUDE** | Memorizes fixed attacker/victim VMs in testbed. |
| `ip.dst_host` | Identity | Private lab IPs (`192.168.0.128`) | Target Identity Leakage | **EXCLUDE** | Memorizes internal testbed routing endpoints. |
| `arp.src.proto_ipv4` | Identity | Lab subnet ARP IP strings | Subnet Identity Leakage | **EXCLUDE** | Binds inference to private testbed subnet. |
| `arp.dst.proto_ipv4` | Identity | Lab subnet ARP IP strings | Subnet Identity Leakage | **EXCLUDE** | Binds inference to private testbed subnet. |
| `http.request.full_uri` | Suspicious / Identity | `http://192.168.0.128/DVWA/login.php`, etc. | Confirmed Identity Leakage | **EXCLUDE** | Directly embeds internal target IP (`192.168.0.128`) and lab app (`/DVWA/`). |
| `tcp.srcport` | Suspicious | 367 rows with hostnames (`DESKTOP-UHF0SF2`, `_googlecast._tcp.local`) + ephemeral ports | Mixed Hostname Leakage + Ephemeral Noise | **EXCLUDE** | Leaks host machine identity and adds high-cardinality transient OS ports. |
| `tcp.dstport` | Suspicious | Port `1883`: 666,128 benign / 2 attack; Port `80`: 0 benign / 169,702 attack | Testbed Collection Bias (Not Identity Leakage) | **EXCLUDE** | Asymmetric lab capture makes port a shortcut label (`80=Attack`, `1883=Benign`), preventing real-world generalization. |
| `tcp.payload` | Suspicious | Raw hex strings (`100c0004...`, ASCII sensor payloads) | Unstructured Raw Payload (Not Identity Leakage) | **EXCLUDE** | Extreme cardinality hex strings embedding testbed sensor ASCII (`Temperature_and_Humidity23.63`). |
| `dns.qry.name` | Corrupted DNS | Float values (`7.5e-05`, `5.005134`) | Extraction Misalignment | **EXCLUDE** | Contains DNS timing deltas shifted from adjacent column; not reinterpreted. |
| `dns.qry.name.len` | Corrupted DNS | Domain strings (`0.debian.pool.ntp.org`, `raspberrypi.local`) | Extraction Misalignment | **EXCLUDE** | Contains domain names instead of numeric lengths; not reinterpreted. |
| `dns.qry.qu` | Corrupted DNS | Domain string lengths (`21.0`, `17.0`) | Extraction Misalignment | **EXCLUDE** | Contains length integers (`len('0.debian.pool.ntp.org')=21`); not reinterpreted. |
| `dns.retransmission` | Corrupted DNS | Query type codes (`1.0`, `28.0`, `12.0`) | Extraction Misalignment | **EXCLUDE** | Shifted DNS query type values; excluded to avoid undocumented heuristics. |
| `dns.retransmit_request` | Quasi-Constant DNS | 99.998% `0.0` (49 non-zero rows) | Quasi-Constant | **EXCLUDE** | Negligible signal across 2.22M rows. |
| `dns.retransmit_request_in` | Quasi-Constant DNS | 99.998% `0.0` (40 non-zero rows) | Quasi-Constant | **EXCLUDE** | Negligible signal across 2.22M rows. |
| `http.file_data` | Payload Text | Raw multi-KB HTML bodies (`404 Not Found`, etc.) | High-Cardinality Unstructured | **EXCLUDE** | Unstructured HTTP body text unsuitable for tabular MLP baseline. |
| `http.request.uri.query` | Payload Text | Raw SQL/RFI/XSS query strings | High-Cardinality Unstructured | **EXCLUDE** | High-cardinality exploit strings (`cirt.net/rfiinc.txt?`) specific to test scripts. |
| `http.referer` | Quasi-Constant | 99.97% zero + Shellshock/test strings | Quasi-Constant Artifact | **EXCLUDE** | Sparse testbed artifact (`TESTING_PURPOSES_ONLY`). |
| `tcp.options` | Payload Hex | 242K+ unique raw TCP option hex strings | Extreme Cardinality Noise | **EXCLUDE** | Unstructured hex sequence causing dimensionality explosion. |
| `mqtt.msg` | Payload Hex | Hex-encoded sensor readings (`32332e36...`) | Unstructured Testbed Payload | **EXCLUDE** | Memorizes specific lab sensor temperature/humidity readings. |

## 2. Retained Feature Set (37 Raw Features -> 48 Transformed Features)

### 2.1 Numerical Features (32 Features — StandardScaler fitted on Train Only)

`arp.opcode, arp.hw.size, icmp.checksum, icmp.seq_le, icmp.transmit_timestamp, http.content_length, http.response, tcp.ack, tcp.ack_raw, tcp.checksum, tcp.connection.fin, tcp.connection.rst, tcp.connection.syn, tcp.connection.synack, tcp.flags, tcp.flags.ack, tcp.len, tcp.seq, udp.port, udp.stream, udp.time_delta, mqtt.conflag.cleansess, mqtt.conflags, mqtt.hdrflags, mqtt.len, mqtt.msgtype, mqtt.proto_len, mqtt.topic_len, mqtt.ver, mbtcp.len, mbtcp.trans_id, mbtcp.unit_id`

### 2.2 Categorical Protocol Features (5 Features — OneHotEncoder `min_frequency=10`, `infrequent_if_exist`)

`http.request.method, http.request.version, mqtt.conack.flags, mqtt.protoname, mqtt.topic`

> **Critical Format-Leakage Remediation (`'0'` vs `'0.0'`)**: In raw `mqtt.conack.flags`, `mqtt.protoname`, and `mqtt.topic`, benign rows encode empty fields as `'0'` (1.53M rows) while malicious rows encode empty fields as `'0.0'` (603,558 rows). Normalizing `'0'`, `'0.0'`, and blanks to `'None'` prevents the model from memorizing CSV-concatenation formatting rather than network behavior.

> Rare malformed HTTP request lines (<10 rows) and shifted numeric outliers in `mqtt.conack.flags` (<10 rows) are safely grouped into `*_infrequent_sklearn`, ensuring unseen inference categories never fail or pollute feature space.

## 3. Duplicate Audit and Group-Aware Splitting

- **Exact Full-Row Duplicates (all 63 columns)**: `815`
- **Timestamp-Independent Duplicates (60 non-time raw features)**: `187,372` across `2,031,829` unique groups
- **Timestamp-Independent Conflicting Binary Labels**: `0`
- **Retained-37-Feature Duplicate Records**: `334,942` (15.09%) across `1,884,259` unique groups
- **Retained-37-Feature Conflicting Groups**: `18,951` groups spanning `73,375` rows (`42,728` benign, `30,647` malicious) — genuine protocol-level ambiguity after masking IPs/ports/payloads and normalizing `'0'`/`'0.0'`.
- **Handling Policy**: Duplicate records are preserved (not blindly deleted) to reflect real traffic volume, and assigned atomically via group-aware 3-stratum splitting (pure_benign, pure_attack, mixed_conflict) so zero feature vectors cross train, val, and test.
- **Pre-Reconciliation Float32 Collisions (quantization / OHE bucketing)**: `train∩val=13` vectors (`53` val rows), `train∩test=12` vectors (`54` test rows), `val∩test=7` vectors (`0` conflicting labels)
- **Final Float32 Reconciliation Policy**: Any final float32 model vector colliding with the initial training split was bound atomically to Train (preserving strict train-only fitting of scaler/encoder with 0 val/test samples seen during fit), and any val∩test collisions are isolated atomically.
- **Post-Reconciliation Cross-Split Transformed Overlap Check**: `train∩val=0`, `train∩test=0`, `val∩test=0`

## 4. Final Dataset Split Distributions

| Split | Output File | Total Records | Share | Benign Records | Benign % | Malicious Records | Malicious % | Imbalance Ratio |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TRAIN** | `train.pt` | 1,548,357 | 69.77% | 1,127,486 | 72.82% | 420,871 | 27.18% | 2.68 : 1 |
| **VAL** | `val.pt` | 330,613 | 14.90% | 241,142 | 72.94% | 89,471 | 27.06% | 2.7 : 1 |
| **TEST** | `test.pt` | 340,231 | 15.33% | 247,015 | 72.60% | 93,216 | 27.40% | 2.65 : 1 |

## 5. Class Imbalance Strategy for Model Training

- **Observed Ratio**: 2.68 : 1 in training data (Fitted scaler samples: `1,548,250`).
- **Recommendation**: BCEWithLogitsLoss with pos_weight = (n_benign / n_malicious) ≈ 2.68 recommended during PyTorch training to preserve real class distribution without SMOTE.

## 6. Preprocessing Artifacts Saved

- **`train_pt`**: `ml\data\processed\train.pt`
- **`val_pt`**: `ml\data\processed\val.pt`
- **`test_pt`**: `ml\data\processed\test.pt`
- **`scaler`**: `ml\preprocessing\artifacts\scaler.joblib`
- **`encoder`**: `ml\preprocessing\artifacts\encoder.joblib`
- **`preprocessor`**: `ml\preprocessing\artifacts\preprocessor.joblib`
- **`feature_names_json`**: `ml\preprocessing\artifacts\feature_names.json`
