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
      className="overflow-hidden rounded-lg border border-obs-border bg-obs-panel"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-obs-border bg-obs-base px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-sm font-bold text-white">
            Federated Network Topology
          </span>
          <SplitBadge split="Conceptual Flow" />
          <span className="font-mono text-[11px] text-obs-muted">{experimentName}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRegimeChange && (
            <div className="inline-flex rounded border border-obs-border bg-obs-panel p-0.5">
              {(['iid', 'non_iid'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRegimeChange(r)}
                  className={`rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                    regime === r
                      ? 'bg-obs-cyan text-obs-void'
                      : 'text-obs-muted hover:text-white'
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
                className="inline-flex items-center gap-1 rounded border border-obs-border bg-obs-panel px-2.5 py-1 text-xs font-medium text-white hover:border-obs-cyan/50"
                aria-label={isPlaying ? 'Pause 3D flow animation' : 'Play 3D flow animation'}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              {!force2D && (
                <button
                  type="button"
                  onClick={() => setCameraResetSignal((s) => s + 1)}
                  className="inline-flex items-center gap-1 rounded border border-obs-border bg-obs-panel px-2.5 py-1 text-xs font-medium text-white hover:border-obs-cyan/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset View
                </button>
              )}

              <button
                type="button"
                onClick={() => setForce2D((v) => !v)}
                className="rounded border border-obs-border bg-obs-panel px-2.5 py-1 font-mono text-[11px] text-obs-muted hover:text-white"
              >
                {force2D ? '3D View' : '2D View'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Split: 3D/2D Viewport + Synchronized Control & Measured Telemetry Drawer */}
      <div className="grid lg:grid-cols-12">
        <div className="relative h-[320px] bg-obs-void sm:h-[380px] lg:col-span-7 lg:h-[420px]">
          {nodes.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-obs-muted">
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
          <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-obs-border/80 bg-obs-void/85 px-2.5 py-1 font-mono text-[10px] text-obs-muted">
            {use2DFallback
              ? isCompactViewport
                ? 'Simplified 2D topology on compact screen'
                : reducedMotion
                  ? 'Reduced-motion 2D mode'
                  : '2D Topology Mode'
              : 'Drag to orbit · Scroll to zoom · Click client node to inspect'}
          </div>
        </div>

        {/* Synchronized Accessible HTML Controls & Measured Experiment Readout */}
        <div className="flex flex-col justify-between border-t border-obs-border bg-obs-panel p-4 lg:col-span-5 lg:border-l lg:border-t-0">
          <div className="space-y-4">
            {/* FedAvg Round Selector */}
            {availableRoundNums.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Federated Round</span>
                  <span className="tabular font-mono text-obs-cyan">
                    Round {activeRound ?? '—'} of {availableRoundNums.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {availableRoundNums.map((rNum) => (
                    <button
                      key={rNum}
                      type="button"
                      onClick={() => setSelectedRound(rNum)}
                      className={`tabular rounded border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                        activeRound === rNum
                          ? 'border-obs-cyan bg-obs-cyan/15 text-obs-cyan'
                          : 'border-obs-border bg-obs-base text-obs-muted hover:text-white'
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
              <div className="mb-1.5 text-xs font-semibold text-white">
                FedAvg Protocol Phase (Conceptual Animation)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {FEDAVG_FLOW_PHASES.map((phase) => (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => setFlowPhase(phase.id)}
                    className={`rounded border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                      flowPhase === phase.id
                        ? 'border-obs-cyan bg-obs-cyan/10 text-white'
                        : 'border-obs-border bg-obs-base text-obs-muted hover:text-white'
                    }`}
                  >
                    <span className="font-mono text-obs-cyan">{phase.step}</span> {phase.title}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-obs-muted">
                {FEDAVG_FLOW_PHASES.find((p) => p.id === flowPhase)?.description}
              </p>
            </div>

            {/* Accessible Keyboard Client Selector */}
            <div>
              <div className="mb-1.5 text-xs font-semibold text-white">
                Inspect Client Partition (Measured Data)
              </div>
              <div className="grid grid-cols-5 gap-1">
                {nodes.map((node) => (
                  <button
                    key={node.clientId}
                    type="button"
                    onClick={() => setSelectedClientId(node.clientId)}
                    className={`rounded border px-1.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                      selectedNode?.clientId === node.clientId
                        ? 'border-obs-cyan bg-obs-cyan text-obs-void'
                        : 'border-obs-border bg-obs-base text-obs-muted hover:text-white'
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
            <div className="mt-4 rounded border border-obs-border bg-obs-base p-3">
              <div className="flex items-center justify-between border-b border-obs-border pb-2">
                <div className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-obs-cyan" />
                  <span className="font-mono text-xs font-semibold text-white">
                    {selectedNode.clientId}
                  </span>
                </div>
                <span className="tabular font-mono text-xs font-semibold text-obs-cyan">
                  Weight {formatPct(selectedNode.aggregationWeight)}
                </span>
              </div>

              <dl className="tabular mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-xs">
                <dt className="text-obs-muted">Samples</dt>
                <dd className="text-right text-white">{formatInt(selectedNode.trainingSamples)}</dd>
                <dt className="text-obs-muted">Benign / Malicious</dt>
                <dd className="text-right text-white">
                  <span className="text-obs-benign">{formatInt(selectedNode.benignCount)}</span>
                  {' / '}
                  <span className="text-obs-warning">{formatInt(selectedNode.maliciousCount)}</span>
                </dd>
                <dt className="text-obs-muted">Round {activeRound ?? '—'} Loss</dt>
                <dd className="text-right text-white">{formatNum(selectedNode.trainingLoss)}</dd>
                <dt className="text-obs-muted">Global Val F1 (R{activeRound ?? '—'})</dt>
                <dd className="text-right text-obs-cyan">
                  {formatPct(activeRoundSummary?.f1_score)}
                </dd>
              </dl>
            </div>
          )}

          <div className="mt-3 flex items-center gap-2 text-[11px] text-obs-dim">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-obs-warning" />
            <span>Single-host 5-client simulation; raw records never leave partitions.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
