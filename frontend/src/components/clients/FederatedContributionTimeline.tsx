import { useMemo, useState } from 'react'
import type { ClientRoundMetric, RoundMetric } from '../../types/api'
import { formatDuration, formatInt, formatNum, formatPct } from '../../constants/features'
import { SwissPanel } from '../common/SwissUI'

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
  const trainingRounds = useMemo(() => {
    const nums = Array.from(new Set(roundMetrics.map((m) => m.round_number))).sort((a, b) => a - b)
    return nums
  }, [roundMetrics])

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
      <SwissPanel className="p-5">
        <h3 className="text-sm font-bold text-[#171717]">Federated Contribution Timeline</h3>
        <p className="mt-2 text-xs text-[#737373]">
          Round-level client contribution telemetry is unavailable for {experimentName}.
        </p>
      </SwissPanel>
    )
  }

  const maxWeight = Math.max(...roundMetrics.map((m) => m.aggregation_weight), 0.01)
  const activeRoundSummary = activeRound !== null ? roundMap.get(activeRound) : undefined
  const activeRoundClients =
    activeRound !== null
      ? roundMetrics.filter((m) => m.round_number === activeRound)
      : []

  return (
    <SwissPanel className="p-5">
      <div className="flex flex-col gap-2 border-b border-[#E5E5E5] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-[#171717]">Federated Contribution Timeline</h3>
          <p className="mt-0.5 text-xs text-[#737373]">
            Actual FedAvg client participation, sample volume, and aggregation weight per training round
            for {experimentName} (Round 0 initial evaluation excluded; click a round column to inspect).
          </p>
        </div>
        <div className="tabular text-xs font-medium text-[#737373]">
          {clients.length} clients × {trainingRounds.length} training rounds
        </div>
      </div>

      {/* Round matrix grid */}
      <div className="mt-4 overflow-x-auto">
        <div
          className="grid min-w-[680px] gap-px bg-[#E5E5E5] border border-[#E5E5E5]"
          style={{
            gridTemplateColumns: `120px repeat(${trainingRounds.length}, minmax(60px, 1fr))`,
          }}
        >
          {/* Header Row */}
          <div className="bg-[#EFEFF1] px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Client
          </div>
          {trainingRounds.map((rNum) => {
            const isSelected = rNum === activeRound
            return (
              <button
                key={rNum}
                type="button"
                onClick={() => setSelectedRound(rNum)}
                className={`tabular px-2 py-2 text-center text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'bg-[#171717] text-white'
                    : 'bg-[#EFEFF1] text-[#171717] hover:bg-[#E5E5E5]'
                }`}
              >
                R{rNum}
              </button>
            )
          })}

          {/* Client Rows */}
          {clients.map((clientId) => (
            <div key={clientId} className="contents">
              <div className="flex items-center bg-white px-3 py-2.5 text-xs font-semibold text-[#171717]">
                {clientId}
              </div>
              {trainingRounds.map((rNum) => {
                const metric = cellMap.get(`${clientId}::${rNum}`)
                const isSelected = rNum === activeRound
                if (!metric) {
                  return (
                    <div
                      key={`${clientId}-${rNum}`}
                      className="flex items-center justify-center bg-[#F7F7F8] px-1 py-2 text-[11px] text-[#737373]"
                    >
                      —
                    </div>
                  )
                }

                const intensity = Math.min(1, Math.max(0.15, metric.aggregation_weight / maxWeight))
                return (
                  <button
                    key={`${clientId}-${rNum}`}
                    type="button"
                    onClick={() => setSelectedRound(rNum)}
                    title={`${clientId} | Round ${rNum}: weight ${(metric.aggregation_weight * 100).toFixed(2)}%, ${metric.training_samples.toLocaleString()} samples`}
                    className={`flex flex-col items-center justify-center px-1 py-2 text-center transition-colors ${
                      isSelected ? 'ring-1 ring-inset ring-[#FF4F00]' : ''
                    }`}
                    style={{
                      backgroundColor: `rgba(255, 79, 0, ${(intensity * 0.24).toFixed(3)})`,
                    }}
                  >
                    <span className="tabular text-xs font-bold text-[#171717]">
                      {(metric.aggregation_weight * 100).toFixed(1)}%
                    </span>
                    <span className="tabular text-[10px] text-[#737373]">
                      {(metric.training_samples / 1000).toFixed(0)}k
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Selected Round Telemetry Readout */}
      {activeRound !== null && (
        <div className="mt-4 grid gap-4 border-t border-[#E5E5E5] pt-4 lg:grid-cols-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#FF4F00]">
              Round {activeRound} Global Snapshot
            </div>
            <div className="tabular grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <span className="text-[#737373]">Validation Loss:</span>
              <span className="font-semibold text-[#171717]">
                {formatNum(activeRoundSummary?.validation_loss)}
              </span>
              <span className="text-[#737373]">Validation F1:</span>
              <span className="font-semibold text-[#171717]">
                {formatPct(activeRoundSummary?.f1_score)}
              </span>
              <span className="text-[#737373]">Participating Clients:</span>
              <span className="font-semibold text-[#171717]">{activeRoundClients.length}</span>
              <span className="text-[#737373]">Round Duration:</span>
              <span className="font-semibold text-[#171717]">
                {formatDuration(activeRoundSummary?.duration_seconds)}
              </span>
            </div>
          </div>

          <div className="lg:col-span-2">
            <div className="mb-1.5 text-xs font-semibold text-[#171717]">
              Round {activeRound} Client Weighting &amp; Local Loss
            </div>
            <div className="grid gap-2 sm:grid-cols-5">
              {activeRoundClients.map((c) => (
                <div key={c.client_id} className="border border-[#E5E5E5] bg-[#F7F7F8] p-2.5 text-xs">
                  <div className="font-semibold text-[#171717]">{c.client_id}</div>
                  <div className="tabular mt-1 text-[#FF4F00] font-bold">
                    {formatPct(c.aggregation_weight)}
                  </div>
                  <div className="tabular text-[11px] text-[#737373]">
                    {formatInt(c.training_samples)} rows
                  </div>
                  <div className="tabular text-[11px] text-[#737373]">
                    Loss {formatNum(c.training_loss)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </SwissPanel>
  )
}
