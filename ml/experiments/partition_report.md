# CyberShield FL – Federated Five-Client Partitioning Report (Phase 1C)

**Execution Timestamp (UTC)**: `2026-12-02T03:42:59Z`  
**Training Source**: `ml\data\processed\train.pt` (`1,548,357` samples, `48` features)  
**Clients**: `5` (`client_1` to `client_5`)  
**IID Seed**: `42` | **Non-IID Seed**: `42` | **Dirichlet Alpha**: `0.5`

---

## 1. Step 0 Preflight & Data Isolation Verification

- **Preflight Status**: `PASSED` (`48` consistent features across `train.pt`, `val.pt`, `test.pt`)
- **Cross-Split Float32 Vector Overlap**: `train∩val=0`, `train∩test=0`, `val∩test=0`
- **Processed Files Untouched (SHA-256 Verified)**: `True`
- **Validation / Test Samples in Clients**: `0` (`val_test_distributed_to_clients=False`)
- **Allocation Integrity**: Both IID and Non-IID allocate `1,548,357` records (`0` lost, `0` duplicated across clients).

## 2. Experiment 1 — IID Five-Client Distribution

- **Total Records Allocated**: `1,548,357` | **Min Client Size**: `309,670` | **Max Client Size**: `309,672`

| Client | Samples | Share | Benign | Benign % | Malicious | Malicious % | Attack Categories Present |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `client_1` | 309,670 | 20.00% | 225,497 | 72.82% | 84,173 | 27.18% | 15 / 15 |
| `client_2` | 309,672 | 20.00% | 225,497 | 72.82% | 84,175 | 27.18% | 15 / 15 |
| `client_3` | 309,671 | 20.00% | 225,498 | 72.82% | 84,173 | 27.18% | 15 / 15 |
| `client_4` | 309,672 | 20.00% | 225,497 | 72.82% | 84,175 | 27.18% | 15 / 15 |
| `client_5` | 309,672 | 20.00% | 225,497 | 72.82% | 84,175 | 27.18% | 15 / 15 |

## 3. Experiment 2 — Non-IID Five-Client Distribution (Dirichlet α = 0.5)

- **Total Records Allocated**: `1,548,357` | **Min Client Size**: `112,138` | **Max Client Size**: `824,662`

| Client | Samples | Share | Benign | Benign % | Malicious | Malicious % | Attack Categories Present |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `client_1` | 824,662 | 53.26% | 734,129 | 89.02% | 90,533 | 10.98% | 15 / 15 |
| `client_2` | 136,072 | 8.79% | 73,391 | 53.94% | 62,681 | 46.06% | 15 / 15 |
| `client_3` | 112,138 | 7.24% | 25,553 | 22.79% | 86,585 | 77.21% | 15 / 15 |
| `client_4` | 148,330 | 9.58% | 56,110 | 37.83% | 92,220 | 62.17% | 15 / 15 |
| `client_5` | 327,155 | 21.13% | 238,303 | 72.84% | 88,852 | 27.16% | 14 / 15 |

## 4. Attack-Category (`Attack_type`) Distribution Summary

> `Attack_type` was used solely for partitioning and analysis; it is excluded from model inputs `X` (48 features) and binary targets `y`.

### Non-IID Per-Client `Attack_type` Counts (Dirichlet α = 0.5)

| `Attack_type` | `client_1` | `client_2` | `client_3` | `client_4` | `client_5` | Train Total |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `Backdoor` | 4,393 | 769 | 1,832 | 41 | 10,194 | 17,229 |
| `DDoS_HTTP` | 4,657 | 387 | 14,487 | 9,883 | 5,397 | 34,811 |
| `DDoS_ICMP` | 2,973 | 484 | 38,853 | 21,913 | 17,670 | 81,893 |
| `DDoS_TCP` | 11,968 | 1,152 | 4,394 | 97 | 17,458 | 35,069 |
| `DDoS_UDP` | 32,629 | 36,663 | 146 | 14,286 | 1,250 | 84,974 |
| `Fingerprinting` | 57 | 232 | 34 | 379 | 0 | 702 |
| `MITM` | 35 | 167 | 1 | 139 | 22 | 364 |
| `Normal` | 734,129 | 73,391 | 25,553 | 56,110 | 238,303 | 1,127,486 |
| `Password` | 12,731 | 1,732 | 2,431 | 9,122 | 9,053 | 35,069 |
| `Port_Scanning` | 687 | 4,755 | 3,569 | 4,805 | 1,970 | 15,786 |
| `Ransomware` | 1,601 | 355 | 15 | 101 | 5,294 | 7,366 |
| `SQL_injection` | 1,184 | 3,195 | 13,201 | 13,304 | 4,889 | 35,773 |
| `Uploading` | 14,545 | 683 | 4,604 | 746 | 5,669 | 26,247 |
| `Vulnerability_scanner` | 2,620 | 6,875 | 905 | 14,610 | 9,882 | 34,892 |
| `XSS` | 453 | 5,232 | 2,113 | 2,794 | 104 | 10,696 |

### Rare Attack Category Handling

- Rare attack categories (e.g., MITM=364, Fingerprinting=702) are allocated using the same Dirichlet(alpha=0.5) draw via deterministic floor + largest-remainder rounding so exact sample counts sum cleanly with zero loss or duplication; clients may legitimately receive 0 or few samples of rare classes to reflect realistic Non-IID skew.
- Dirichlet sampling attempts required to satisfy client binary coverage constraints: `2`.
