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
import { ArrowRight, Scale } from 'lucide-react'
import { extractErrorMessage, getExperimentComparison } from '../services/api'
import type { ComparisonRow, ExperimentCompareResponse } from '../types/api'
import { formatDuration, formatInt, formatNum, formatPct, formatTypeLabel } from '../constants/features'
import {
  ErrorNotice,
  LoadingSkeleton,
  PageHeroHeader,
  RegimeBadge,
  SplitBadge,
  SurfacePanel,
} from '../components/common/ObservatoryUI'

function formatDeltaPts(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val >= 0 ? '+' : ''
  return `${sign}${(val * 100).toFixed(2)} pts`
}

function ConfusionMatrixPanel({ row }: { row: ComparisonRow }) {
  const cm = row.confusion_matrix
  return (
    <SurfacePanel className="p-4">
      <div className="flex items-start justify-between gap-2 border-b border-obs-border pb-3">
        <div>
          <RegimeBadge experimentType={row.experiment_type} />
          <h3 className="mt-2 font-display text-sm font-bold text-white">{row.experiment_name}</h3>
        </div>
        <SplitBadge split="Test Split" />
      </div>

      {cm ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
          <div className="rounded border border-obs-benign/30 bg-obs-benign/10 p-3">
            <div className="text-[11px] font-medium text-obs-benign">True Negatives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-white">
              {formatInt(cm.true_negatives)}
            </div>
            <div className="text-[10px] text-obs-muted">Benign → Benign</div>
          </div>
          <div className="rounded border border-obs-warning/30 bg-obs-warning/10 p-3">
            <div className="text-[11px] font-medium text-obs-warning">False Positives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-white">
              {formatInt(cm.false_positives)}
            </div>
            <div className="text-[10px] text-obs-muted">Benign → Malicious</div>
          </div>
          <div className="rounded border border-obs-malicious/30 bg-obs-malicious/10 p-3">
            <div className="text-[11px] font-medium text-obs-malicious">False Negatives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-white">
              {formatInt(cm.false_negatives)}
            </div>
            <div className="text-[10px] text-obs-muted">Malicious → Benign</div>
          </div>
          <div className="rounded border border-obs-cyan/30 bg-obs-cyan/10 p-3">
            <div className="text-[11px] font-medium text-obs-cyan">True Positives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-white">
              {formatInt(cm.true_positives)}
            </div>
            <div className="text-[10px] text-obs-muted">Malicious → Malicious</div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-obs-muted">Confusion matrix unavailable.</p>
      )}

      <div className="mt-3 flex items-center justify-between text-[11px] text-obs-muted">
        <span className="font-mono">
          Test Loss: <strong className="text-white">{formatNum(row.test_loss)}</strong>
        </span>
        <Link
          to={`/experiments/${row.experiment_id}`}
          className="inline-flex items-center gap-1 font-semibold text-obs-cyan hover:underline"
        >
          Round Details <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </SurfacePanel>
  )
}

export function ExperimentsComparePage() {
  const [data, setData] = useState<ExperimentCompareResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [zoomScale, setZoomScale] = useState(true)

  const loadComparison = useCallback(async () => {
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
    loadComparison()
  }, [loadComparison])

  const domainBounds: [number, number] = zoomScale ? [65, 100] : [0, 100]
  const chartData = (data?.experiments ?? []).map((exp) => ({
    regime: formatTypeLabel(exp.experiment_type),
    Accuracy: Number(((exp.test_accuracy ?? 0) * 100).toFixed(2)),
    Precision: Number(((exp.test_precision ?? 0) * 100).toFixed(2)),
    Recall: Number(((exp.test_recall ?? 0) * 100).toFixed(2)),
    F1: Number(((exp.test_f1 ?? 0) * 100).toFixed(2)),
    ROC_AUC: Number(((exp.test_roc_auc ?? 0) * 100).toFixed(2)),
    PR_AUC: Number(((exp.test_pr_auc ?? 0) * 100).toFixed(2)),
  }))

  const deltaPairs = Object.entries(data?.deltas ?? {})

  return (
    <div className="space-y-8">
      <PageHeroHeader
        eyebrow="02 · Experiment Comparison"
        title="Centralized vs. Federated Performance Analysis"
        subtitle="Controlled evaluation on the isolated Edge-IIoTset test split comparing Centralized baseline, Federated IID, and Federated Non-IID."
        action={
          <button
            type="button"
            onClick={() => setZoomScale((z) => !z)}
            className="rounded border border-obs-border bg-obs-panel px-3 py-2 font-mono text-xs font-medium text-white transition hover:border-obs-cyan/60"
          >
            {zoomScale ? 'Y-Axis: 65–100%' : 'Y-Axis: 0–100%'}
          </button>
        }
      />

      {error && (
        <ErrorNotice title="Failed to load experiment comparison" message={error} onRetry={loadComparison} />
      )}

      {loading ? (
        <LoadingSkeleton />
      ) : data && data.experiments.length > 0 ? (
        <>
          {/* Summary Table */}
          <SurfacePanel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-obs-border px-5 py-4">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  Benchmark Metrics Table
                </h2>
                <SplitBadge split="Test Split" />
              </div>
              <span className="font-mono text-[11px] text-obs-muted">
                Best Val Loss comes from Validation Split checkpoint selection
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-obs-border text-left text-xs">
                <thead className="bg-obs-base font-mono text-[11px] uppercase tracking-wider text-obs-muted">
                  <tr>
                    <th className="px-4 py-3">Experiment</th>
                    <th className="px-3 py-3">Algorithm</th>
                    <th className="px-2.5 py-3 text-right">Acc</th>
                    <th className="px-2.5 py-3 text-right">Prec</th>
                    <th className="px-2.5 py-3 text-right">Rec</th>
                    <th className="px-2.5 py-3 text-right">F1</th>
                    <th className="px-2.5 py-3 text-right">ROC-AUC</th>
                    <th className="px-2.5 py-3 text-right">PR-AUC</th>
                    <th className="px-2.5 py-3 text-right">Test Loss</th>
                    <th className="px-2.5 py-3 text-right">Val Loss</th>
                    <th className="px-2.5 py-3 text-right">Time</th>
                    <th className="px-4 py-3 text-right">Rounds</th>
                  </tr>
                </thead>
                <tbody className="tabular divide-y divide-obs-border/70 font-mono">
                  {data.experiments.map((row) => (
                    <tr key={row.experiment_id} className="hover:bg-obs-elevated/40">
                      <td className="px-4 py-3 font-sans">
                        <Link
                          to={`/experiments/${row.experiment_id}`}
                          className="font-semibold text-white hover:text-obs-cyan"
                        >
                          {row.experiment_name}
                        </Link>
                        <div className="mt-1">
                          <RegimeBadge experimentType={row.experiment_type} />
                        </div>
                      </td>
                      <td className="px-3 py-3 font-sans text-obs-muted">{row.algorithm}</td>
                      <td className="px-2.5 py-3 text-right text-white">
                        {formatPct(row.test_accuracy)}
                      </td>
                      <td className="px-2.5 py-3 text-right">{formatPct(row.test_precision)}</td>
                      <td className="px-2.5 py-3 text-right">{formatPct(row.test_recall)}</td>
                      <td className="px-2.5 py-3 text-right font-semibold text-obs-cyan">
                        {formatPct(row.test_f1)}
                      </td>
                      <td className="px-2.5 py-3 text-right">{formatPct(row.test_roc_auc)}</td>
                      <td className="px-2.5 py-3 text-right">{formatPct(row.test_pr_auc)}</td>
                      <td className="px-2.5 py-3 text-right text-obs-muted">
                        {formatNum(row.test_loss)}
                      </td>
                      <td className="px-2.5 py-3 text-right text-obs-dim">
                        {formatNum(row.best_validation_loss)}
                      </td>
                      <td className="px-2.5 py-3 text-right text-obs-muted">
                        {formatDuration(row.training_duration_seconds)}
                      </td>
                      <td className="px-4 py-3 text-right text-obs-muted">
                        {row.best_round ?? '—'}/{row.total_rounds}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfacePanel>

          {/* Interactive Charts Grid */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfacePanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Precision vs. Malicious Recall Trade-Off (%)
                </h3>
                <SplitBadge split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#080E1A',
                        border: '1px solid #1E2D47',
                        borderRadius: '6px',
                        color: '#F1F5F9',
                        fontSize: 12,
                      }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Precision" fill="#22D3EE" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Recall" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Accuracy &amp; F1 Score (%)
                </h3>
                <SplitBadge split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#080E1A',
                        border: '1px solid #1E2D47',
                        borderRadius: '6px',
                        color: '#F1F5F9',
                        fontSize: 12,
                      }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Accuracy" fill="#38BDF8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="F1" name="F1 Score" fill="#10B981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-5 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Ranking Discrimination: ROC-AUC vs. PR-AUC (%)
                </h3>
                <SplitBadge split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#080E1A',
                        border: '1px solid #1E2D47',
                        borderRadius: '6px',
                        color: '#F1F5F9',
                        fontSize: 12,
                      }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="ROC_AUC" name="ROC-AUC" fill="#22D3EE" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="PR_AUC" name="PR-AUC" fill="#10B981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>
          </div>

          {/* Confusion Matrices */}
          <div className="space-y-3">
            <h2 className="font-display text-base font-bold text-white">
              Confusion Matrices: False Positives vs. Missed Attacks
            </h2>
            <div className="grid gap-4 lg:grid-cols-3">
              {data.experiments.map((row) => (
                <ConfusionMatrixPanel key={row.experiment_id} row={row} />
              ))}
            </div>
          </div>

          {/* Pairwise Deltas */}
          {deltaPairs.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              {deltaPairs.map(([pairKey, metrics]) => (
                <SurfacePanel key={pairKey} className="p-4">
                  <div className="flex items-center gap-2 border-b border-obs-border pb-2 font-mono text-xs font-semibold uppercase tracking-wider text-obs-cyan">
                    <Scale className="h-3.5 w-3.5" />
                    {pairKey.replace(/_/g, ' ')}
                  </div>
                  <div className="tabular mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
                    {Object.entries(metrics).map(([metricKey, val]) => (
                      <div
                        key={metricKey}
                        className="rounded border border-obs-border bg-obs-base px-2.5 py-2"
                      >
                        <div className="text-[10px] text-obs-muted">
                          {metricKey.replace('test_', '')}
                        </div>
                        <div className="font-semibold text-white">
                          {metricKey.includes('loss')
                            ? `${(val ?? 0) >= 0 ? '+' : ''}${formatNum(val)}`
                            : formatDeltaPts(val)}
                        </div>
                      </div>
                    ))}
                  </div>
                </SurfacePanel>
              ))}
            </div>
          )}

          {/* Plain English Interpretation */}
          <SurfacePanel className="p-6">
            <h2 className="font-display text-base font-bold text-white">
              Understanding the Federated Trade-Offs
            </h2>
            <div className="mt-3 grid gap-6 text-xs leading-relaxed text-obs-muted lg:grid-cols-2">
              <div className="space-y-2">
                <p>
                  <strong className="text-white">No Universal Winner:</strong> Centralized training
                  remains the strongest F1 reference because it optimizes across all 1.55M training
                  rows jointly. Both federated regimes approach centralized ranking quality (ROC-AUC
                  within 0.16 percentage points) while keeping traffic local.
                </p>
                <p>
                  <strong className="text-white">IID vs. Non-IID Alert Profile:</strong> Federated IID
                  captures more true attacks (higher malicious recall) at the expense of significantly
                  more false alarms (19,325 false positives). Non-IID skew concentrates benign-heavy
                  organizations in weighted FedAvg, cutting false positives to 6,731 (90.77%
                  precision) while missing slightly more malicious flows.
                </p>
              </div>
              <div className="space-y-1.5 border-t border-obs-border pt-3 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="font-semibold text-white">Backend Privacy &amp; Comparison Notes</div>
                {data.privacy_notes.map((note, idx) => (
                  <p key={idx}>{note}</p>
                ))}
              </div>
            </div>
          </SurfacePanel>
        </>
      ) : (
        <SurfacePanel className="p-8 text-center text-xs text-obs-muted">
          No comparison data returned by the backend.
        </SurfacePanel>
      )}
    </div>
  )
}
