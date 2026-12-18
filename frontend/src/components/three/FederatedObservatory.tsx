import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pause, Play, RotateCcw, Server, ShieldAlert } from 'lucide-react'
import type { ClientAggregate, ClientRoundMetric, RoundMetric } from '../../types/api'
import { formatInt, formatNum, formatPct } from '../../constants/features'
import {
  detectWebGLSupport,
  useIsCompactViewport,
  usePrefersReducedMotion,
} from '../../utils/webgl'
import { SplitBadge } from '../common/ObservatoryUI'
import { ObservatoryFallback2D } from './ObservatoryFallback2D'
import {
  FEDAVG_FLOW_PHASES,
  buildRoundClientNodes,
  type FlowPhaseId,
} from './observatoryTypes'

const LazyObservatoryCanvas3D = lazy(() => import('./ObservatoryCanvas3D'))

class WebGLErrorBoundary extends Component<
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
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

export interface FederatedObservatoryProps {
  regime: 'iid' | 'non_iid'
  onRegimeChange?: (regime: 'iid' | 'non_iid') => void
  experimentName: string
  clients: ClientAggregate[]
  roundMetrics: ClientRoundMetric[]
  rounds: RoundMetric[]
  compact?: boolean
}

export function FederatedObservatory({
  regime,
  onRegimeChange,
  experimentName,
  clients,
  roundMetrics,
  rounds,
}: FederatedObservatoryProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isVisible, setIsVisible] = useState(true)
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    clients[0]?.client_id ?? 'client_1'
  )
  const [flowPhase, setFlowPhase] = useState<FlowPhaseId>('upload')
  const [isPlaying, setIsPlaying] = useState(true)
  const [cameraResetSignal, setCameraResetSignal] = useState(0)
  const [force2D, setForce2D] = useState(false)

  const reducedMotion = usePrefersReducedMotion()
  const isCompactViewport = useIsCompactViewport(768)
  const webglAvailable = useMemo(() => detectWebGLSupport(), [])

  const availableRoundNums = useMemo(
    () =>
      Array.from(new Set(roundMetrics.map((m) => m.round_number)))
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
    [roundMetrics]
  )

  const [selectedRound, setSelectedRound] = useState<number | null>(null)
  const activeRound =
    selectedRound !== null && availableRoundNums.includes(selectedRound)
      ? selectedRound
      : (availableRoundNums[availableRoundNums.length - 1] ?? null)

  useEffect(() => {
    if (clients.length > 0 && !clients.some((c) => c.client_id === selectedClientId)) {
      setSelectedClientId(clients[0].client_id)
    }
  }, [clients, selectedClientId])

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries[0]?.isIntersecting ?? true)
      },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const nodes = useMemo(
    () => buildRoundClientNodes(clients, roundMetrics, activeRound),
    [clients, roundMetrics, activeRound]
  )

  const selectedNode = nodes.find((n) => n.clientId === selectedClientId) ?? nodes[0] ?? null
  const activeRoundSummary = rounds.find((r) => r.round_number === activeRound)
  const use2DFallback = !webglAvailable || force2D || isCompactViewport || reducedMotion

  const renderFallback = (
    <ObservatoryFallback2D
      nodes={nodes}
      selectedClientId={selectedClientId}
      onSelectClient={setSelectedClientId}
      flowPhase={flowPhase}
    />
  )

  return (
    <div
      ref={containerRef}
      className="overflow-hidden rounded-3xl border border-cs-border bg-cs-paper shadow-soft"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cs-border bg-cs-ivory/70 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-display text-sm font-bold text-cs-charcoal sm:text-base">
            Federated Network Topology
          </span>
          <SplitBadge split="Conceptual Flow" />
          <span className="font-mono text-[11px] text-cs-graphite">{experimentName}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRegimeChange && (
            <div className="inline-flex rounded-full border border-cs-border bg-cs-stone/70 p-0.5">
              {(['iid', 'non_iid'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRegimeChange(r)}
                  className={`rounded-full px-3 py-1 font-mono text-xs font-medium transition-colors ${
                    regime === r
                      ? 'bg-cs-charcoal text-cs-paper'
                      : 'text-cs-graphite hover:text-cs-charcoal'
                  }`}
                >
                  {r === 'iid' ? 'IID' : 'Non-IID'}
                </button>
              ))}
            </div>
          )}

          {webglAvailable && !isCompactViewport && !reducedMotion && (
            <>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-full border border-cs-border bg-cs-paper px-3 py-1 text-xs font-medium text-cs-charcoal transition hover:bg-cs-lime"
                aria-label={isPlaying ? 'Pause 3D flow animation' : 'Play 3D flow animation'}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              {!force2D && (
                <button
                  type="button"
                  onClick={() => setCameraResetSignal((s) => s + 1)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cs-border bg-cs-paper px-3 py-1 text-xs font-medium text-cs-charcoal transition hover:bg-cs-stone"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset View
                </button>
              )}

              <button
                type="button"
                onClick={() => setForce2D((v) => !v)}
                className="rounded-full border border-cs-border bg-cs-paper px-3 py-1 font-mono text-[11px] text-cs-graphite transition hover:text-cs-charcoal"
              >
                {force2D ? '3D View' : '2D View'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Split: 3D/2D Viewport + Synchronized Control & Measured Telemetry Drawer */}
      <div className="grid lg:grid-cols-12">
        <div className="relative h-[320px] bg-cs-stone sm:h-[400px] lg:col-span-7 lg:h-[460px]">
          {nodes.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-cs-graphite">
              No federated client partitions loaded.
            </div>
          ) : use2DFallback ? (
            renderFallback
          ) : (
            <WebGLErrorBoundary fallback={renderFallback}>
              <Suspense fallback={renderFallback}>
                <LazyObservatoryCanvas3D
                  nodes={nodes}
                  selectedClientId={selectedClientId}
                  onSelectClient={setSelectedClientId}
                  flowPhase={flowPhase}
                  isPlaying={isPlaying}
                  isVisible={isVisible}
                  reducedMotion={reducedMotion}
                  cameraResetSignal={cameraResetSignal}
                  selectedRoundSummary={activeRoundSummary}
                />
              </Suspense>
            </WebGLErrorBoundary>
          )}

          {/* Non-intrusive Corner Caption */}
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-cs-border bg-cs-paper/90 px-3 py-1 font-mono text-[10px] text-cs-graphite shadow-sm">
            {use2DFallback
              ? isCompactViewport
                ? 'Simplified 2D schematic on compact viewport'
                : reducedMotion
                  ? 'Reduced-motion 2D mode'
                  : '2D Schematic Mode'
              : 'Drag to orbit · Scroll to zoom · Click client monolith to inspect'}
          </div>
        </div>

        {/* Synchronized Accessible HTML Controls & Measured Experiment Readout */}
        <div className="flex flex-col justify-between border-t border-cs-border bg-cs-paper p-5 lg:col-span-5 lg:border-l lg:border-t-0">
          <div className="space-y-4">
            {/* FedAvg Round Selector */}
            {availableRoundNums.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-cs-charcoal">Federated Round</span>
                  <span className="tabular font-mono font-semibold text-cs-forest">
                    Round {activeRound ?? '—'} of {availableRoundNums.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableRoundNums.map((rNum) => (
                    <button
                      key={rNum}
                      type="button"
                      onClick={() => setSelectedRound(rNum)}
                      className={`tabular rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                        activeRound === rNum
                          ? 'border-cs-forest bg-cs-lime text-cs-charcoal'
                          : 'border-cs-border bg-cs-ivory text-cs-graphite hover:text-cs-charcoal'
                      }`}
                    >
                      R{rNum}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Conceptual Aggregation Flow Stepper */}
            <div>
              <div className="mb-2 font-display text-xs font-bold text-cs-charcoal">
                FedAvg Protocol Phase (Conceptual Animation)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FEDAVG_FLOW_PHASES.map((phase) => (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => setFlowPhase(phase.id)}
                    className={`rounded-2xl border px-3 py-2 text-left text-[11px] transition-colors ${
                      flowPhase === phase.id
                        ? 'border-cs-forest bg-cs-stone text-cs-charcoal font-semibold'
                        : 'border-cs-border bg-cs-ivory/60 text-cs-graphite hover:text-cs-charcoal'
                    }`}
                  >
                    <span className="font-mono text-cs-forest">{phase.step}</span> {phase.title}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-cs-graphite">
                {FEDAVG_FLOW_PHASES.find((p) => p.id === flowPhase)?.description}
              </p>
            </div>

            {/* Accessible Keyboard Client Selector */}
            <div>
              <div className="mb-2 font-display text-xs font-bold text-cs-charcoal">
                Inspect Client Partition (Measured Data)
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {nodes.map((node) => (
                  <button
                    key={node.clientId}
                    type="button"
                    onClick={() => setSelectedClientId(node.clientId)}
                    className={`rounded-full border px-2 py-1.5 font-mono text-[11px] font-medium transition-colors ${
                      selectedNode?.clientId === node.clientId
                        ? 'border-cs-charcoal bg-cs-charcoal text-cs-paper'
                        : 'border-cs-border bg-cs-ivory text-cs-graphite hover:text-cs-charcoal'
                    }`}
                  >
                    {node.clientId.replace('client_', 'C')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Measured Node Readout */}
          {selectedNode && (
            <div className="mt-4 rounded-2xl border border-cs-border bg-cs-ivory p-4">
              <div className="flex items-center justify-between border-b border-cs-border pb-2.5">
                <div className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-cs-forest" />
                  <span className="font-mono text-xs font-semibold text-cs-charcoal">
                    {selectedNode.clientId}
                  </span>
                </div>
                <span className="tabular rounded-full bg-cs-lime px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cs-charcoal">
                  Weight {formatPct(selectedNode.aggregationWeight)}
                </span>
              </div>

              <dl className="tabular mt-3 grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs">
                <dt className="text-cs-graphite">Samples</dt>
                <dd className="text-right font-medium text-cs-charcoal">
                  {formatInt(selectedNode.trainingSamples)}
                </dd>
                <dt className="text-cs-graphite">Benign / Attack</dt>
                <dd className="text-right font-medium text-cs-charcoal">
                  <span className="text-cs-forest">{formatInt(selectedNode.benignCount)}</span>
                  {' / '}
                  <span className="text-cs-persimmon">
                    {formatInt(selectedNode.maliciousCount)}
                  </span>
                </dd>
                <dt className="text-cs-graphite">Round {activeRound ?? '—'} Loss</dt>
                <dd className="text-right text-cs-charcoal">
                  {formatNum(selectedNode.trainingLoss)}
                </dd>
                <dt className="text-cs-graphite">Global Val F1 (R{activeRound ?? '—'})</dt>
                <dd className="text-right font-semibold text-cs-forest">
                  {formatPct(activeRoundSummary?.f1_score)}
                </dd>
              </dl>
            </div>
          )}

          <div className="mt-3 flex items-center gap-2 text-[11px] text-cs-graphite">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-cs-persimmon" />
            <span>Single-host 5-client simulation; raw records never leave partitions.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
