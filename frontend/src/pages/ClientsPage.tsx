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
        title="Five-Organization Data Heterogeneity &amp; Weighting"
        subtitle="Explore how sample volumes, attack imbalances, and sample-count FedAvg weights differ between IID and Non-IID partitions."
        action={
          federatedExperiments.length > 0 ? (
            <div className="inline-flex rounded border border-obs-border bg-obs-panel p-1">
              {federatedExperiments.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setSelectedId(exp.id)}
                  className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedId === exp.id
                      ? 'bg-obs-cyan text-obs-void'
                      : 'text-obs-muted hover:text-white'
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
          {/* Interactive 3D / 2D Client Topology */}
          <FederatedObservatory
            regime={currentRegime}
            onRegimeChange={handleRegimeToggle}
            experimentName={activeData.experiment_name}
            clients={activeData.clients}
            roundMetrics={activeData.round_metrics}
            rounds={activeRounds}
          />

          {/* IID vs Non-IID Explanation Banner */}
          <SurfacePanel className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-obs-border pb-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-white">
                  {activeData.experiment_name}
                </h2>
                <RegimeBadge experimentType={activeData.experiment_type} />
              </div>
              <SplitBadge split="Train Client Split" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-obs-muted">
              <strong className="text-white">IID Partitioning:</strong> Balanced slices (~309,671 rows
              each, 27.18% malicious), yielding uniform 20.00% FedAvg weights.{' '}
              <strong className="text-white">Non-IID Partitioning:</strong> Intentionally skewed across
              organizations (112,138 to 824,662 rows; 10.98% to 77.21% malicious) to test realistic
              attack heterogeneity. Because FedAvg weights clients by sample count,{' '}
              <span className="font-mono text-white">client_1</span> carries 53.26% aggregation
              influence in the Non-IID run. Note: per-client attack-category breakdowns remain local to
              preprocessing metadata and are not exposed by backend client metrics endpoints.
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
                  <div className="flex items-center justify-between border-b border-obs-border pb-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-white">
                      <Server className="h-3.5 w-3.5 text-obs-cyan" />
                      {c.client_id}
                    </span>
                    <span className="tabular font-mono text-xs font-semibold text-obs-cyan">
                      {formatPct(c.latest_aggregation_weight)}
                    </span>
                  </div>
                  <dl className="tabular mt-3 space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="font-sans text-obs-muted">Samples</dt>
                      <dd className="font-semibold text-white">{formatInt(c.training_samples)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-obs-muted">Benign</dt>
                      <dd className="text-obs-benign">{formatInt(c.benign_count)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-obs-muted">Malicious</dt>
                      <dd className="text-obs-warning">{formatInt(c.malicious_count)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-obs-muted">Mean Loss</dt>
                      <dd className="text-white">{formatNum(c.mean_training_loss)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-obs-muted">Duration</dt>
                      <dd className="text-obs-dim">
                        {latestRec?.training_duration_seconds !== null &&
                        latestRec?.training_duration_seconds !== undefined
                          ? formatDuration(latestRec.training_duration_seconds)
                          : 'Not recorded'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between font-mono text-[10px] text-obs-muted">
                      <span>Malicious Share</span>
                      <span>{(malRatio * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded bg-obs-base">
                      <div
                        className="h-full bg-obs-warning"
                        style={{ width: `${Math.min(100, Math.max(0, malRatio * 100))}%` }}
                      />
                    </div>
                  </div>
                </SurfacePanel>
              )
            })}
          </div>

          {/* Interactive Federated Contribution Timeline */}
          <FederatedContributionTimeline
            experimentName={activeData.experiment_name}
            clients={activeData.clients.map((c) => c.client_id)}
            roundMetrics={activeData.round_metrics}
            rounds={activeRounds}
          />

          {/* Interactive Distribution Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfacePanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Benign vs. Malicious Distribution
                </h3>
                <SplitBadge split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#080E1A',
                        border: '1px solid #1E2D47',
                        color: '#F1F5F9',
                        fontSize: 12,
                      }}
                      formatter={(val: number) => val.toLocaleString()}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Benign" stackId="s" fill="#10B981" />
                    <Bar dataKey="Malicious" stackId="s" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  FedAvg Aggregation Weights (%)
                </h3>
                <span className="font-mono text-[11px] text-obs-muted">Sample-count weighted</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#080E1A',
                        border: '1px solid #1E2D47',
                        color: '#F1F5F9',
                        fontSize: 12,
                      }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Bar
                      dataKey="WeightPct"
                      name="Aggregation Weight %"
                      fill="#22D3EE"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-5 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  IID vs. Non-IID Client Dataset Volume Comparison
                </h3>
                <SplitBadge split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={iidVsNonIidData}>
                    <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#080E1A',
                        border: '1px solid #1E2D47',
                        color: '#F1F5F9',
                        fontSize: 12,
                      }}
                      formatter={(val: number) => val.toLocaleString()}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="IID_Samples"
                      name="IID Samples"
                      fill="#22D3EE"
                      radius={[3, 3, 0, 0]}
                    />
                    <Bar
                      dataKey="NonIID_Samples"
                      name="Non-IID Samples"
                      fill="#F59E0B"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>
          </div>
        </>
      ) : (
        <SurfacePanel className="p-8 text-center text-xs text-obs-muted">
          No multi-client federated experiments found.
        </SurfacePanel>
      )}
    </div>
  )
}
