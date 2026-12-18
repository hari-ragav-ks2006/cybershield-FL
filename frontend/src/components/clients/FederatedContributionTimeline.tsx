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
      <SurfacePanel className="p-6">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-cs-forest" />
          <h3 className="font-display text-base font-bold text-cs-charcoal">
            Federated Contribution Timeline
          </h3>
        </div>
        <p className="mt-2 text-xs text-cs-graphite">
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
    <SurfacePanel className="p-6">
      <div className="flex flex-col gap-3 border-b border-cs-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-cs-forest" />
            <h3 className="font-display text-lg font-bold text-cs-charcoal">
              Federated Contribution Timeline
            </h3>
            <SplitBadge split="Train Client Split" />
          </div>
          <p className="text-xs text-cs-graphite">
            Actual FedAvg weight share (<span className="font-mono">n_k / N</span>) and local
            training sample counts across rounds for{' '}
            <span className="font-mono font-medium text-cs-charcoal">{experimentName}</span>. Select
            any round column to inspect its per-client breakdown.
          </p>
        </div>
        <div className="tabular font-mono text-xs font-medium text-cs-forest">
          {clients.length} clients × {trainingRounds.length} rounds
        </div>
      </div>

      {roundZero && (
        <div className="mt-4 rounded-2xl border border-cs-border bg-cs-ivory px-4 py-2.5 text-xs text-cs-graphite">
          <span className="font-semibold text-cs-charcoal">
            Round 0 (Pre-Training Initial Weights):
          </span>{' '}
          Global validation check prior to client updates (Val Loss{' '}
          <span className="font-mono text-cs-charcoal">{formatNum(roundZero.validation_loss)}</span>
          , Val Accuracy{' '}
          <span className="font-mono text-cs-charcoal">{formatPct(roundZero.accuracy)}</span>).
          Timeline below begins at active training Round 1.
        </div>
      )}

      {/* Horizontal Scrollable Client x Round Matrix */}
      <div className="mt-4 overflow-x-auto">
        <div
          className="grid min-w-[660px] gap-px overflow-hidden rounded-2xl border border-cs-border bg-cs-border"
          style={{
            gridTemplateColumns: `120px repeat(${trainingRounds.length}, minmax(58px, 1fr))`,
          }}
        >
          <div className="bg-cs-stone px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-cs-graphite">
            Client
          </div>
          {trainingRounds.map((rNum) => {
            const isSelected = rNum === activeRound
            return (
              <button
                key={rNum}
                type="button"
                onClick={() => setSelectedRound(rNum)}
                className={`tabular px-2 py-2.5 text-center font-mono text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? 'bg-cs-lime text-cs-charcoal'
                    : 'bg-cs-stone text-cs-graphite hover:bg-cs-ivory hover:text-cs-charcoal'
                }`}
              >
                R{rNum}
              </button>
            )
          })}

          {clients.map((clientId) => (
            <div key={clientId} className="contents">
              <div className="bg-cs-paper px-3 py-3 font-mono text-xs font-semibold text-cs-charcoal">
                {clientId}
              </div>
              {trainingRounds.map((rNum) => {
                const cell = cellMap.get(`${clientId}::${rNum}`)
                const isSelected = rNum === activeRound
                const intensity = cell
                  ? Math.max(0.18, Math.min(0.95, cell.aggregation_weight / maxWeight))
                  : 0.1

                return (
                  <button
                    key={`${clientId}-${rNum}`}
                    type="button"
                    onClick={() => setSelectedRound(rNum)}
                    title={
                      cell
                        ? `${clientId} · Round ${rNum}: weight ${(cell.aggregation_weight * 100).toFixed(2)}%, ${cell.training_samples.toLocaleString()} samples`
                        : `${clientId} · Round ${rNum}: no entry`
                    }
                    className={`group flex flex-col items-center justify-center px-1.5 py-2.5 transition-colors ${
                      isSelected ? 'bg-cs-ivory ring-1 ring-inset ring-cs-forest/35' : 'bg-cs-paper'
                    }`}
                  >
                    {cell ? (
                      <>
                        <span className="tabular font-mono text-[11px] font-medium text-cs-charcoal">
                          {(cell.aggregation_weight * 100).toFixed(1)}%
                        </span>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-cs-stone">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(18, Math.round(intensity * 100))}%`,
                              backgroundColor: isSelected ? '#C5ED70' : '#294B3A',
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <span className="font-mono text-[10px] text-cs-graphite">—</span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Selected Round Inspector Drawer */}
      {activeRound !== null && (
        <div className="mt-5 rounded-2xl border border-cs-border bg-cs-ivory p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cs-border pb-3">
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-cs-charcoal px-3 py-0.5 font-mono text-xs font-semibold text-cs-paper">
                Round {activeRound} Inspector
              </span>
              <SplitBadge split="Validation Split" />
            </div>
            {activeRoundSummary && (
              <div className="tabular flex flex-wrap gap-4 font-mono text-xs text-cs-graphite">
                <span>
                  Val Loss:{' '}
                  <strong className="text-cs-charcoal">
                    {formatNum(activeRoundSummary.validation_loss)}
                  </strong>
                </span>
                <span>
                  Val Acc:{' '}
                  <strong className="text-cs-charcoal">
                    {formatPct(activeRoundSummary.accuracy)}
                  </strong>
                </span>
                <span>
                  Val F1:{' '}
                  <strong className="text-cs-forest">
                    {formatPct(activeRoundSummary.f1_score)}
                  </strong>
                </span>
                <span>
                  Duration:{' '}
                  <strong className="text-cs-charcoal">
                    {formatDuration(activeRoundSummary.duration_seconds)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {activeRoundClients.map((c) => (
              <div
                key={c.client_id}
                className="rounded-xl border border-cs-border bg-cs-paper p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-cs-charcoal">{c.client_id}</span>
                  <span className="tabular rounded-full bg-cs-stone px-2 py-0.5 font-mono text-[11px] font-medium text-cs-forest">
                    {formatPct(c.aggregation_weight)}
                  </span>
                </div>
                <div className="tabular mt-2 space-y-1 font-mono text-[11px] text-cs-graphite">
                  <div className="flex justify-between">
                    <span>Samples</span>
                    <span className="text-cs-charcoal">{formatInt(c.training_samples)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Train Loss</span>
                    <span className="text-cs-charcoal">{formatNum(c.training_loss)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </SurfacePanel>
  )
}
