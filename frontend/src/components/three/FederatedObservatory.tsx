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
      className="overflow-hidden rounded-3xl border border-ed-darkBorder bg-ed-graphite text-ed-alabaster shadow-editorial"
    >
      {/* Obsidian Observatory Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ed-darkBorder bg-ed-obsidian px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-display text-sm font-bold text-ed-alabaster sm:text-base">
            Interactive Astrolabe Observatory
          </span>
          <SplitBadge split="Conceptual Flow" dark />
          <span className="font-mono text-[11px] text-ed-amber">{experimentName}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRegimeChange && (
            <div className="inline-flex rounded-full border border-ed-darkBorder bg-ed-graphite p-0.5">
              {(['iid', 'non_iid'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRegimeChange(r)}
                  className={`rounded-full px-3 py-1 font-mono text-xs font-bold transition-colors ${
                    regime === r
                      ? 'bg-ed-burgundy text-ed-paper'
                      : 'text-ed-silverDim hover:text-ed-alabaster'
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
                className="inline-flex items-center gap-1.5 rounded-full border border-ed-darkBorder bg-ed-panelDark px-3 py-1 text-xs font-medium text-ed-silver transition hover:border-ed-amber hover:text-ed-amber"
                aria-label={isPlaying ? 'Pause 3D astrolabe animation' : 'Play 3D astrolabe animation'}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              {!force2D && (
                <button
                  type="button"
                  onClick={() => setCameraResetSignal((s) => s + 1)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ed-darkBorder bg-ed-panelDark px-3 py-1 text-xs font-medium text-ed-silver transition hover:text-ed-alabaster"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset View
                </button>
              )}

              <button
                type="button"
                onClick={() => setForce2D((v) => !v)}
                className="rounded-full border border-ed-darkBorder bg-ed-panelDark px-3 py-1 font-mono text-[11px] text-ed-silverDim transition hover:text-ed-alabaster"
              >
                {force2D ? '3D Astrolabe' : '2D Schematic'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Split: 3D/2D Cosmic Viewport + Control & Telemetry Inspector */}
      <div className="grid lg:grid-cols-12">
        <div className="relative h-[340px] bg-ed-obsidian sm:h-[420px] lg:col-span-7 lg:h-[500px]">
          {nodes.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-ed-silverDim">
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

          <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-ed-darkBorder bg-ed-obsidian/90 px-3 py-1 font-mono text-[10px] text-ed-silver backdrop-blur-md">
            {use2DFallback
              ? isCompactViewport
                ? 'Simplified 2D astrolabe schematic on compact viewport'
                : reducedMotion
                  ? 'Reduced-motion 2D mode'
                  : '2D Blueprint Mode'
              : 'Drag to orbit · Scroll to zoom · Click spire to inspect partition'}
          </div>
        </div>

        {/* Dark Graphite Inspector Drawer */}
        <div className="flex flex-col justify-between border-t border-ed-darkBorder bg-ed-panelDark p-5 lg:col-span-5 lg:border-l lg:border-t-0">
          <div className="space-y-4">
            {availableRoundNums.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-ed-alabaster">Federated Round</span>
                  <span className="tabular font-mono font-bold text-ed-amber">
                    Round {activeRound ?? '—'} of {availableRoundNums.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableRoundNums.map((rNum) => (
                    <button
                      key={rNum}
                      type="button"
                      onClick={() => setSelectedRound(rNum)}
                      className={`tabular rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                        activeRound === rNum
                          ? 'border-ed-amber bg-ed-burgundy text-ed-paper'
                          : 'border-ed-darkBorder bg-ed-obsidian text-ed-silverDim hover:text-ed-alabaster'
                      }`}
                    >
                      R{rNum}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="mb-2 font-display text-xs font-bold text-ed-alabaster">
                Astrolabe Phase Choreography
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FEDAVG_FLOW_PHASES.map((phase) => (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => setFlowPhase(phase.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-[11px] transition-colors ${
                      flowPhase === phase.id
                        ? 'border-ed-orange bg-ed-burgundyDeep font-semibold text-ed-paper'
                        : 'border-ed-darkBorder bg-ed-obsidian text-ed-silverDim hover:text-ed-alabaster'
                    }`}
                  >
                    <span className="font-mono font-bold text-ed-amber">{phase.step}</span>{' '}
                    {phase.title}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ed-silverDim">
                {FEDAVG_FLOW_PHASES.find((p) => p.id === flowPhase)?.description}
              </p>
            </div>

            <div>
              <div className="mb-2 font-display text-xs font-bold text-ed-alabaster">
                Select Client Spire (Measured Telemetry)
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {nodes.map((node) => (
                  <button
                    key={node.clientId}
                    type="button"
                    onClick={() => setSelectedClientId(node.clientId)}
                    className={`rounded-full border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                      selectedNode?.clientId === node.clientId
                        ? 'border-ed-amber bg-ed-orange text-ed-obsidian'
                        : 'border-ed-darkBorder bg-ed-obsidian text-ed-silverDim hover:text-ed-alabaster'
                    }`}
                  >
                    {node.clientId.replace('client_', 'C')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {selectedNode && (
            <div className="mt-4 rounded-xl border border-ed-darkBorder bg-ed-obsidian p-4">
              <div className="flex items-center justify-between border-b border-ed-darkBorder pb-2.5">
                <div className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-ed-amber" />
                  <span className="font-mono text-xs font-bold text-ed-alabaster">
                    {selectedNode.clientId}
                  </span>
                </div>
                <span className="tabular rounded-full bg-ed-burgundy px-2.5 py-0.5 font-mono text-[11px] font-bold text-ed-paper">
                  Weight {formatPct(selectedNode.aggregationWeight)}
                </span>
              </div>

              <dl className="tabular mt-3 grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs">
                <dt className="text-ed-silverDim">Samples</dt>
                <dd className="text-right font-bold text-ed-alabaster">
                  {formatInt(selectedNode.trainingSamples)}
                </dd>
                <dt className="text-ed-silverDim">Benign / Attack</dt>
                <dd className="text-right font-bold">
                  <span className="text-emerald-300">{formatInt(selectedNode.benignCount)}</span>
                  {' / '}
                  <span className="text-ed-orange">{formatInt(selectedNode.maliciousCount)}</span>
                </dd>
                <dt className="text-ed-silverDim">Round {activeRound ?? '—'} Loss</dt>
                <dd className="text-right text-ed-alabaster">
                  {formatNum(selectedNode.trainingLoss)}
                </dd>
                <dt className="text-ed-silverDim">Global Val F1 (R{activeRound ?? '—'})</dt>
                <dd className="text-right font-bold text-ed-lavender">
                  {formatPct(activeRoundSummary?.f1_score)}
                </dd>
              </dl>
            </div>
          )}

          <div className="mt-3 flex items-center gap-2 text-[11px] text-ed-silverDim">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-ed-orange" />
            <span>Single-host 5-client simulation; raw packets never leave partitions.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
