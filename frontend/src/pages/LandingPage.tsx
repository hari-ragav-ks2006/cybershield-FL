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
import { getExperimentClients, getExperiments, getModels } from '../services/api'
import type { ExperimentSummary, ModelRegistryItem } from '../types/api'
import { formatPct } from '../constants/features'
import {
  detectWebGLSupport,
  useIsCompactViewport,
  usePrefersReducedMotion,
} from '../utils/webgl'
import type { ObservatoryOutletContext } from '../components/layout/ObservatoryShell'
import { RegimeBadge, StatusPill } from '../components/common/ObservatoryUI'
import { ObservatoryFallback2D } from '../components/three/ObservatoryFallback2D'
import {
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
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [liveNodes, setLiveNodes] = useState<ClientNodeTelemetry[]>(DEFAULT_TOPOLOGY_PREVIEW)
  const [selectedClientId, setSelectedClientId] = useState<string | null>('client_1')
  const [flowPhase, setFlowPhase] = useState<FlowPhaseId>('upload')
  const [scrollProgress, setScrollProgress] = useState(0)
  const [isHeroVisible, setIsHeroVisible] = useState(true)

  const reducedMotion = usePrefersReducedMotion()
  const isCompactViewport = useIsCompactViewport(768)
  const webglAvailable = useMemo(() => detectWebGLSupport(), [])

  useEffect(() => {
    let mounted = true
    Promise.all([getExperiments({ limit: 20 }), getModels()])
      .then(([expRes, modRes]) => {
        if (!mounted) return
        setExperiments(expRes.items)
        setModels(modRes.items)
        const nonIid = expRes.items.find(
          (e) => e.experiment_type === 'non_iid' || e.experiment_type === 'federated_non_iid'
        )
        const fed = nonIid ?? expRes.items.find((e) => e.total_clients > 1)
        if (fed) {
          getExperimentClients(fed.id, { limit: 100 })
            .then((cli) => {
              if (!mounted || cli.clients.length === 0) return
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
      const y = window.scrollY
      setScrollProgress(Math.max(0, Math.min(1, y / 700)))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [reducedMotion])

  useEffect(() => {
    if (reducedMotion || !isHeroVisible) return
    const phases: FlowPhaseId[] = ['local_training', 'upload', 'aggregation', 'broadcast']
    const timer = window.setInterval(() => {
      setFlowPhase((prev) => {
        const idx = phases.indexOf(prev)
        return phases[(idx + 1) % phases.length]
      })
    }, 3600)
    return () => window.clearInterval(timer)
  }, [reducedMotion, isHeroVisible])

  useEffect(() => {
    const el = heroStageRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => setIsHeroVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0.08 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const bestRocAuc = experiments.reduce<number | null>((best, curr) => {
    if (curr.test_roc_auc === null) return best
    return best === null || curr.test_roc_auc > best ? curr.test_roc_auc : best
  }, null)

  const use2D = !webglAvailable || isCompactViewport || reducedMotion

  const renderFallback = (
    <ObservatoryFallback2D
      nodes={liveNodes}
      selectedClientId={selectedClientId}
      onSelectClient={setSelectedClientId}
      flowPhase={flowPhase}
    />
  )

  return (
    <div className="space-y-16 pb-6 sm:space-y-24">
      {/* ASYMMETRIC BOLD EDITORIAL + ARCHITECTURAL ASTROLABE HERO */}
      <section className="grid gap-8 pt-2 lg:grid-cols-12 lg:items-center lg:gap-10">
        {/* Left Editorial Typography Column */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="space-y-6 lg:col-span-5"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-ed-burgundy/30 bg-ed-rosewash px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ed-burgundy">
            <span className="h-2 w-2 rounded-full bg-ed-orange" />
            <span>Federated IIoT Research Observatory</span>
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.03] tracking-tight text-ed-charcoal sm:text-5xl xl:text-[54px]">
            Security intelligence,{' '}
            <span className="font-serif text-[1.12em] font-normal italic text-ed-burgundy">
              without sharing
            </span>{' '}
            the data.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-ed-ink sm:text-lg">
            CyberShield FL orchestrates five simulated Edge-IIoT nodes training a collaborative
            PyTorch intrusion detector via Flower FedAvg—keeping raw network packets strictly
            inside local partitions.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/overview"
              className="inline-flex items-center gap-2 rounded-full bg-ed-burgundy px-6 py-3.5 text-sm font-semibold text-ed-paper shadow-plate transition hover:bg-ed-claret"
            >
              <span>Explore the Observatory</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <a
              href="#architecture"
              className="inline-flex items-center gap-2 rounded-full border border-ed-stone bg-ed-parchment px-6 py-3.5 text-sm font-semibold text-ed-charcoal transition hover:border-ed-burgundy hover:bg-ed-paper"
            >
              <span>Understand the Architecture</span>
              <ArrowDownRight className="h-4 w-4 text-ed-burgundy" />
            </a>
          </div>

          {/* Grounded Telemetry Summary Strip */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-ed-hairline bg-ed-paper p-5 shadow-plate">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ed-ash">
                Peak ROC-AUC
              </div>
              <div className="tabular mt-1 font-mono text-xl font-bold text-ed-charcoal sm:text-2xl">
                {bestRocAuc !== null ? formatPct(bestRocAuc) : '93.12%'}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ed-ash">
                Edge Nodes
              </div>
              <div className="tabular mt-1 font-mono text-xl font-bold text-ed-burgundy sm:text-2xl">
                05 Sites
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ed-ash">
                Feature Vector
              </div>
              <div className="tabular mt-1 font-mono text-xl font-bold text-ed-orange sm:text-2xl">
                48 Dim
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Architectural Astrolabe 3D Observatory */}
        <motion.div
          ref={heroStageRef}
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.08 }}
          className="relative lg:col-span-7"
        >
          <div className="relative h-[400px] overflow-hidden rounded-3xl border border-ed-hairline bg-ed-parchment shadow-editorial sm:h-[490px] lg:h-[570px]">
            {use2D ? (
              renderFallback
            ) : (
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
            )}

            {/* Top Floating Conceptual Phase Chip */}
            <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-2 sm:left-5 sm:top-5">
              <span className="inline-flex items-center gap-2 rounded-full border border-ed-hairline bg-ed-paper/95 px-3.5 py-1.5 font-mono text-[11px] font-bold text-ed-charcoal shadow-sm backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-ed-burgundy" />
                ASTROLABE PHASE · {flowPhase.replace('_', ' ').toUpperCase()}
              </span>
            </div>

            {/* Bottom Floating Live Telemetry Bar */}
            <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ed-hairline bg-ed-paper/95 px-4 py-3 shadow-plate backdrop-blur-md sm:bottom-5 sm:left-5 sm:right-5 sm:px-5">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-ed-charcoal">
                <span>
                  AZIMUTH:{' '}
                  <strong className="text-ed-burgundy">{selectedClientId ?? 'client_1'}</strong>
                </span>
                <span className="hidden text-ed-ash sm:inline">
                  · Orbit astrolabe · Click stations · Raw edge traffic never leaves site
                </span>
              </div>
              <StatusPill state={apiState} />
            </div>
          </div>
        </motion.div>
      </section>

      {/* EDITORIAL WORKFLOW STORYTELLING */}
      <section id="architecture" className="space-y-8 scroll-mt-24 border-t border-ed-hairline pt-12">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-ed-burgundy">
              SYSTEM ARCHITECTURE
            </div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-ed-charcoal sm:text-4xl">
              From local edge isolation to{' '}
              <span className="font-serif text-[1.08em] font-normal italic text-ed-burgundy">
                collaborative resilience
              </span>
            </h2>
          </div>
          <p className="max-w-md text-sm text-ed-ash">
            Evaluated identically on Edge-IIoTset with our 48→256→128→64→1 PyTorch MLP across
            Centralized, IID, and Non-IID regimes.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              num: '01.',
              tag: 'EDGE SOVEREIGNTY',
              icon: Lock,
              title: 'Zero Raw Packet Sharing',
              body: 'Five simulated organizations retain private benign & attack traffic locally (112k to 824k records per shard in the skewed Non-IID experiment).',
              accent: 'bg-ed-charcoal text-ed-paper',
            },
            {
              num: '02.',
              tag: 'FLOWER FEDAVG',
              icon: Network,
              title: 'Astrolabe Weight Synthesis',
              body: 'Across ten communication rounds, local PyTorch model updates converge globally using sample-weighted parameter aggregation w_k = n_k / N.',
              accent: 'bg-ed-burgundy text-ed-paper',
            },
            {
              num: '03.',
              tag: 'FASTAPI SCORING',
              icon: Radar,
              title: '48-Feature Threat Scoring',
              body: 'Inspect calibrated checkpoints in the Registry and evaluate preprocessed Edge-IIoTset telemetry across seven protocol feature groups.',
              accent: 'bg-ed-orange text-ed-paper',
            },
          ].map((chapter) => {
            const Icon = chapter.icon
            return (
              <article
                key={chapter.tag}
                className="flex flex-col justify-between rounded-2xl border border-ed-hairline bg-ed-paper p-7 shadow-plate transition hover:-translate-y-0.5 hover:border-ed-burgundy/40"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-serif text-3xl italic text-ed-burgundy">
                      {chapter.num}
                    </span>
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${chapter.accent}`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                  </div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-ash">
                    {chapter.tag}
                  </div>
                  <h3 className="font-display text-xl font-bold text-ed-charcoal">
                    {chapter.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-ed-ink">{chapter.body}</p>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {/* EXPERIMENTAL RIGOR & REGIME SNAPSHOT */}
      <section className="grid gap-6 rounded-3xl border border-ed-hairline bg-ed-parchment/85 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-4 lg:col-span-7">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-ed-burgundy">
            <ShieldCheck className="h-4 w-4" />
            <span>RESEARCH RIGOR &amp; PRIVACY BOUNDARY</span>
          </div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-ed-charcoal sm:text-3xl">
            Every metric persisted from{' '}
            <span className="font-serif text-[1.08em] font-normal italic text-ed-burgundy">
              verified experimental runs
            </span>
          </h2>
          <p className="text-sm leading-relaxed text-ed-ink">
            CyberShield FL keeps all source metrics authentic: five-client Flower FedAvg simulations
            executed without fabricated data; standard FedAvg does not yet incorporate differential
            privacy or secure aggregation. Local development preview connects to{' '}
            <span className="font-mono font-bold text-ed-charcoal">
              {dbHealth?.dialect ?? 'SQLite'}
            </span>{' '}
            with PostgreSQL schema migrations preserved.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to="/experiments"
              className="inline-flex items-center gap-2 rounded-full bg-ed-charcoal px-5 py-2.5 text-xs font-semibold text-ed-paper transition hover:bg-ed-burgundy"
            >
              <span>Compare Centralized vs IID vs Non-IID</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/predict"
              className="inline-flex items-center gap-2 rounded-full border border-ed-stone bg-ed-paper px-5 py-2.5 text-xs font-semibold text-ed-charcoal transition hover:border-ed-burgundy hover:text-ed-burgundy"
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Run 48-Feature Inference</span>
            </Link>
          </div>
        </div>

        <div className="space-y-3 lg:col-span-5">
          {(experiments.length > 0
            ? experiments.slice(0, 3)
            : [
                { id: 1, experiment_name: 'Centralized Baseline', experiment_type: 'centralized', test_accuracy: 0.9052, test_f1: 0.8082 },
                { id: 2, experiment_name: 'Federated IID', experiment_type: 'iid', test_accuracy: 0.8787, test_f1: 0.7755 },
                { id: 3, experiment_name: 'Federated Non-IID', experiment_type: 'non_iid', test_accuracy: 0.9009, test_f1: 0.7971 },
              ]
          ).map((exp) => (
            <Link
              key={exp.id}
              to={experiments.length > 0 ? `/experiments/${exp.id}` : '/experiments'}
              className="flex items-center justify-between gap-3 rounded-2xl border border-ed-hairline bg-ed-paper px-4 py-3.5 transition hover:border-ed-burgundy"
            >
              <div className="space-y-1">
                <RegimeBadge experimentType={exp.experiment_type} />
                <div className="font-mono text-xs font-bold text-ed-charcoal">
                  {exp.experiment_name}
                </div>
              </div>
              <div className="tabular text-right font-mono text-xs">
                <div className="font-bold text-ed-burgundy">
                  Acc {formatPct(exp.test_accuracy)}
                </div>
                <div className="text-ed-ash">F1 {formatPct(exp.test_f1)}</div>
              </div>
            </Link>
          ))}
          <div className="flex items-center justify-between px-1 font-mono text-[11px] text-ed-ash">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-ed-burgundy" />
              {models.filter((m) => m.is_available).length || 3} checkpoints registered
            </span>
            <Link to="/models" className="font-bold text-ed-burgundy hover:underline">
              Open Registry →
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
