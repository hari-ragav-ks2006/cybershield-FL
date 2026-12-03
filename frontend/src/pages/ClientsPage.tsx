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
import { Network } from 'lucide-react'
import { extractErrorMessage, getExperimentClients, getExperiments } from '../services/api'
import type { ExperimentClientsResponse, ExperimentSummary } from '../types/api'
import { formatInt, formatNum, formatPct, formatTypeLabel } from '../constants/features'
import { Badge, Card, ErrorBanner, LoadingState, PageHeader, typeBadgeVariant } from '../components/ui'

export function ClientsPage() {
  const [federatedExperiments, setFederatedExperiments] = useState<ExperimentSummary[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [clientData, setClientData] = useState<ExperimentClientsResponse | null>(null)
  const [allClientsByExp, setAllClientsByExp] = useState<ExperimentClientsResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const expRes = await getExperiments({ limit: 50 })
      const fed = expRes.items.filter((e) => e.total_clients > 1)
      setFederatedExperiments(fed)
      if (fed.length > 0) {
        const allClientResponses = await Promise.all(
          fed.map((e) => getExperimentClients(e.id, { limit: 200 }))
        )
        setAllClientsByExp(allClientResponses)
        const activeId = selectedId && fed.some((e) => e.id === selectedId) ? selectedId : fed[0].id
        setSelectedId(activeId)
        setClientData(
          allClientResponses.find((c) => c.experiment_id === activeId) ?? allClientResponses[0]
        )
      }
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [selectedId])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleSelect = (id: number) => {
    setSelectedId(id)
    const found = allClientsByExp.find((c) => c.experiment_id === id)
    if (found) setClientData(found)
  }

  const distributionChartData = (clientData?.clients ?? []).map((c) => ({
    client: c.client_id,
    Benign: c.benign_count,
    Malicious: c.malicious_count,
    total: c.training_samples,
    weightPct: Number(((c.latest_aggregation_weight ?? 0) * 100).toFixed(2)),
  }))

  const lossChartData = (clientData?.clients ?? []).map((c) => ({
    client: c.client_id,
    meanLoss: Number((c.mean_training_loss ?? 0).toFixed(4)),
    latestLoss: Number((c.latest_training_loss ?? 0).toFixed(4)),
  }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Federated Clients &amp; Data Heterogeneity"
        subtitle="Inspect per-organization dataset volume, Benign vs. Malicious skew, FedAvg aggregation weights, and client training loss."
        action={
          federatedExperiments.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {federatedExperiments.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => handleSelect(exp.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    selectedId === exp.id
                      ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                      : 'border-edge bg-surface text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  {formatTypeLabel(exp.experiment_type)}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : clientData ? (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Network className="h-5 w-5 text-cyan-400" />
                <h2 className="text-base font-bold text-white">{clientData.experiment_name}</h2>
                <Badge variant={typeBadgeVariant(clientData.experiment_type)}>
                  {formatTypeLabel(clientData.experiment_type)}
                </Badge>
              </div>
              <span className="text-xs text-slate-400">
                {clientData.total_clients} Federated Clients • {clientData.round_metrics_total} client-round
                records
              </span>
            </div>
          </Card>

          {/* Charts */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-1 text-sm font-semibold text-white">
                Benign vs. Malicious Sample Distribution
              </h3>
              <p className="mb-4 text-xs text-slate-400">
                Shows class imbalance across the five organizations for the selected regime.
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={distributionChartData}>
                    <CartesianGrid stroke="#1e2d4a" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0d1424',
                        borderColor: '#1e2d4a',
                        borderRadius: '0.5rem',
                        color: '#f8fafc',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Benign" stackId="a" fill="#34d399" />
                    <Bar dataKey="Malicious" stackId="a" fill="#fbbf24" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="mb-1 text-sm font-semibold text-white">
                Local Client Training Loss (Latest vs. Mean)
              </h3>
              <p className="mb-4 text-xs text-slate-400">
                Mean local BCE loss across rounds compared with the final round.
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={lossChartData}>
                    <CartesianGrid stroke="#1e2d4a" strokeDasharray="3 3" />
                    <XAxis dataKey="client" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0d1424',
                        borderColor: '#1e2d4a',
                        borderRadius: '0.5rem',
                        color: '#f8fafc',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="meanLoss" name="Mean Loss" fill="#818cf8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="latestLoss" name="Latest Round Loss" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Client Aggregate Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-edge px-5 py-4">
              <h3 className="text-sm font-semibold text-white">Client Partition Summary</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-edge text-left text-sm">
                <thead className="bg-obsidian/70 text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Client ID</th>
                    <th className="px-4 py-3 text-right">Samples</th>
                    <th className="px-4 py-3 text-right">Benign</th>
                    <th className="px-4 py-3 text-right">Malicious</th>
                    <th className="px-4 py-3 text-right">Malicious Ratio</th>
                    <th className="px-4 py-3 text-right">FedAvg Weight</th>
                    <th className="px-4 py-3 text-right">Rounds</th>
                    <th className="px-4 py-3 text-right">Mean Loss</th>
                    <th className="px-4 py-3 text-right">Latest Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge/60 font-mono text-xs">
                  {clientData.clients.map((c) => {
                    const malRatio =
                      c.training_samples > 0 ? c.malicious_count / c.training_samples : 0
                    return (
                      <tr key={c.client_id} className="hover:bg-surface/40">
                        <td className="px-4 py-3 font-semibold text-cyan-300">{c.client_id}</td>
                        <td className="px-4 py-3 text-right">{formatInt(c.training_samples)}</td>
                        <td className="px-4 py-3 text-right text-emerald-300">
                          {formatInt(c.benign_count)}
                        </td>
                        <td className="px-4 py-3 text-right text-amber-300">
                          {formatInt(c.malicious_count)}
                        </td>
                        <td className="px-4 py-3 text-right">{formatPct(malRatio)}</td>
                        <td className="px-4 py-3 text-right">
                          {formatPct(c.latest_aggregation_weight)}
                        </td>
                        <td className="px-4 py-3 text-right">{c.rounds_participated}</td>
                        <td className="px-4 py-3 text-right">{formatNum(c.mean_training_loss)}</td>
                        <td className="px-4 py-3 text-right">{formatNum(c.latest_training_loss)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* IID vs Non-IID Comparison Strip */}
          {allClientsByExp.length > 1 && (
            <div className="grid gap-4 md:grid-cols-2">
              {allClientsByExp.map((expClients) => (
                <Card key={expClients.experiment_id} className="p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">
                      {formatTypeLabel(expClients.experiment_type)}
                    </span>
                    <Badge variant={typeBadgeVariant(expClients.experiment_type)}>
                      {expClients.total_clients} Clients
                    </Badge>
                  </div>
                  <div className="space-y-2 text-xs">
                    {expClients.clients.map((c) => {
                      const malPct =
                        c.training_samples > 0 ? (c.malicious_count / c.training_samples) * 100 : 0
                      return (
                        <div key={c.client_id} className="space-y-1">
                          <div className="flex justify-between font-mono">
                            <span className="text-slate-300">{c.client_id}</span>
                            <span className="text-slate-400">
                              {formatInt(c.training_samples)} rows ({malPct.toFixed(1)}% malicious)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-obsidian">
                            <div
                              className="h-full bg-amber-400"
                              style={{ width: `${Math.min(100, Math.max(0, malPct))}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <Card className="p-8 text-center text-sm text-slate-400">
          No multi-client federated experiments found.
        </Card>
      )}
    </div>
  )
}
