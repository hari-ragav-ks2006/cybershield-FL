# CyberShield FL — Editorial × Architectural Astrolabe Design Specification

> **Creative Direction:** Concept C (*Bold Editorial Cybersecurity*) × Concept B (*Architectural Astrolabe 3D Observatory*)  
> **Figma Reference:** [`https://www.figma.com/design/C2v3Xa1Olbh2en6anSv7ni`](https://www.figma.com/design/C2v3Xa1Olbh2en6anSv7ni) *(Note: Figma MCP Starter plan write quota remained exhausted at implementation time; this specification and [design-tokens-editorial-astrolabe.json](./design-tokens-editorial-astrolabe.json) document the complete token, typography, 3D scene, and multi-environment responsive system directly implemented in the frontend.)*

---

## 1. Visual Identity & Alternating Surface System

Rather than wrapping every screen in a uniform dark-blue card grid or a monotonous cream backdrop, CyberShield FL alternates intentionally across four architectural surface environments:

| Environment | Primary Token | Hex | Ink / Accent Pairings | Usage |
|---|---|---|---|---|
| **Cosmic Astrolabe** | `ed.obsidian` | `#0D0D11` | `ed.alabaster` `#F6F3EC`, `ed.silver` `#CBD0D8`, `ed.lavender` `#B8ACD8`, `ed.amber` `#EA9465` | Full-viewport `100vh` 3D hero, top navigation masthead, footer, WebGL/2D astrolabe viewport |
| **Burgundy Manifesto** | `ed.burgundy` / `ed.burgundyDeep` | `#6B1D2F` / `#4B1120` | `ed.paper` `#FCFBF8`, `ed.rosewash` `#F3E4E6`, `ed.amber` `#EA9465` | Hero editorial manifesto band, Benchmark Leader strips, Confusion Matrix panels, Best Checkpoints, Inference verdict cards |
| **Editorial Paper** | `ed.alabaster` / `ed.paper` | `#F6F3EC` / `#FCFBF8` | `ed.charcoal` `#1C1C1E`, `ed.ash` `#6A6761`, `ed.hairline` `#D8D1C5` | Measured research benchmark band, experiment ledgers, loss curves, precision/volume comparison panels |
| **Technical Graphite** | `ed.graphite` / `ed.panelDark` | `#17171D` / `#202028` | `ed.alabaster` `#F6F3EC`, `ed.orange` `#D96B38`, `ed.brass` `#B89552`, `ed.darkBorder` `#2D2D37` | Client heterogeneity skew inspector, `R1..R10` contribution timeline, 48-feature prediction workbench, model metadata drawer |

### Semantic Status & Regime Encoding
- **Benign / Connected:** Mineral Sage (`#2E6A52`) & Emerald tones
- **Malicious / Alert:** Burgundy Claret (`#912A42`) & Muted Orange (`#D96B38`)
- **Federated IID:** Muted Lavender (`#B8ACD8`)
- **Federated Non-IID:** Muted Orange / Amber (`#D96B38` / `#EA9465`)
- **Centralized Baseline:** Charcoal (`#1C1C1E`)

---

## 2. Global Typography System

Bundled locally via `@fontsource/*` with zero external CDN dependencies (CSP `font-src 'self'` compliant):

1. **`Syne` (`500`, `600`, `700`, `800`)** — `.font-display`: All primary page headlines, section headers, and hero statements (`letter-spacing: -0.025em`).
2. **`Instrument Serif` (`400`, `400-italic`)** — `.font-serif`: Editorial italic accent phrases in hero headings, manifesto quotes, and numbered callouts (`01.`, `02.`, `03.`).
3. **`DM Sans` (`400`, `500`, `600`, `700`)** — `.font-sans`: Navigation links, explanations, descriptions, buttons, and body copy.
4. **`Space Mono` (`400`, `700`)** — `.font-mono` + `.tabular`: Eyebrow tags, accuracy/F1 metrics, ROC-AUC/PR-AUC scores, sample counts, model identifiers, Round indicators (`R1..R10`), and code/feature indices (`[00]..[47]`).

---

## 3. Sculptural Landing Installation vs. Architectural Astrolabe

Implemented cleanly with strict separation between decorative brand art on `/` and technical topology inside the application routes:

- **Landing Page Centerpiece (`LandingSculpture3D.tsx` & `LandingSculptureFallback2D.tsx`):**
  - Purely abstract, decorative kinetic studio sculpture — zero client spires, network links, FedAvg choreography overlays, or federated learning labels.
  - **Procedural Studio Environment (`Environment` + `Lightformer`):** Offline cube-mapped studio reflections using soft ivory `#F6F3EC`, claret burgundy `#912A42`, amber `#EA9465`, and cool lavender `#B8ACD8` lightformers (zero external CDN HDRI requests).
  - **Materials & Layered Forms:** Smoked mirror-chrome trefoil (`TorusKnotGeometry(1.02, 0.22, 260, 48, 2, 3)`, `clearcoat=1.0`, subtle `iridescence`), clearcoat iridescent optical burgundy ribbon (`CatmullRomCurve3` spatial harmonic `TubeGeometry`), breathing mirror-silver core sphere (`#E6E9EF`), and dual inclined precision satin-silver/copper hairline orbits (`TorusGeometry`).
  - **Motion & Tactile Controls:** `THREE.MathUtils.damp` layered pointer parallax, scroll elevation transformation, damped drag orbit (`OrbitControls`), minimal bottom-right `Harmonic` / `Poised` kinetic tempo toggle + `Reset Angle` control, and an abstract curved SVG fallback (`LandingSculptureFallback2D.tsx`) for `< 1024px` viewports and `prefers-reduced-motion: reduce`.
- **Observatory Topology Canvas (`/overview` & `/clients` — `ObservatoryCanvas3D.tsx`, `ObservatoryFallback2D.tsx`):** Preserved intact for inspecting the 5 client partitions, FedAvg round weights (`R1..R10`), and communication choreography on interior observatory views.

---

## 4. Route & Multi-Viewport Inventory

| Route | View Title | Key Interactive Features & Visual Hierarchy |
|---|---|---|
| `/` | Editorial Astrolabe Landing | `100vh` Obsidian 3D Astrolabe hero + HUD → Deep Burgundy manifesto → Bright Alabaster `AnimatedCounter` & Recharts comparison matrix → Graphite 5-client heterogeneity bars |
| `/overview` | Observatory Command | FastAPI/SQLite/Checkpoint status cards → Interactive 3D Astrolabe (IID/Non-IID + Round + Phase + Spire switcher) → Burgundy Benchmark Leader → Light Experiment Ledger |
| `/experiments` | Centralized vs. Federated | Light benchmark metrics table → Precision/Recall (Dark), Accuracy/F1 (Light), ROC/PR-AUC (Dark) charts → Burgundy confusion matrices → Light trade-off synthesis |
| `/experiments/:id` | Experiment Explorer | Config + Best Validation/Final Test split card (with explicit Round 0 baseline separator) → Light Loss & Dark Validation convergence charts → `FederatedContributionTimeline` (`R1..R10`) → Light Round Ledger |
| `/clients` | Client Heterogeneity | Interactive Astrolabe → 5 Dark Graphite client skew cards → `FederatedContributionTimeline` → Alternating Light/Dark Benign-vs-Malicious, Weight %, and IID-vs-Non-IID charts |
| `/models` | Model Registry | Burgundy Best-checkpoint cards & White Paper Final-checkpoint cards → On-demand `GET /api/models/{id}` metadata inspector (`checkpoint_path` omitted) |
| `/predict` | Live Threat Inference | Graphite 48-feature grouped workbench + threshold slider + JSON/CSV parser + validation test presets → Reactive Burgundy/Sage/Charcoal verdict readout |

### Responsive Breakpoints Verified
- **Desktop (`1440×900`):** Full 12-column asymmetrical layouts, `100vh` interactive 3D hero.
- **Tablet (`768×1024`):** Clean hamburger navigation drawer, framed 2D Astrolabe schematic below hero CTAs (`0` text collision), scrollable ledgers.
- **Mobile (`390×844`):** Single-column stacked sections, compact 2D Astrolabe schematic, `scrollWidth === 390px` (`0` horizontal overflow).
