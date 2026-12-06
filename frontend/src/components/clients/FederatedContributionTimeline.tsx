import { useMemo, useState } from 'react'
import { Layers } from 'lucide-react'
import type { ClientRoundMetric, RoundMetric } from '../../types/api'
import { formatDuration, formatInt, formatNum, formatPct } from '../../constants/features'
import { SplitBadge, SurfacePanel } from '../common/ObservatoryUI'

interface TimelineProps {
  experimentName: string
  clients: string[]
  roundMetrics: ClientRoundMetric[]
  rounds: RoundMetric[]
}

export function FederatedContributionTimeline({
  experimentName,
  clients,
  roundMetrics,
  rounds,
}: TimelineProps) {
  const trainingRounds = useMemo(
    () =>
      Array.from(new Set(roundMetrics.map((m) => m.round_number)))
        .filter((r) => r > 0)
        .sort((a, b) => a - b),
    [roundMetrics]
  )

  const [selectedRound, setSelectedRound] = useState<number | null>(null)
  const activeRound =
    selectedRound !== null && trainingRounds.includes(selectedRound)
      ? selectedRound
      : (trainingRounds[trainingRounds.length - 1] ?? null)

  const cellMap = useMemo(() => {
    const map = new Map<string, ClientRoundMetric>()
    for (const m of roundMetrics) {
      map.set(`${m.client_id}::${m.round_number}`, m)
    }
    return map
  }, [roundMetrics])

  const roundMap = useMemo(() => {
    const map = new Map<number, RoundMetric>()
    for (const r of rounds) {
      map.set(r.round_number, r)
    }
    return map
  }, [rounds])

  if (trainingRounds.length === 0 || clients.length === 0) {
    return (
      <SurfacePanel className="p-5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-obs-cyan" />
          <h3 className="font-display text-sm font-bold text-white">
            Federated Contribution Timeline
          </h3>
        </div>
        <p className="mt-2 text-xs text-obs-muted">
          Per-round client contribution records are unavailable for {experimentName}.
        </p>
      </SurfacePanel>
    )
  }

  const maxWeight = Math.max(...roundMetrics.map((m) => m.aggregation_weight), 0.01)
  const activeRoundSummary = activeRound !== null ? roundMap.get(activeRound) : undefined
  const activeRoundClients =
    activeRound !== null ? roundMetrics.filter((m) => m.round_number === activeRound) : []
  const roundZero = roundMap.get(0)

  return (
    <SurfacePanel className="p-5">
      <div className="flex flex-col gap-3 border-b border-obs-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-obs-cyan" />
            <h3 className="font-display text-base font-bold text-white">
              Federated Contribution Timeline
            </h3>
            <SplitBadge split="Train Client Split" />
          </div>
          <p className="text-xs text-obs-muted">
            Actual FedAvg weight share (<span className="font-mono">n_k / N</span>) and local
            training sample counts across rounds for{' '}
            <span className="font-mono text-white">{experimentName}</span>. Select any round column
            to inspect its per-client breakdown.
          </p>
        </div>
        <div className="tabular font-mono text-xs text-obs-cyan">
          {clients.length} clients × {trainingRounds.length} rounds
        </div>
      </div>

      {roundZero && (
        <div className="mt-3 rounded border border-obs-border bg-obs-base/80 px-3 py-2 text-xs text-obs-muted">
          <span className="font-semibold text-white">Round 0 (Pre-Training Initial Weights):</span>{' '}
          Global validation check prior to client updates (Val Loss{' '}
          <span className="font-mono text-white">{formatNum(roundZero.validation_loss)}</span>, Val
          Accuracy <span className="font-mono text-white">{formatPct(roundZero.accuracy)}</span>).
          Timeline below begins at active training Round 1.
        </div>
      )}

      {/* Horizontal Scrollable Client x Round Matrix */}
      <div className="mt-4 overflow-x-auto">
        <div
          className="grid min-w-[660px] gap-px rounded border border-obs-border bg-obs-border"
          style={{
            gridTemplateColumns: `116px repeat(${trainingRounds.length}, minmax(58px, 1fr))`,
          }}
        >
          <div className="bg-obs-base px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-obs-muted">
            Client
          </div>
          {trainingRounds.map((rNum) => {
            const isSelected = rNum === activeRound
            return (
              <button
                key={rNum}
                type="button"
                onClick={() => setSelectedRound(rNum)}
                className={`tabular px-2 py-2.5 text-center font-mono text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'bg-obs-cyan text-obs-void'
                    : 'bg-obs-base text-obs-muted hover:bg-obs-elevated hover:text-white'
                }`}
              >
                R{rNum}
              </button>
            )
          })}

          {clients.map((clientId) => (
            <div key={clientId} className="contents">
              <div className="flex items-center bg-obs-panel px-3 py-2.5 font-mono text-xs font-semibold text-white">
                {clientId}
              </div>
              {trainingRounds.map((rNum) => {
                const metric = cellMap.get(`${clientId}::${rNum}`)
                const isSelected = rNum === activeRound
                if (!metric) {
                  return (
                    <div
                      key={`${clientId}-${rNum}`}
                      className="flex items-center justify-center bg-obs-void px-1 py-2 font-mono text-[11px] text-obs-dim"
                    >
                      —
                    </div>
                  )
                }
                const ratio = Math.min(1, Math.max(0.18, metric.aggregation_weight / maxWeight))
                return (
                  <button
                    key={`${clientId}-${rNum}`}
                    type="button"
                    onClick={() => setSelectedRound(rNum)}
                    aria-label={`${clientId} Round ${rNum}, aggregation weight ${(metric.aggregation_weight * 100).toFixed(1)} percent, ${metric.training_samples} samples`}
                    className={`flex flex-col items-center justify-center px-1 py-2 text-center transition-colors ${
                      isSelected ? 'ring-1 ring-inset ring-obs-cyan' : ''
                    }`}
                    style={{
                      backgroundColor: `rgba(34, 211, 238, ${(ratio * 0.22).toFixed(3)})`,
                    }}
                  >
                    <span className="tabular font-mono text-xs font-semibold text-white">
                      {(metric.aggregation_weight * 100).toFixed(1)}%
                    </span>
                    <span className="tabular font-mono text-[10px] text-obs-muted">
                      {(metric.training_samples / 1000).toFixed(0)}k
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Selected Round Snapshot */}
      {activeRound !== null && (
        <div className="mt-4 grid gap-4 border-t border-obs-border pt-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <div className="font-mono text-xs font-semibold uppercase tracking-wider text-obs-cyan">
              Round {activeRound} Global Metrics (Validation)
            </div>
            <dl className="tabular grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-xs">
              <dt className="text-obs-muted">Validation Loss</dt>
              <dd className="text-right font-semibold text-white">
                {formatNum(activeRoundSummary?.validation_loss)}
              </dd>
              <dt className="text-obs-muted">Validation F1</dt>
              <dd className="text-right font-semibold text-obs-cyan">
                {formatPct(activeRoundSummary?.f1_score)}
              </dd>
              <dt className="text-obs-muted">Validation Accuracy</dt>
              <dd className="text-right text-white">{formatPct(activeRoundSummary?.accuracy)}</dd>
              <dt className="text-obs-muted">Round Duration</dt>
              <dd className="text-right text-white">
                {formatDuration(activeRoundSummary?.duration_seconds)}
              </dd>
            </dl>
          </div>

          <div className="grid gap-2 sm:grid-cols-5 lg:col-span-8">
            {activeRoundClients.map((c) => (
              <div
                key={c.client_id}
                className="rounded border border-obs-border bg-obs-base p-2.5 text-xs"
              >
                <div className="font-mono font-semibold text-white">{c.client_id}</div>
                <div className="tabular mt-1 font-mono font-bold text-obs-cyan">
                  {formatPct(c.aggregation_weight)}
                </div>
                <div className="tabular font-mono text-[10px] text-obs-muted">
                  {formatInt(c.training_samples)} rows
                </div>
                <div className="tabular font-mono text-[10px] text-obs-dim">
                  Loss {formatNum(c.training_loss)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </SurfacePanel>
  )
}
