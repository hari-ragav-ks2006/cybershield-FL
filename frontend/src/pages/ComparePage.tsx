import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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
import { ArrowRight, Lock, Scale } from 'lucide-react'
import { extractErrorMessage, getExperimentComparison } from '../services/api'
import type { ComparisonRow, ExperimentCompareResponse } from '../types/api'
import {
  formatDuration,
  formatInt,
  formatNum,
  formatPct,
  formatTypeLabel,
} from '../constants/features'
import { Badge, Card, ErrorBanner, LoadingState, PageHeader, typeBadgeVariant } from '../components/ui'

function formatDeltaPct(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val >= 0 ? '+' : ''
  return `${sign}${(val * 100).toFixed(2)} pts`
}

function ConfusionMatrixBox({ row }: { row: ComparisonRow }) {
  const cm = row.confusion_matrix
  if (!cm) {
    return (
      <Card className="p-4">
        <div className="text-sm font-semibold text-white">{row.experiment_name}</div>
        <p className="mt-2 text-xs text-slate-400">No confusion matrix available.</p>
      </Card>
    )
  }

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <Badge variant={typeBadgeVariant(row.experiment_type)}>
            {formatTypeLabel(row.experiment_type)}
          </Badge>
          <h4 className="mt-1.5 text-sm font-bold text-white">{row.experiment_name}</h4>
        </div>
        <Link
          to={`/experiments/${row.experiment_id}`}
          className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
        >
          Details →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 text-center text-xs">
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
          <div className="text-[11px] text-emerald-300/80">True Negatives</div>
          <div className="mt-1 font-mono text-base font-bold text-emerald-200">
            {formatInt(cm.true_negatives)}
          </div>
          <div className="text-[10px] text-slate-400">Actual 0 • Pred 0</div>
        </div>
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
          <div className="text-[11px] text-amber-300/80">False Positives</div>
          <div className="mt-1 font-mono text-base font-bold text-amber-200">
            {formatInt(cm.false_positives)}
          </div>
          <div className="text-[10px] text-slate-400">Actual 0 • Pred 1</div>
        </div>
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
          <div className="text-[11px] text-rose-300/80">False Negatives</div>
          <div className="mt-1 font-mono text-base font-bold text-rose-200">
            {formatInt(cm.false_negatives)}
          </div>
          <div className="text-[10px] text-slate-400">Actual 1 • Pred 0</div>
        </div>
        <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3">
          <div className="text-[11px] text-cyan-300/80">True Positives</div>
          <div className="mt-1 font-mono text-base font-bold text-cyan-200">
            {formatInt(cm.true_positives)}
          </div>
          <div className="text-[10px] text-slate-400">Actual 1 • Pred 1</div>
        </div>
      </div>
    </Card>
  )
}

export function ComparePage() {
  const [data, setData] = useState<ExperimentCompareResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [zoomAxis, setZoomAxis] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getExperimentComparison()
      setData(res)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const chartData = (data?.experiments ?? []).map((exp) => ({
    name: formatTypeLabel(exp.experiment_type),
    Accuracy: Number(((exp.test_accuracy ?? 0) * 100).toFixed(2)),
    Precision: Number(((exp.test_precision ?? 0) * 100).toFixed(2)),
    Recall: Number(((exp.test_recall ?? 0) * 100).toFixed(2)),
    F1: Number(((exp.test_f1 ?? 0) * 100).toFixed(2)),
    ROC_AUC: Number(((exp.test_roc_auc ?? 0) * 100).toFixed(2)),
    PR_AUC: Number(((exp.test_pr_auc ?? 0) * 100).toFixed(2)),
  }))

  const deltaPairs = Object.entries(data?.deltas ?? {})

  return (
    <div className="space-y-6">
      <PageHeader
        title="Centralized vs. Federated Comparison"
        subtitle="Side-by-side test set evaluation across Centralized, Federated IID, and Federated Non-IID regimes."
        action={
          <button
            type="button"
            onClick={() => setZoomAxis((z) => !z)}
            className="rounded-lg border border-edge bg-surface px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/50"
          >
            {zoomAxis ? 'Y-Axis: Zoomed (65–100%)' : 'Y-Axis: Full (0–100%)'}
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : data && data.experiments.length > 0 ? (
        <>
          {/* Bar Chart */}
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white">Evaluation Metrics (%)</h3>
              <span className="text-xs text-slate-400">
                Measured on the isolated Edge-IIoTset test split
              </span>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                  <CartesianGrid stroke="#1e2d4a" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={12}
                    domain={zoomAxis ? [65, 100] : [0, 100]}
                    unit="%"
                  />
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
                  <Bar dataKey="Accuracy" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Precision" fill="#34d399" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Recall" fill="#fbbf24" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="F1" fill="#818cf8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="ROC_AUC" name="ROC-AUC" fill="#f472b6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="PR_AUC" name="PR-AUC" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Summary Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-edge px-5 py-4">
              <h3 className="text-base font-semibold text-white">Benchmark Metrics Table</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-edge text-left text-xs">
                <thead className="bg-obsidian/70 uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Experiment</th>
                    <th className="px-3 py-2.5">Algorithm</th>
                    <th className="px-2.5 py-2.5 text-right">Acc</th>
                    <th className="px-2.5 py-2.5 text-right">Prec</th>
                    <th className="px-2.5 py-2.5 text-right">Rec</th>
                    <th className="px-2.5 py-2.5 text-right">F1</th>
                    <th className="px-2.5 py-2.5 text-right">ROC-AUC</th>
                    <th className="px-2.5 py-2.5 text-right">PR-AUC</th>
                    <th className="px-2.5 py-2.5 text-right">Loss</th>
                    <th className="px-2.5 py-2.5 text-right">Time</th>
                    <th className="px-3 py-2.5 text-right">Rounds</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge/60">
                  {data.experiments.map((row) => (
                    <tr key={row.experiment_id} className="hover:bg-surface/40">
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/experiments/${row.experiment_id}`}
                          className="font-semibold text-cyan-300 hover:underline"
                        >
                          {row.experiment_name}
                        </Link>
                        <div className="text-[11px] text-slate-400">
                          {formatTypeLabel(row.experiment_type)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">{row.algorithm}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono">{formatPct(row.test_accuracy)}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono">{formatPct(row.test_precision)}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono">{formatPct(row.test_recall)}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-cyan-300">
                        {formatPct(row.test_f1)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono">{formatPct(row.test_roc_auc)}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono">{formatPct(row.test_pr_auc)}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono">{formatNum(row.test_loss)}</td>
                      <td className="px-2.5 py-2.5 text-right text-[11px] text-slate-300">
                        {formatDuration(row.training_duration_seconds)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-300">
                        {row.best_round ?? '—'}/{row.total_rounds}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Pairwise Deltas */}
          {deltaPairs.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              {deltaPairs.map(([key, metrics]) => (
                <Card key={key} className="p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Scale className="h-4 w-4 text-cyan-400" />
                    {key.replace(/_/g, ' ')}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    {Object.entries(metrics).map(([metricKey, deltaVal]) => (
                      <div key={metricKey} className="rounded-lg bg-obsidian/70 px-2.5 py-2">
                        <div className="text-slate-400">{metricKey.replace('test_', '')}</div>
                        <div
                          className={`font-mono font-semibold ${
                            (deltaVal ?? 0) >= 0 ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {metricKey.includes('loss')
                            ? `${(deltaVal ?? 0) >= 0 ? '+' : ''}${formatNum(deltaVal)}`
                            : formatDeltaPct(deltaVal)}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Confusion Matrices */}
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-white">Test Confusion Matrices</h3>
            <div className="grid gap-4 lg:grid-cols-3">
              {data.experiments.map((row) => (
                <ConfusionMatrixBox key={row.experiment_id} row={row} />
              ))}
            </div>
          </div>

          {/* Privacy & IID vs Non-IID Interpretation */}
          <Card className="border-amber-500/30 bg-panel p-5">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-white">
                  Privacy-Utility Trade-Off &amp; Data Heterogeneity Notes
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Under <strong>IID</strong> partitioning, FedAvg closely matches centralized training
                  because every client sees a statistically representative mix of benign and malicious
                  traffic. Under <strong>Non-IID</strong> partitioning, attack categories are skewed across
                  the five organizations, creating client-drift in local gradients and lowering global
                  recall and F1—while preserving strict data locality where raw network logs never leave
                  any site.
                </p>
                {data.privacy_notes.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-xs text-slate-400">
                    {data.privacy_notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
                <div className="pt-1">
                  <Link
                    to="/clients"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                  >
                    Inspect Client Label Skew <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </Card>
        </>
      ) : (
        <Card className="p-8 text-center text-sm text-slate-400">
          No comparison data available.
        </Card>
      )}
    </div>
  )
}
