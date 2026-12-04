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
import {
  extractErrorMessage,
  getExperimentClients,
  getExperimentRounds,
  getExperiments,
} from '../services/api'
import type { ExperimentClientsResponse, ExperimentSummary, RoundMetric } from '../types/api'
import { formatDuration, formatInt, formatNum, formatPct, formatTypeLabel } from '../constants/features'
import { FederatedContributionTimeline } from '../components/clients/FederatedContributionTimeline'
import {
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  RegimeTag,
  SplitTag,
  SwissPanel,
} from '../components/common/SwissUI'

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

  const volumeAndLabelData = (activeData?.clients ?? []).map((c) => ({
    client: c.client_id,
    TotalSamples: c.training_samples,
    Benign: c.benign_count,
    Malicious: c.malicious_count,
    WeightPct: Number(((c.latest_aggregation_weight ?? 0) * 100).toFixed(2)),
  }))

  const iidVsNonIidComparison = ['client_1', 'client_2', 'client_3', 'client_4', 'client_5'].map(
    (cid) => {
      const iidC = iidClients.find((c) => c.client_id === cid)
      const nonIidC = nonIidClients.find((c) => c.client_id === cid)
      return {
        client: cid,
        IID_Samples: iidC?.training_samples ?? 0,
        NonIID_Samples: nonIidC?.training_samples ?? 0,
      }
    }
  )

  return (
    <div className="space-y-8">
      <PageHeader
        folio="03 / FEDERATED CLIENT ANALYSIS"
        title="Five-Organization Partitioning &amp; Contributions"
        subtitle="Inspect client training volume, benign/malicious class balance, sample-count FedAvg weighting, and round participation."
        action={
          federatedExperiments.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {federatedExperiments.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setSelectedId(exp.id)}
                  className={`border px-3 py-2 text-xs font-semibold transition-colors ${
                    selectedId === exp.id
                      ? 'border-[#171717] bg-[#171717] text-white'
                      : 'border-[#E5E5E5] bg-white text-[#171717] hover:border-[#171717]'
                  }`}
                >
                  {formatTypeLabel(exp.experiment_type)}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      {error && <ErrorPanel message={error} onRetry={loadClients} />}

      {loading ? (
        <LoadingPanel />
      ) : activeData ? (
        <>
          {/* Explanation of IID vs Non-IID */}
          <SwissPanel className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#171717]">{activeData.experiment_name}</h2>
                <RegimeTag experimentType={activeData.experiment_type} />
              </div>
              <SplitTag split="Train Client Split" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#737373]">
              <strong className="text-[#171717]">IID Partitioning:</strong> Each organization receives an
              approximately equal slice (~309,671 samples, ~27.18% malicious) drawn uniformly across attack
              categories.{' '}
              <strong className="text-[#171717]">Non-IID Partitioning:</strong> Partitions are
              deliberately imbalanced in both sample volume (ranging from 112,138 to 824,662 records) and
              malicious label density (from 10.98% to 77.21%). Standard{' '}
              <strong className="text-[#171717]">FedAvg</strong> assigns each client an aggregation weight
              proportional to its training sample count.
            </p>
          </SwissPanel>

          {/* Visual Differentiator: Federated Contribution Timeline */}
          <FederatedContributionTimeline
            experimentName={activeData.experiment_name}
            clients={activeData.clients.map((c) => c.client_id)}
            roundMetrics={activeData.round_metrics}
            rounds={activeRounds}
          />

          {/* Required Visualizations Grid */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* 1. Client Dataset Distribution */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Client Dataset Volume</h3>
                <SplitTag split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="client" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => val.toLocaleString()}
                    />
                    <Bar dataKey="TotalSamples" name="Training Samples" fill="#171717" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>

            {/* 2. Benign vs Malicious Distribution */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Benign vs. Malicious Split</h3>
                <SplitTag split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="client" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => val.toLocaleString()}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Benign" stackId="lbl" fill="#737373" />
                    <Bar dataKey="Malicious" stackId="lbl" fill="#FF4F00" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>

            {/* 3. Aggregation-Weight Comparison */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">FedAvg Aggregation Weights (%)</h3>
                <span className="text-xs text-[#737373]">Proportional to sample count</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeAndLabelData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="client" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Bar dataKey="WeightPct" name="Aggregation Weight %" fill="#FF4F00" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>

            {/* 5. IID vs Non-IID Sample Count Comparison */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">
                  IID vs. Non-IID Dataset Size Comparison
                </h3>
                <SplitTag split="Train Client Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={iidVsNonIidComparison}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="client" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => val.toLocaleString()}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="IID_Samples" name="IID Samples" fill="#171717" />
                    <Bar dataKey="NonIID_Samples" name="Non-IID Samples" fill="#FF4F00" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>
          </div>

          {/* Comparative Five-Client Table */}
          <SwissPanel className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-5 py-4">
              <h3 className="text-sm font-bold text-[#171717]">
                Client Partition &amp; Participation Summary
              </h3>
              <span className="text-xs text-[#737373]">
                Local training duration shown as recorded per client round if available
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E5E5E5] text-left text-xs">
                <thead className="bg-[#EFEFF1] font-semibold uppercase tracking-wider text-[#737373]">
                  <tr>
                    <th className="px-4 py-3">Client ID</th>
                    <th className="px-3 py-3 text-right">Samples</th>
                    <th className="px-3 py-3 text-right">Benign</th>
                    <th className="px-3 py-3 text-right">Malicious</th>
                    <th className="px-3 py-3 text-right">Malicious %</th>
                    <th className="px-3 py-3 text-right">FedAvg Weight</th>
                    <th className="px-3 py-3 text-right">Rounds</th>
                    <th className="px-3 py-3 text-right">Mean Local Loss</th>
                    <th className="px-4 py-3 text-right">Latest Local Duration</th>
                  </tr>
                </thead>
                <tbody className="tabular divide-y divide-[#E5E5E5] bg-white">
                  {activeData.clients.map((c) => {
                    const malRatio =
                      c.training_samples > 0 ? c.malicious_count / c.training_samples : 0
                    const latestRoundRec = [...activeData.round_metrics]
                      .reverse()
                      .find((rm) => rm.client_id === c.client_id)
                    return (
                      <tr key={c.client_id} className="hover:bg-[#F7F7F8]">
                        <td className="px-4 py-3 font-bold text-[#171717]">{c.client_id}</td>
                        <td className="px-3 py-3 text-right font-semibold">
                          {formatInt(c.training_samples)}
                        </td>
                        <td className="px-3 py-3 text-right text-[#737373]">
                          {formatInt(c.benign_count)}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-[#FF4F00]">
                          {formatInt(c.malicious_count)}
                        </td>
                        <td className="px-3 py-3 text-right">{formatPct(malRatio)}</td>
                        <td className="px-3 py-3 text-right font-bold">
                          {formatPct(c.latest_aggregation_weight)}
                        </td>
                        <td className="px-3 py-3 text-right">{c.rounds_participated}</td>
                        <td className="px-3 py-3 text-right">{formatNum(c.mean_training_loss)}</td>
                        <td className="px-4 py-3 text-right text-[#737373]">
                          {latestRoundRec?.training_duration_seconds !== null &&
                          latestRoundRec?.training_duration_seconds !== undefined
                            ? formatDuration(latestRoundRec.training_duration_seconds)
                            : 'Not recorded'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </SwissPanel>
        </>
      ) : (
        <SwissPanel className="p-8 text-center text-xs text-[#737373]">
          No multi-client federated experiments found.
        </SwissPanel>
      )}
    </div>
  )
}
