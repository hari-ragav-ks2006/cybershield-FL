import { useResearch } from '../services/useResearch'
import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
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
import { Server } from 'lucide-react'
import { extractErrorMessage } from '../services/api'
import type { ExperimentClientsResponse, ExperimentSummary, RoundMetric } from '../types/api'
import { formatDuration, formatInt, formatNum, formatPct, formatTypeLabel } from '../constants/features'
import {
  ErrorNotice,
  LoadingSkeleton,
  PageHeroHeader,
  RegimeBadge,
  SplitBadge,
  SurfacePanel,
} from '../components/common/ObservatoryUI'
import { FederatedContributionTimeline } from '../components/clients/FederatedContributionTimeline'
import { FederatedObservatory } from '../components/three/FederatedObservatory'

const DARK_TOOLTIP = {
  backgroundColor: '#17171D',
  border: '1px solid #2D2D37',
  borderRadius: '12px',
  color: '#F6F3EC',
  fontSize: 12,
  fontFamily: 'Space Mono, monospace',
}

const LIGHT_TOOLTIP = {
  backgroundColor: '#FCFBF8',
  border: '1px solid #D8D1C5',
  borderRadius: '12px',
  color: '#1C1C1E',
  fontSize: 12,
  fontFamily: 'Space Mono, monospace',
}

export function ClientsPage() {
  const { getExperiments, getExperimentRounds, getExperimentClients } = useResearch()
  const [initialSplit] = useState(() => new URLSearchParams(window.location.search).get('split'))
  const [federatedExperiments, setFederatedExperiments] = useState<ExperimentSummary[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [clientsMap, setClientsMap] = useState<Record<number, ExperimentClientsResponse>>({})
  const [roundsMap, setRoundsMap] = useState<Record<number, RoundMetric[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadClients = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const expRes = await getExperiments({ limit: 50 })
      const fed = expRes.items.filter((e) => e.total_clients > 1)
      setFederatedExperiments(fed)

      if (fed.length > 0) {
        const pairs = await Promise.all(
          fed.map(async (e) => {
            const [cli, rnd] = await Promise.all([
              getExperimentClients(e.id, { limit: 200 }),
              getExperimentRounds(e.id, { limit: 200 }),
            ])
            return { id: e.id, cli, rounds: rnd.items }
          })
        )
        const cMap: Record<number, ExperimentClientsResponse> = {}
        const rMap: Record<number, RoundMetric[]> = {}
        for (const p of pairs) {
          cMap[p.id] = p.cli
          rMap[p.id] = p.rounds
        }
        setClientsMap(cMap)
        setRoundsMap(rMap)
        setSelectedId((prev) => (prev && fed.some((e) => e.id === prev) ? prev : (fed.find(e => e.experiment_type.replace(/^federated_/, "") === initialSplit) ?? fed[0]).id))
      }
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [getExperiments, getExperimentClients, getExperimentRounds, initialSplit])

  useEffect(() => {
    loadClients()
  }, [loadClients])

  const activeExp = federatedExperiments.find((e) => e.id === selectedId)
  const activeData = selectedId !== null ? clientsMap[selectedId] : undefined
  const activeRounds = selectedId !== null ? (roundsMap[selectedId] ?? []) : []

  const iidExp = federatedExperiments.find(
    (e) => e.experiment_type === 'iid' || e.experiment_type === 'federated_iid'
  )
  const nonIidExp = federatedExperiments.find(
    (e) => e.experiment_type === 'non_iid' || e.experiment_type === 'federated_non_iid'
  )
  const iidClients = iidExp ? clientsMap[iidExp.id]?.clients ?? [] : []
  const nonIidClients = nonIidExp ? clientsMap[nonIidExp.id]?.clients ?? [] : []

  const currentRegime: 'iid' | 'non_iid' =
    activeExp?.experiment_type === 'non_iid' || activeExp?.experiment_type === 'federated_non_iid'
      ? 'non_iid'
      : 'iid'

  const handleRegimeToggle = (next: 'iid' | 'non_iid') => {
    const target = next === 'iid' ? iidExp : nonIidExp
    if (target) setSelectedId(target.id)
  }

  const volumeAndLabelData = (activeData?.clients ?? []).map((c) => ({
    client: c.client_id,
    TotalSamples: c.training_samples,
    Benign: c.benign_count,
    Malicious: c.malicious_count,
    WeightPct: Number(((c.latest_aggregation_weight ?? 0) * 100).toFixed(2)),
  }))

  const iidVsNonIidData = ['client_1', 'client_2', 'client_3', 'client_4', 'client_5'].map((cid) => {
    const iidC = iidClients.find((c) => c.client_id === cid)
    const nonIidC = nonIidClients.find((c) => c.client_id === cid)
    return {
      client: cid,
      IID_Samples: iidC?.training_samples ?? 0,
      NonIID_Samples: nonIidC?.training_samples ?? 0,
    }
  })

  return (
    <div className="space-y-8">
      <PageHeroHeader
        tone="burgundy"
        eyebrow="Federated training"
        title="Client"
        serifAccent="network"
        subtitle="Inspect client contributions, local losses and the mix of traffic at each training site."
        action={
          federatedExperiments.length > 0 ? (
            <div className="inline-flex rounded-full border border-white/25 bg-ed-burgundy p-1">
              {federatedExperiments.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setSelectedId(exp.id)}
                  className={`relative rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                    selectedId === exp.id
                      ? 'text-ed-obsidian'
                      : 'text-ed-rosewash hover:text-ed-paper'
                  }`}
                >
                  {selectedId === exp.id && (
                    <motion.span
                      layoutId="clients-regime-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 z-0 rounded-full bg-ed-orange"
                    />
                  )}
                  <span className="relative z-10">{formatTypeLabel(exp.experiment_type)}</span>
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      {error && <ErrorNotice message={error} onRetry={loadClients} />}

      {loading ? (
        <LoadingSkeleton />
      ) : activeData ? (
        <>
          <FederatedObservatory
            regime={currentRegime}
            onRegimeChange={handleRegimeToggle}
            experimentName={activeData.experiment_name}
            clients={activeData.clients}
            roundMetrics={activeData.round_metrics}
            rounds={activeRounds}
          />

          <SurfacePanel tone="light" className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ed-hairline pb-3">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-base font-bold text-ed-charcoal">
                  {activeData.experiment_name}
                </h2>
                <RegimeBadge experimentType={activeData.experiment_type} />
              </div>
              <SplitBadge split="Train Client Split" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ed-ink">
              <strong className="text-ed-charcoal">IID Partitioning:</strong> Balanced slices
              (~309,671 rows each, 27.18% malicious), yielding uniform 20.00% FedAvg weights.{' '}
              <strong className="text-ed-charcoal">Non-IID Partitioning:</strong> Intentionally
              skewed across organizations (112,138 to 824,662 rows; 10.98% to 77.21% malicious) to
              test realistic attack heterogeneity. Because FedAvg weights clients by sample count,{' '}
              <span className="font-mono font-bold text-ed-burgundy">client_1</span> carries 53.26%
              aggregation influence in the Non-IID run. Note: per-client attack-category breakdowns
              remain local to preprocessing metadata and are not exposed by backend client metrics
              endpoints.
            </p>
          </SurfacePanel>

          {/* 5 Dark Graphite Client Cards with Muted Orange Skew Bars */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {activeData.clients.map((c) => {
              const malRatio = c.training_samples > 0 ? c.malicious_count / c.training_samples : 0
              const latestRec = [...activeData.round_metrics]
                .reverse()
                .find((m) => m.client_id === c.client_id)
              return (
                <SurfacePanel key={c.client_id} tone="dark" className="p-4">
                  <div className="flex items-center justify-between border-b border-ed-darkBorder pb-2.5">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-ed-alabaster">
                      <Server className="h-3.5 w-3.5 text-ed-amber" />
                      {c.client_id}
                    </span>
                    <span className="tabular rounded-full bg-ed-burgundy px-2.5 py-0.5 font-mono text-[11px] font-bold text-ed-paper">
                      {formatPct(c.latest_aggregation_weight)}
                    </span>
                  </div>
                  <dl className="tabular mt-3 space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-silverDim">Samples</dt>
                      <dd className="font-bold text-ed-alabaster">
                        {formatInt(c.training_samples)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-silverDim">Benign</dt>
                      <dd className="text-emerald-300">{formatInt(c.benign_count)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-silverDim">Malicious</dt>
                      <dd className="text-ed-orange">{formatInt(c.malicious_count)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-silverDim">Mean Loss</dt>
                      <dd className="text-ed-silver">{formatNum(c.mean_training_loss)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-silverDim">Duration</dt>
                      <dd className="text-ed-silverDim">
                        {latestRec?.training_duration_seconds !== null &&
                        latestRec?.training_duration_seconds !== undefined
                          ? formatDuration(latestRec.training_duration_seconds)
                          : 'Not recorded'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between font-mono text-[10px] text-ed-silverDim">
                      <span>Malicious Share</span>
                      <span className="text-ed-amber">{(malRatio * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-ed-obsidian">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-ed-burgundy to-ed-orange"
                        style={{ width: `${Math.min(100, Math.max(0, malRatio * 100))}%` }}
                      />
                    </div>
                  </div>
                </SurfacePanel>
              )
            })}
          </div>

          <FederatedContributionTimeline
            experimentName={activeData.experiment_name}
            clients={activeData.clients.map((c) => c.client_id)}
            roundMetrics={activeData.round_metrics}
            rounds={activeRounds}
          />

          {/* Alternating Bright Off-White & Dark Distribution Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfacePanel tone="light" className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-charcoal">
                  Benign vs. Malicious Distribution
                </h3>
                <SplitBadge split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#D8D1C5" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#6A6761" fontSize={11} />
                    <YAxis stroke="#6A6761" fontSize={11} />
                    <Tooltip contentStyle={LIGHT_TOOLTIP} formatter={(val: number) => val.toLocaleString()} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Benign" stackId="s" fill="#1C1C1E" isAnimationActive={false} />
                    <Bar
                      dataKey="Malicious"
                      stackId="s"
                      fill="#D96B38"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel tone="dark" className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-alabaster">
                  FedAvg Aggregation Weights (%)
                </h3>
                <span className="font-mono text-[11px] text-ed-silverDim">Sample-count weighted</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#2D2D37" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#8E94A0" fontSize={11} />
                    <YAxis stroke="#8E94A0" fontSize={11} unit="%" />
                    <Tooltip
                      contentStyle={DARK_TOOLTIP}
                      itemStyle={{ color: '#EA9465' }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Bar
                      dataKey="WeightPct"
                      name="Aggregation Weight %"
                      fill="#912A42"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel tone="light" className="p-6 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-charcoal">
                  IID vs. Non-IID Client Dataset Volume Comparison
                </h3>
                <SplitBadge split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={iidVsNonIidData}>
                    <CartesianGrid stroke="#D8D1C5" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#6A6761" fontSize={11} />
                    <YAxis stroke="#6A6761" fontSize={11} />
                    <Tooltip contentStyle={LIGHT_TOOLTIP} formatter={(val: number) => val.toLocaleString()} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="IID_Samples"
                      name="IID Samples"
                      fill="#6B1D2F"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="NonIID_Samples"
                      name="Non-IID Samples"
                      fill="#D96B38"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>
          </div>
        </>
      ) : (
        <SurfacePanel tone="dark" className="p-8 text-center text-xs text-ed-silverDim">
          No multi-client federated experiments found.
        </SurfacePanel>
      )}
    </div>
  )
}
