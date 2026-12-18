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
      <SurfacePanel tone="dark" className="p-6">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-ed-amber" />
          <h3 className="font-display text-base font-bold text-ed-alabaster">
            Federated Contribution Timeline
          </h3>
        </div>
        <p className="mt-2 text-xs text-ed-silverDim">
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
    <SurfacePanel tone="dark" className="p-6">
      <div className="flex flex-col gap-3 border-b border-ed-darkBorder pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-ed-amber" />
            <h3 className="font-display text-lg font-bold text-ed-alabaster">
              Federated Contribution{' '}
              <span className="font-serif text-[1.1em] font-normal italic text-ed-amber">
                Timeline
              </span>
            </h3>
            <SplitBadge split="Train Client Split" dark />
          </div>
          <p className="text-xs text-ed-silverDim">
            Actual FedAvg weight share (<span className="font-mono text-ed-silver">n_k / N</span>)
            and local training sample counts across rounds for{' '}
            <span className="font-mono font-bold text-ed-amber">{experimentName}</span>. Select any
            round column to inspect its per-client breakdown.
          </p>
        </div>
        <div className="tabular font-mono text-xs font-bold text-ed-lavender">
          {clients.length} clients × {trainingRounds.length} rounds
        </div>
      </div>

      {roundZero && (
        <div className="mt-4 rounded-xl border border-ed-darkBorder bg-ed-obsidian px-4 py-2.5 text-xs text-ed-silverDim">
          <span className="font-bold text-ed-alabaster">
            Round 0 (Pre-Training Initial Weights):
          </span>{' '}
          Global validation check prior to client updates (Val Loss{' '}
          <span className="font-mono text-ed-amber">{formatNum(roundZero.validation_loss)}</span>,
          Val Accuracy{' '}
          <span className="font-mono text-ed-alabaster">{formatPct(roundZero.accuracy)}</span>).
          Timeline below begins at active training Round 1.
        </div>
      )}

      {/* Horizontal Scrollable Client x Round Matrix */}
      <div className="mt-4 overflow-x-auto">
        <div
          className="grid min-w-[660px] gap-px overflow-hidden rounded-xl border border-ed-darkBorder bg-ed-darkBorder"
          style={{
            gridTemplateColumns: `120px repeat(${trainingRounds.length}, minmax(58px, 1fr))`,
          }}
        >
          <div className="bg-ed-obsidian px-3 py-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-ed-silverDim">
            Client
          </div>
          {trainingRounds.map((rNum) => {
            const isSelected = rNum === activeRound
            return (
              <button
                key={rNum}
                type="button"
                onClick={() => setSelectedRound(rNum)}
                className={`tabular px-2 py-2.5 text-center font-mono text-[11px] font-bold transition-colors ${
                  isSelected
                    ? 'bg-ed-burgundy text-ed-paper'
                    : 'bg-ed-obsidian text-ed-silverDim hover:bg-ed-graphite hover:text-ed-alabaster'
                }`}
              >
                R{rNum}
              </button>
            )
          })}

          {clients.map((clientId) => (
            <div key={clientId} className="contents">
              <div className="bg-ed-graphite px-3 py-3 font-mono text-xs font-bold text-ed-alabaster">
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
                      isSelected
                        ? 'bg-ed-burgundyDeep/70 ring-1 ring-inset ring-ed-amber/50'
                        : 'bg-ed-graphite'
                    }`}
                  >
                    {cell ? (
                      <>
                        <span className="tabular font-mono text-[11px] font-bold text-ed-alabaster">
                          {(cell.aggregation_weight * 100).toFixed(1)}%
                        </span>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ed-obsidian">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(18, Math.round(intensity * 100))}%`,
                              backgroundColor: isSelected ? '#EA9465' : '#B8ACD8',
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <span className="font-mono text-[10px] text-ed-silverDim">—</span>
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
        <div className="mt-5 rounded-xl border border-ed-darkBorder bg-ed-obsidian p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ed-darkBorder pb-3">
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-ed-burgundy px-3 py-0.5 font-mono text-xs font-bold text-ed-paper">
                Round {activeRound} Inspector
              </span>
              <SplitBadge split="Validation Split" dark />
            </div>
            {activeRoundSummary && (
              <div className="tabular flex flex-wrap gap-4 font-mono text-xs text-ed-silverDim">
                <span>
                  Val Loss:{' '}
                  <strong className="text-ed-alabaster">
                    {formatNum(activeRoundSummary.validation_loss)}
                  </strong>
                </span>
                <span>
                  Val Acc:{' '}
                  <strong className="text-ed-alabaster">
                    {formatPct(activeRoundSummary.accuracy)}
                  </strong>
                </span>
                <span>
                  Val F1:{' '}
                  <strong className="text-ed-amber">
                    {formatPct(activeRoundSummary.f1_score)}
                  </strong>
                </span>
                <span>
                  Duration:{' '}
                  <strong className="text-ed-alabaster">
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
                className="rounded-xl border border-ed-darkBorder bg-ed-graphite p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-ed-alabaster">{c.client_id}</span>
                  <span className="tabular rounded-full bg-ed-burgundyDeep px-2 py-0.5 font-mono text-[11px] font-bold text-ed-amber">
                    {formatPct(c.aggregation_weight)}
                  </span>
                </div>
                <div className="tabular mt-2 space-y-1 font-mono text-[11px] text-ed-silverDim">
                  <div className="flex justify-between">
                    <span>Samples</span>
                    <span className="text-ed-alabaster">{formatInt(c.training_samples)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Train Loss</span>
                    <span className="text-ed-alabaster">{formatNum(c.training_loss)}</span>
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
