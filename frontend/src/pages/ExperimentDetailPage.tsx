import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Clock, Cpu, Settings2 } from 'lucide-react'
import {
  extractErrorMessage,
  getExperimentDetail,
  getExperimentRounds,
  getExperiments,
} from '../services/api'
import type { ExperimentDetail, ExperimentSummary, RoundMetric } from '../types/api'
import {
  formatDuration,
  formatInt,
  formatNum,
  formatPct,
  formatTypeLabel,
} from '../constants/features'
import { Badge, Card, ErrorBanner, LoadingState, PageHeader, typeBadgeVariant } from '../components/ui'

export function ExperimentDetailPage() {
  const { experimentId } = useParams<{ experimentId?: string }>()
  const navigate = useNavigate()

  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(
    experimentId ? Number(experimentId) : null
  )
  const [detail, setDetail] = useState<ExperimentDetail | null>(null)
  const [rounds, setRounds] = useState<RoundMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (experimentId) {
      setSelectedId(Number(experimentId))
    }
  }, [experimentId])

  useEffect(() => {
    let active = true
    getExperiments({ limit: 50 })
      .then((res) => {
        if (!active) return
        setExperiments(res.items)
        if (!experimentId && res.items.length > 0) {
          const defaultExp =
            res.items.find((e) => e.experiment_type === 'federated_iid') ?? res.items[0]
          setSelectedId(defaultExp.id)
        }
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err))
      })
    return () => {
      active = false
    }
  }, [experimentId])

  const loadSelected = useCallback(async () => {
    if (!selectedId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [expDetail, expRounds] = await Promise.all([
        getExperimentDetail(selectedId),
        getExperimentRounds(selectedId, { limit: 200 }),
      ])
      setDetail(expDetail)
      setRounds(expRounds.items)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [selectedId])

  useEffect(() => {
    loadSelected()
  }, [loadSelected])

  const roundChartData = rounds.map((r) => ({
    round: r.round_number,
    trainLoss: r.training_loss,
    valLoss: r.validation_loss,
    accuracyPct: r.accuracy !== null ? Number((r.accuracy * 100).toFixed(2)) : null,
    f1Pct: r.f1_score !== null ? Number((r.f1_score * 100).toFixed(2)) : null,
    rocAucPct: r.roc_auc !== null ? Number((r.roc_auc * 100).toFixed(2)) : null,
    prAucPct: r.pr_auc !== null ? Number((r.pr_auc * 100).toFixed(2)) : null,
  }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Experiment Details"
        subtitle="Inspect hyperparameters, test evaluation, confusion matrix, and round-by-round convergence curves."
        action={
          experiments.length > 0 ? (
            <select
              aria-label="Select experiment"
              value={selectedId ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value)
                setSelectedId(nextId)
                navigate(`/experiments/${nextId}`)
              }}
              className="rounded-lg border border-edge bg-surface px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
            >
              {experiments.map((exp) => (
                <option key={exp.id} value={exp.id}>
                  #{exp.id} — {exp.experiment_name} ({formatTypeLabel(exp.experiment_type)})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadSelected} />}

      {loading ? (
        <LoadingState />
      ) : detail ? (
        <>
          {/* Summary KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <Badge variant={typeBadgeVariant(detail.experiment_type)}>
                  {formatTypeLabel(detail.experiment_type)}
                </Badge>
                <span className="font-mono text-xs text-slate-400">ID #{detail.id}</span>
              </div>
              <div className="mt-2 break-words text-base font-bold text-white">{detail.experiment_name}</div>
              <div className="mt-1 text-xs text-slate-400">
                {detail.algorithm} • {detail.total_clients} client{detail.total_clients === 1 ? '' : 's'}
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Test F1 / Accuracy</span>
                <Cpu className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-cyan-300">
                {formatPct(detail.test_f1)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Accuracy {formatPct(detail.test_accuracy)} • Precision {formatPct(detail.test_precision)} • Recall{' '}
                {formatPct(detail.test_recall)}
              </div>
            </Card>

            <Card className="p-4">
              <div className="text-xs text-slate-400">Ranking &amp; Loss</div>
              <div className="mt-2 font-mono text-2xl font-bold text-white">
                {formatPct(detail.test_pr_auc)}{' '}
                <span className="text-xs font-normal text-slate-400">PR-AUC</span>
              </div>
              <div className="mt-1 text-xs text-slate-400">
                ROC-AUC {formatPct(detail.test_roc_auc)} • Test Loss {formatNum(detail.test_loss)}
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Training Schedule</span>
                <Clock className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-white">
                Best #{detail.best_round ?? '—'}
                <span className="text-sm font-normal text-slate-500"> / {detail.total_rounds}</span>
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Best Val Loss {formatNum(detail.best_validation_loss)} •{' '}
                {formatDuration(detail.training_duration_seconds)}
              </div>
            </Card>
          </div>

          {/* Round-by-Round Charts */}
          {roundChartData.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-5">
                <h3 className="mb-4 text-sm font-semibold text-white">
                  Loss Convergence ({detail.experiment_type === 'centralized' ? 'Epoch' : 'Round'})
                </h3>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={roundChartData}>
                      <CartesianGrid stroke="#1e2d4a" strokeDasharray="3 3" />
                      <XAxis dataKey="round" stroke="#94a3b8" fontSize={12} />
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
                      <Line
                        type="monotone"
                        dataKey="trainLoss"
                        name="Training Loss"
                        stroke="#22d3ee"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="valLoss"
                        name="Validation Loss"
                        stroke="#fbbf24"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="p-5">
                <h3 className="mb-4 text-sm font-semibold text-white">
                  Validation Classification Metrics (%)
                </h3>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={roundChartData}>
                      <CartesianGrid stroke="#1e2d4a" strokeDasharray="3 3" />
                      <XAxis dataKey="round" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} domain={['auto', 100]} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0d1424',
                          borderColor: '#1e2d4a',
                          borderRadius: '0.5rem',
                          color: '#f8fafc',
                        }}
                        formatter={(val: number) => `${val.toFixed(2)}%`}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="accuracyPct"
                        name="Accuracy %"
                        stroke="#34d399"
                        strokeWidth={2}
                        dot={{ r: 2 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="f1Pct"
                        name="F1 %"
                        stroke="#818cf8"
                        strokeWidth={2}
                        dot={{ r: 2 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="rocAucPct"
                        name="ROC-AUC %"
                        stroke="#f472b6"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="prAucPct"
                        name="PR-AUC %"
                        stroke="#38bdf8"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}

          {/* Confusion Matrix + Configuration */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Test Confusion Matrix</h3>
              {detail.confusion_matrix ? (
                <div className="grid grid-cols-2 gap-2 text-center text-xs">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="text-emerald-300/80">TN</div>
                    <div className="mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.true_negatives)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                    <div className="text-amber-300/80">FP</div>
                    <div className="mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.false_positives)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
                    <div className="text-rose-300/80">FN</div>
                    <div className="mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.false_negatives)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3">
                    <div className="text-cyan-300/80">TP</div>
                    <div className="mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.true_positives)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">No confusion matrix stored.</p>
              )}
            </Card>

            <Card className="p-5 lg:col-span-2">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Settings2 className="h-4 w-4 text-cyan-400" />
                Configuration Snapshot
              </div>
              <pre className="max-h-56 overflow-auto rounded-lg border border-edge bg-obsidian p-3 font-mono text-xs text-slate-300">
                {JSON.stringify(detail.configuration ?? {}, null, 2)}
              </pre>
            </Card>
          </div>

          {/* Round Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-edge px-5 py-4">
              <h3 className="text-sm font-semibold text-white">
                Round / Epoch History ({rounds.length} entries)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-edge text-left text-xs">
                <thead className="bg-obsidian/70 uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Round</th>
                    <th className="px-4 py-3 text-right">Train Loss</th>
                    <th className="px-4 py-3 text-right">Val Loss</th>
                    <th className="px-4 py-3 text-right">Accuracy</th>
                    <th className="px-4 py-3 text-right">Precision</th>
                    <th className="px-4 py-3 text-right">Recall</th>
                    <th className="px-4 py-3 text-right">F1</th>
                    <th className="px-4 py-3 text-right">ROC-AUC</th>
                    <th className="px-4 py-3 text-right">PR-AUC</th>
                    <th className="px-4 py-3 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge/60 font-mono">
                  {rounds.map((r) => (
                    <tr
                      key={r.id}
                      className={
                        r.round_number === detail.best_round
                          ? 'bg-cyan-500/10 text-cyan-200'
                          : 'hover:bg-surface/40'
                      }
                    >
                      <td className="px-4 py-2.5 font-semibold">
                        #{r.round_number} {r.round_number === detail.best_round ? '★' : ''}
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatNum(r.training_loss)}</td>
                      <td className="px-4 py-2.5 text-right">{formatNum(r.validation_loss)}</td>
                      <td className="px-4 py-2.5 text-right">{formatPct(r.accuracy)}</td>
                      <td className="px-4 py-2.5 text-right">{formatPct(r.precision)}</td>
                      <td className="px-4 py-2.5 text-right">{formatPct(r.recall)}</td>
                      <td className="px-4 py-2.5 text-right">{formatPct(r.f1_score)}</td>
                      <td className="px-4 py-2.5 text-right">{formatPct(r.roc_auc)}</td>
                      <td className="px-4 py-2.5 text-right">{formatPct(r.pr_auc)}</td>
                      <td className="px-4 py-2.5 text-right">{formatDuration(r.duration_seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <Card className="p-8 text-center text-sm text-slate-400">
          Select an experiment to inspect details.
        </Card>
      )}
    </div>
  )
}
