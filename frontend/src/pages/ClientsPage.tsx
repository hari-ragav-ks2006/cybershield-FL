import { useCallback, useEffect, useState } from 'react'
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
import {
  extractErrorMessage,
  getExperimentClients,
  getExperimentRounds,
  getExperiments,
} from '../services/api'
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

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FCFBF8',
  border: '1px solid #D8D1C5',
  borderRadius: '12px',
  color: '#1C1C1E',
  fontSize: 12,
  fontFamily: 'Space Mono, monospace',
  boxShadow: '0 8px 24px -10px rgba(28, 28, 30, 0.14)',
}

export function ClientsPage() {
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
        setSelectedId((prev) => (prev && fed.some((e) => e.id === prev) ? prev : fed[0].id))
      }
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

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
        eyebrow="03 · Federated Client Analysis"
        title="Five-Organization"
        serifAccent="Data Heterogeneity"
        subtitle="Explore how sample volumes, attack imbalances, and sample-count FedAvg weights differ between IID and Non-IID partitions."
        action={
          federatedExperiments.length > 0 ? (
            <div className="inline-flex rounded-full border border-ed-hairline bg-ed-parchment p-1">
              {federatedExperiments.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setSelectedId(exp.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                    selectedId === exp.id
                      ? 'bg-ed-burgundy text-ed-paper'
                      : 'text-ed-ash hover:text-ed-charcoal'
                  }`}
                >
                  {formatTypeLabel(exp.experiment_type)}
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

          <SurfacePanel className="p-6">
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

          {/* Visual Cards for All 5 Clients */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {activeData.clients.map((c) => {
              const malRatio = c.training_samples > 0 ? c.malicious_count / c.training_samples : 0
              const latestRec = [...activeData.round_metrics]
                .reverse()
                .find((m) => m.client_id === c.client_id)
              return (
                <SurfacePanel key={c.client_id} className="p-4">
                  <div className="flex items-center justify-between border-b border-ed-hairline pb-2.5">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-ed-charcoal">
                      <Server className="h-3.5 w-3.5 text-ed-burgundy" />
                      {c.client_id}
                    </span>
                    <span className="tabular rounded-full bg-ed-rosewash px-2.5 py-0.5 font-mono text-[11px] font-bold text-ed-burgundy">
                      {formatPct(c.latest_aggregation_weight)}
                    </span>
                  </div>
                  <dl className="tabular mt-3 space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-ash">Samples</dt>
                      <dd className="font-bold text-ed-charcoal">{formatInt(c.training_samples)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-ash">Benign</dt>
                      <dd className="text-ed-sage">{formatInt(c.benign_count)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-ash">Malicious</dt>
                      <dd className="text-ed-orange">{formatInt(c.malicious_count)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-ash">Mean Loss</dt>
                      <dd className="text-ed-charcoal">{formatNum(c.mean_training_loss)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-ed-ash">Duration</dt>
                      <dd className="text-ed-ash">
                        {latestRec?.training_duration_seconds !== null &&
                        latestRec?.training_duration_seconds !== undefined
                          ? formatDuration(latestRec.training_duration_seconds)
                          : 'Not recorded'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between font-mono text-[10px] text-ed-ash">
                      <span>Malicious Share</span>
                      <span>{(malRatio * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-ed-parchment">
                      <div
                        className="h-full rounded-full bg-ed-orange"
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

          {/* Interactive Distribution Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfacePanel className="p-6">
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
                    <XAxis dataKey="client" stroke="#68645E" fontSize={11} />
                    <YAxis stroke="#68645E" fontSize={11} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(val: number) => val.toLocaleString()} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Benign" stackId="s" fill="#1C1C1E" />
                    <Bar dataKey="Malicious" stackId="s" fill="#D96B38" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-charcoal">
                  FedAvg Aggregation Weights (%)
                </h3>
                <span className="font-mono text-[11px] text-ed-ash">Sample-count weighted</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#D8D1C5" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#68645E" fontSize={11} />
                    <YAxis stroke="#68645E" fontSize={11} unit="%" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(val: number) => `${val.toFixed(2)}%`} />
                    <Bar
                      dataKey="WeightPct"
                      name="Aggregation Weight %"
                      fill="#6B1D2F"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-6 lg:col-span-2">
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
                    <XAxis dataKey="client" stroke="#68645E" fontSize={11} />
                    <YAxis stroke="#68645E" fontSize={11} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(val: number) => val.toLocaleString()} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="IID_Samples"
                      name="IID Samples"
                      fill="#6B1D2F"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="NonIID_Samples"
                      name="Non-IID Samples"
                      fill="#D96B38"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>
          </div>
        </>
      ) : (
        <SurfacePanel className="p-8 text-center text-xs text-ed-ash">
          No multi-client federated experiments found.
        </SurfacePanel>
      )}
    </div>
  )
}
