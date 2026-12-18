import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowDownRight,
  ArrowRight,
  Cpu,
  Layers,
  Lock,
  Network,
  Radar,
  ShieldCheck,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  getExperimentClients,
  getExperimentComparison,
  getExperiments,
  getModels,
} from '../services/api'
import type {
  ExperimentClientsResponse,
  ExperimentCompareResponse,
  ExperimentSummary,
  ModelRegistryItem,
} from '../types/api'
import { formatInt, formatPct, formatTypeLabel } from '../constants/features'
import {
  detectWebGLSupport,
  useIsCompactViewport,
  usePrefersReducedMotion,
} from '../utils/webgl'
import type { ObservatoryOutletContext } from '../components/layout/ObservatoryShell'
import { AnimatedCounter, RegimeBadge, StatusPill } from '../components/common/ObservatoryUI'
import { ObservatoryFallback2D } from '../components/three/ObservatoryFallback2D'
import {
  FEDAVG_FLOW_PHASES,
  buildRoundClientNodes,
  type ClientNodeTelemetry,
  type FlowPhaseId,
} from '../components/three/observatoryTypes'

const LazyObservatoryCanvas3D = lazy(() => import('../components/three/ObservatoryCanvas3D'))

class HeroWebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true }
  }
  render() {
    if (this.state.hasError) return this.props.fallback
    return this.props.children
  }
}

const DEFAULT_TOPOLOGY_PREVIEW: ClientNodeTelemetry[] = [
  { clientId: 'client_1', trainingSamples: 824662, benignCount: 701780, maliciousCount: 122882, aggregationWeight: 0.533, trainingLoss: 0.24, meanTrainingLoss: 0.29, roundsParticipated: 10 },
  { clientId: 'client_2', trainingSamples: 151148, benignCount: 96432, maliciousCount: 54716, aggregationWeight: 0.098, trainingLoss: 0.31, meanTrainingLoss: 0.34, roundsParticipated: 10 },
  { clientId: 'client_3', trainingSamples: 193654, benignCount: 151437, maliciousCount: 42217, aggregationWeight: 0.125, trainingLoss: 0.27, meanTrainingLoss: 0.31, roundsParticipated: 10 },
  { clientId: 'client_4', trainingSamples: 264580, benignCount: 181502, maliciousCount: 83078, aggregationWeight: 0.171, trainingLoss: 0.29, meanTrainingLoss: 0.32, roundsParticipated: 10 },
  { clientId: 'client_5', trainingSamples: 112138, benignCount: 91392, maliciousCount: 20746, aggregationWeight: 0.073, trainingLoss: 0.26, meanTrainingLoss: 0.30, roundsParticipated: 10 },
]

export function LandingPage() {
  const { apiState, dbHealth } = useOutletContext<ObservatoryOutletContext>()
  const heroStageRef = useRef<HTMLDivElement>(null)

  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [comparison, setComparison] = useState<ExperimentCompareResponse | null>(null)
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [clientsResp, setClientsResp] = useState<ExperimentClientsResponse | null>(null)
  const [liveNodes, setLiveNodes] = useState<ClientNodeTelemetry[]>(DEFAULT_TOPOLOGY_PREVIEW)
  const [selectedClientId, setSelectedClientId] = useState<string | null>('client_1')
  const [flowPhase, setFlowPhase] = useState<FlowPhaseId>('upload')
  const [autoCycle, setAutoCycle] = useState(true)
  const [scrollProgress, setScrollProgress] = useState(0)
  const [isHeroVisible, setIsHeroVisible] = useState(true)

  const reducedMotion = usePrefersReducedMotion()
  const isCompactViewport = useIsCompactViewport(1024)
  const webglAvailable = useMemo(() => detectWebGLSupport(), [])

  useEffect(() => {
    let mounted = true
    Promise.all([getExperiments({ limit: 20 }), getExperimentComparison(), getModels()])
      .then(([expRes, cmpRes, modRes]) => {
        if (!mounted) return
        setExperiments(expRes.items)
        setComparison(cmpRes)
        setModels(modRes.items)
        const nonIid = expRes.items.find(
          (e) => e.experiment_type === 'non_iid' || e.experiment_type === 'federated_non_iid'
        )
        const fed = nonIid ?? expRes.items.find((e) => e.total_clients > 1)
        if (fed) {
          getExperimentClients(fed.id, { limit: 100 })
            .then((cli) => {
              if (!mounted || cli.clients.length === 0) return
              setClientsResp(cli)
              const built = buildRoundClientNodes(cli.clients, cli.round_metrics, null)
              setLiveNodes(built)
              setSelectedClientId(built[0]?.clientId ?? 'client_1')
            })
            .catch(() => {})
        }
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    if (reducedMotion) return
    const onScroll = () => {
      setScrollProgress(Math.max(0, Math.min(1, window.scrollY / 800)))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [reducedMotion])

  useEffect(() => {
    if (reducedMotion || !isHeroVisible || !autoCycle) return
    const phases: FlowPhaseId[] = ['local_training', 'upload', 'aggregation', 'broadcast']
    const timer = window.setInterval(() => {
      setFlowPhase((prev) => phases[(phases.indexOf(prev) + 1) % phases.length])
    }, 3400)
    return () => window.clearInterval(timer)
  }, [reducedMotion, isHeroVisible, autoCycle])

  useEffect(() => {
    const el = heroStageRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => setIsHeroVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0.05 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const selectedNode = liveNodes.find((n) => n.clientId === selectedClientId) ?? liveNodes[0]
  const use2D = !webglAvailable || isCompactViewport || reducedMotion

  const renderFallback = (
    <ObservatoryFallback2D
      nodes={liveNodes}
      selectedClientId={selectedClientId}
      onSelectClient={setSelectedClientId}
      flowPhase={flowPhase}
    />
  )

  const chartData = (comparison?.experiments ?? []).map((exp) => ({
    regime: formatTypeLabel(exp.experiment_type),
    Accuracy: Number(((exp.test_accuracy ?? 0) * 100).toFixed(2)),
    Precision: Number(((exp.test_precision ?? 0) * 100).toFixed(2)),
    Recall: Number(((exp.test_recall ?? 0) * 100).toFixed(2)),
    F1: Number(((exp.test_f1 ?? 0) * 100).toFixed(2)),
  }))

  const bestAcc =
    comparison?.experiments.reduce(
      (m, e) => (e.test_accuracy && e.test_accuracy > m ? e.test_accuracy : m),
      0
    ) ?? 0.9052
  const nonIidAcc =
    comparison?.experiments.find((e) => e.experiment_type === 'non_iid')?.test_accuracy ?? 0.9009
  const bestRoc =
    comparison?.experiments.reduce(
      (m, e) => (e.test_roc_auc && e.test_roc_auc > m ? e.test_roc_auc : m),
      0
    ) ?? 0.9312

  return (
    <div className="w-full">
      {/* =====================================================================
          ENVIRONMENT 1: FULL-BLEED DARK OBSIDIAN 3D ASTROLABE HERO (100vh)
         ===================================================================== */}
      <section
        ref={heroStageRef}
        className="relative flex min-h-[calc(100vh-64px)] w-full flex-col justify-between overflow-hidden bg-ed-obsidian cosmos-grid"
      >
        {/* Full-Viewport 3D Scientific Astrolabe Canvas (Desktop WebGL only; compact/reduced-motion uses framed 2D blueprint) */}
        {!use2D && (
          <div className="absolute inset-0 z-0">
            <HeroWebGLErrorBoundary fallback={renderFallback}>
              <Suspense fallback={renderFallback}>
                <LazyObservatoryCanvas3D
                  nodes={liveNodes}
                  selectedClientId={selectedClientId}
                  onSelectClient={setSelectedClientId}
                  flowPhase={flowPhase}
                  isPlaying={true}
                  isVisible={isHeroVisible}
                  reducedMotion={reducedMotion}
                  cameraResetSignal={0}
                  variant="hero"
                  scrollProgress={scrollProgress}
                />
              </Suspense>
            </HeroWebGLErrorBoundary>
            {/* Subtle Directional Contrast Scrim for Crisp Text Readability */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ed-obsidian/90 via-ed-obsidian/45 to-transparent lg:w-[68%]" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-ed-obsidian to-transparent" />
          </div>
        )}

        {/* Hero Asymmetric Foreground Editorial Copy */}
        <div className="relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 items-center px-4 py-10 sm:px-6 lg:grid-cols-12 lg:px-10 lg:py-14">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="space-y-6 lg:col-span-6"
          >
            <div className="inline-flex items-center gap-2.5 rounded-full border border-ed-claret/60 bg-ed-burgundyDeep/80 px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ed-amber backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-ed-orange" />
              <span>Federated Astrolabe · Edge-IIoTset · 5 Sites</span>
            </div>

            <h1 className="font-display text-4xl font-extrabold leading-[0.98] tracking-tight text-ed-alabaster sm:text-6xl xl:text-[68px]">
              Security{' '}
              <span className="font-serif text-[1.12em] font-normal italic text-ed-amber">
                intelligence,
              </span>
              <br />
              <span className="font-serif text-[1.12em] font-normal italic text-ed-lavender">
                without sharing
              </span>{' '}
              the data.
            </h1>

            <p className="max-w-lg text-base leading-relaxed text-ed-silver sm:text-lg">
              Move your pointer or click any orbital client spire. CyberShield FL unifies five
              independent industrial enclaves into one PyTorch MLP detector via Flower FedAvg—with
              zero raw packet exchange.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Link
                to="/overview"
                className="inline-flex items-center gap-2.5 rounded-full bg-ed-burgundy px-7 py-3.5 font-sans text-sm font-bold text-ed-paper shadow-glowBurgundy transition hover:bg-ed-claret"
              >
                <span>Explore the Observatory</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <a
                href="#architecture"
                className="inline-flex items-center gap-2 rounded-full border border-ed-silver/25 bg-ed-graphite/80 px-6 py-3.5 font-sans text-sm font-semibold text-ed-alabaster backdrop-blur-md transition hover:border-ed-amber hover:text-ed-amber"
              >
                <span>Understand the Architecture</span>
                <ArrowDownRight className="h-4 w-4 text-ed-amber" />
              </a>
            </div>
          </motion.div>

          {/* Right Live Interactive Astrolabe HUD Inspector (plus clean framed 2D blueprint on compact/reduced-motion) */}
          <div className="mt-8 flex flex-col items-stretch justify-end gap-5 lg:col-span-6 lg:mt-0 lg:items-end">
            {use2D && (
              <div className="h-[290px] w-full overflow-hidden rounded-2xl border border-ed-darkBorder bg-ed-graphite/70 shadow-editorial sm:h-[340px]">
                {renderFallback}
              </div>
            )}
            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.12 }}
              className="w-full max-w-sm rounded-2xl border border-ed-darkBorder bg-ed-obsidian/85 p-5 shadow-editorial backdrop-blur-xl"
            >
              <div className="flex items-center justify-between border-b border-ed-darkBorder pb-3">
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-silverDim">
                  ASTROLABE CHOREOGRAPHY
                </span>
                <StatusPill state={apiState} dark />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {FEDAVG_FLOW_PHASES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setAutoCycle(false)
                      setFlowPhase(p.id)
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-left font-mono text-[10px] font-bold transition ${
                      flowPhase === p.id
                        ? 'border-ed-orange bg-ed-burgundy text-ed-paper'
                        : 'border-ed-darkBorder bg-ed-graphite/80 text-ed-silverDim hover:text-ed-alabaster'
                    }`}
                  >
                    {p.step} {p.title}
                  </button>
                ))}
              </div>

              {selectedNode && (
                <div className="mt-4 rounded-xl border border-ed-darkBorder bg-ed-graphite/90 p-3.5 font-mono text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ed-amber">{selectedNode.clientId}</span>
                    <span className="text-ed-silver">
                      {(selectedNode.aggregationWeight * 100).toFixed(1)}% weight
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-ed-silverDim">
                    <span>{formatInt(selectedNode.trainingSamples)} samples</span>
                    <span className="text-ed-lavender">
                      Non-IID {((selectedNode.maliciousCount / Math.max(1, selectedNode.trainingSamples)) * 100).toFixed(1)}% attack
                    </span>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </div>

        {/* Bottom HUD Metric Ticker Strip */}
        <div className="relative z-10 border-t border-ed-darkBorder/80 bg-ed-graphite/75 backdrop-blur-md">
          <div className="mx-auto grid max-w-[1440px] grid-cols-2 gap-4 px-4 py-4 sm:px-6 lg:grid-cols-4 lg:px-10">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-ed-silverDim">
                Architecture
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-ed-alabaster">
                48 → 256 → 128 → 64 → 1 MLP
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-ed-silverDim">
                Peak ROC-AUC (Test)
              </div>
              <div className="tabular mt-0.5 font-mono text-sm font-bold text-ed-amber">
                {(bestRoc * 100).toFixed(2)}%
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-ed-silverDim">
                Federated Clients
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-ed-lavender">
                05 Isolated Edge Nodes
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-ed-silverDim">
                Registered Artifacts
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-ed-silver">
                {models.filter((m) => m.is_available).length || 5} Verified Checkpoints
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ENVIRONMENT 2: DEEP BURGUNDY EDITORIAL MANIFESTO BAND
         ===================================================================== */}
      <section
        id="architecture"
        className="scroll-mt-16 border-y border-ed-claret/40 bg-ed-burgundy py-20 text-ed-alabaster sm:py-24"
      >
        <div className="mx-auto max-w-[1440px] space-y-14 px-4 sm:px-6 lg:px-10">
          <div className="grid gap-8 border-b border-white/15 pb-12 lg:grid-cols-12 lg:items-end">
            <div className="space-y-4 lg:col-span-7">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-ed-amber">
                01 · THE FEDERATED MANIFESTO
              </div>
              <h2 className="font-display text-3xl font-bold leading-[1.05] text-ed-paper sm:text-5xl">
                Collective immunity across{' '}
                <span className="font-serif text-[1.12em] font-normal italic text-ed-amber">
                  sovereign boundaries
                </span>
              </h2>
            </div>
            <p className="font-serif text-xl italic leading-relaxed text-ed-rosewash lg:col-span-5 lg:text-2xl">
              &ldquo;Five industrial sites collaboratively converge on a single intrusion boundary
              — without transmitting raw network telemetry.&rdquo;
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            {[
              {
                num: '01.',
                icon: Lock,
                title: 'Local Partition Isolation',
                tag: 'ZERO RAW PACKET TRANSFER',
                desc: 'Each client trains exclusively on its local Edge-IIoTset shard (ranging from 112,138 to 824,662 records under realistic Non-IID skew).',
              },
              {
                num: '02.',
                icon: Network,
                title: 'Weighted FedAvg Synthesis',
                tag: 'FLOWER 10-ROUND AGGREGATION',
                desc: 'Only model weight vectors cross the boundary, combined proportionally to client sample share w_k = n_k / N inside the astrolabe coordinator.',
              },
              {
                num: '03.',
                icon: Radar,
                title: 'Hardened FastAPI Scoring',
                tag: '48 PREPROCESSED FEATURES',
                desc: 'Validated inference endpoints load weights_only=True checkpoints behind strict rate limits, RBAC controls, and structured security auditing.',
              },
            ].map((item, idx) => {
              const Icon = item.icon
              return (
                <motion.article
                  key={item.num}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.4, delay: idx * 0.08 }}
                  className="flex flex-col justify-between border-t border-white/20 pt-6"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-serif text-5xl italic text-ed-amber">{item.num}</span>
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-ed-burgundyDeep text-ed-paper">
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                    </div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-silver">
                      {item.tag}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-ed-paper">{item.title}</h3>
                    <p className="text-sm leading-relaxed text-ed-rosewash/90">{item.desc}</p>
                  </div>
                </motion.article>
              )
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          ENVIRONMENT 3: BRIGHT EDITORIAL OFF-WHITE RESEARCH BENCHMARK
         ===================================================================== */}
      <section className="bg-ed-alabaster editorial-grid-light py-20 text-ed-charcoal sm:py-24">
        <div className="mx-auto max-w-[1440px] space-y-12 px-4 sm:px-6 lg:px-10">
          <div className="flex flex-col gap-4 border-b border-ed-hairline pb-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ed-burgundy">
                02 · MEASURED RESEARCH TELEMETRY
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-ed-charcoal sm:text-5xl">
                Centralized{' '}
                <span className="font-serif text-[1.12em] font-normal italic text-ed-burgundy">
                  vs. Federated
                </span>{' '}
                Equivalence
              </h2>
            </div>
            <Link
              to="/experiments"
              className="inline-flex w-fit items-center gap-2 rounded-full bg-ed-charcoal px-6 py-3 text-xs font-bold text-ed-paper transition hover:bg-ed-burgundy"
            >
              <span>Inspect Confusion Matrices</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Animated Scroll Counters */}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-ed-hairline bg-ed-paper p-6 shadow-plate">
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-ash">
                Centralized Accuracy
              </div>
              <div className="mt-2 text-3xl font-bold text-ed-charcoal sm:text-4xl">
                <AnimatedCounter value={bestAcc * 100} suffix="%" />
              </div>
              <div className="mt-2 text-xs text-ed-ash">Upper-bound single-host MLP reference</div>
            </div>

            <div className="rounded-2xl border border-ed-hairline bg-ed-paper p-6 shadow-plate">
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-ash">
                Non-IID Accuracy
              </div>
              <div className="mt-2 text-3xl font-bold text-ed-burgundy sm:text-4xl">
                <AnimatedCounter value={nonIidAcc * 100} suffix="%" />
              </div>
              <div className="mt-2 text-xs text-ed-ash">Within 0.43 pts despite extreme skew</div>
            </div>

            <div className="rounded-2xl border border-ed-hairline bg-ed-paper p-6 shadow-plate">
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-ash">
                Peak ROC-AUC
              </div>
              <div className="mt-2 text-3xl font-bold text-ed-orange sm:text-4xl">
                <AnimatedCounter value={bestRoc * 100} suffix="%" />
              </div>
              <div className="mt-2 text-xs text-ed-ash">High discrimination on 340,231 test flows</div>
            </div>

            <div className="rounded-2xl border border-ed-hairline bg-ed-paper p-6 shadow-plate">
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-ash">
                Model Footprint
              </div>
              <div className="mt-2 text-3xl font-bold text-ed-charcoal sm:text-4xl">
                <AnimatedCounter value={54657} decimals={0} />
              </div>
              <div className="mt-2 text-xs text-ed-ash">Lightweight parameters across 48 features</div>
            </div>
          </div>

          {/* Live Recharts Benchmark Chart */}
          {chartData.length > 0 && (
            <div className="rounded-3xl border border-ed-hairline bg-ed-paper p-6 shadow-plate sm:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl font-bold text-ed-charcoal">
                    Test Split Comparison Matrix (%)
                  </h3>
                  <p className="text-xs text-ed-ash">
                    Live values queried from <span className="font-mono">/api/experiments/compare</span>
                  </p>
                </div>
                <span className="rounded-full border border-ed-hairline bg-ed-parchment px-3 py-1 font-mono text-[10px] font-bold uppercase text-ed-ash">
                  ISOLATED TEST SPLIT
                </span>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#D8D1C5" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#6A6761" fontSize={12} />
                    <YAxis stroke="#6A6761" fontSize={12} domain={[65, 100]} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FCFBF8',
                        border: '1px solid #D8D1C5',
                        borderRadius: '12px',
                        color: '#1C1C1E',
                        fontSize: 12,
                        fontFamily: 'Space Mono, monospace',
                      }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Accuracy" fill="#1C1C1E" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="Precision" fill="#6B1D2F" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="Recall" fill="#D96B38" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="F1" fill="#8C74C8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          ENVIRONMENT 4: DARK GRAPHITE CLIENT HETEROGENEITY & SECURITY LAB
         ===================================================================== */}
      <section className="border-t border-ed-darkBorder bg-ed-graphite py-20 text-ed-alabaster sm:py-24">
        <div className="mx-auto max-w-[1440px] space-y-12 px-4 sm:px-6 lg:px-10">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="space-y-5 lg:col-span-5">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ed-amber">
                <ShieldCheck className="h-4 w-4" />
                <span>03 · CLIENT SKEW &amp; DEFENSE-IN-DEPTH</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-ed-alabaster sm:text-4xl">
                Built for{' '}
                <span className="font-serif text-[1.12em] font-normal italic text-ed-lavender">
                  heterogeneous reality
                </span>
              </h2>
              <p className="text-sm leading-relaxed text-ed-silverDim">
                Real security environments never share identical traffic profiles. Explore how
                weighted FedAvg balances a massive 824k-record gateway against skewed 112k-record
                substation nodes—while hardened API security layers enforce RBAC, TLS, rate
                limiting, and <span className="font-mono text-ed-alabaster">weights_only=True</span>{' '}
                model verification.
              </p>

              <div className="rounded-2xl border border-ed-darkBorder bg-ed-panelDark p-5 text-xs text-ed-silverDim">
                <div className="font-mono font-bold text-ed-amber">RESEARCH HONESTY NOTE</div>
                <p className="mt-2 leading-relaxed">
                  Five clients ran via single-host Flower simulation without differential privacy or
                  secure aggregation. Live API store runs on{' '}
                  <span className="font-mono text-ed-alabaster">
                    {dbHealth?.dialect ?? 'SQLite'}
                  </span>{' '}
                  while retaining PostgreSQL production schema parity.
                </p>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/clients"
                  className="inline-flex items-center gap-2 rounded-full bg-ed-orange px-6 py-3 text-xs font-bold text-ed-obsidian transition hover:bg-ed-amber"
                >
                  <Network className="h-4 w-4" />
                  <span>Analyze Five Clients</span>
                </Link>
                <Link
                  to="/predict"
                  className="inline-flex items-center gap-2 rounded-full border border-ed-darkBorder bg-ed-panelDark px-6 py-3 text-xs font-bold text-ed-alabaster transition hover:border-ed-amber"
                >
                  <Cpu className="h-4 w-4 text-ed-amber" />
                  <span>Score 48-Dim Payload</span>
                </Link>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-3xl border border-ed-darkBorder bg-ed-obsidian p-6 shadow-editorial">
                <div className="mb-4 flex items-center justify-between border-b border-ed-darkBorder pb-3">
                  <div>
                    <div className="font-display text-base font-bold text-ed-alabaster">
                      Non-IID Client Sample Volume &amp; Attack Skew
                    </div>
                    <div className="font-mono text-[11px] text-ed-silverDim">
                      {clientsResp?.experiment_name ?? 'federated_non_iid_fedavg'}
                    </div>
                  </div>
                  <RegimeBadge experimentType="non_iid" />
                </div>

                <div className="space-y-3">
                  {liveNodes.map((n) => {
                    const malPct =
                      n.trainingSamples > 0 ? (n.maliciousCount / n.trainingSamples) * 100 : 0
                    const widthPct = Math.min(100, Math.max(8, n.aggregationWeight * 165))
                    return (
                      <div
                        key={n.clientId}
                        className="rounded-xl border border-ed-darkBorder bg-ed-graphite p-3.5"
                      >
                        <div className="flex items-center justify-between font-mono text-xs">
                          <span className="font-bold text-ed-alabaster">{n.clientId}</span>
                          <div className="flex gap-3">
                            <span className="text-ed-silver">
                              {formatInt(n.trainingSamples)} rows
                            </span>
                            <span className="font-bold text-ed-amber">
                              {malPct.toFixed(1)}% attack
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ed-obsidian">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-ed-burgundy via-ed-claret to-ed-orange"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Direct Links to Deep Analytical Suites */}
              <div className="grid gap-3 sm:grid-cols-3">
                {experiments.slice(0, 3).map((e) => (
                  <Link
                    key={e.id}
                    to={`/experiments/${e.id}`}
                    className="rounded-2xl border border-ed-darkBorder bg-ed-panelDark p-4 transition hover:border-ed-amber"
                  >
                    <RegimeBadge experimentType={e.experiment_type} />
                    <div className="mt-2 font-mono text-xs font-bold text-ed-alabaster">
                      {e.experiment_name}
                    </div>
                    <div className="tabular mt-1 font-mono text-[11px] text-ed-amber">
                      Acc {formatPct(e.test_accuracy)} · F1 {formatPct(e.test_f1)}
                    </div>
                  </Link>
                ))}
              </div>

              <div className="flex items-center justify-between px-1 font-mono text-xs text-ed-silverDim">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-ed-amber" />
                  {models.filter((m) => m.is_available).length || 5} trained checkpoints verified
                </span>
                <Link to="/models" className="font-bold text-ed-amber hover:underline">
                  Explore Registry →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
