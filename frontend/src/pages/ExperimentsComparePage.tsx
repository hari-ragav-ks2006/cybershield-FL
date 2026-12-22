import { useResearch, useReportQuery } from '../services/useResearch'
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
import { extractErrorMessage } from '../services/api'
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

function ConfusionMatrixPanel({ row }: { row: ComparisonRow }) {
  const query = useReportQuery()
  const cm = row.confusion_matrix
  return (
    <SurfacePanel tone="burgundy" className="p-5">
      <div className="flex items-start justify-between gap-2 border-b border-white/15 pb-3.5">
        <div>
          <RegimeBadge experimentType={row.experiment_type} />
          <h3 className="mt-2 font-display text-base font-bold text-ed-paper">
            {row.experiment_name}
          </h3>
        </div>
        <SplitBadge split="Test Split" dark />
      </div>

      {cm ? (
        <div className="mt-4 grid grid-cols-2 gap-2.5 text-center text-xs">
          <div className="rounded-xl border border-emerald-400/25 bg-ed-obsidian/65 p-3.5">
            <div className="text-[11px] font-bold text-emerald-300">True Negatives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-ed-paper">
              {formatInt(cm.true_negatives)}
            </div>
            <div className="text-[10px] text-ed-silverDim">Benign → Benign</div>
          </div>
          <div className="rounded-xl border border-ed-orange/40 bg-ed-obsidian/65 p-3.5">
            <div className="text-[11px] font-bold text-ed-amber">False Positives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-ed-paper">
              {formatInt(cm.false_positives)}
            </div>
            <div className="text-[10px] text-ed-silverDim">Benign → Malicious</div>
          </div>
          <div className="rounded-xl border border-ed-lavender/35 bg-ed-obsidian/65 p-3.5">
            <div className="text-[11px] font-bold text-ed-lavender">False Negatives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-ed-paper">
              {formatInt(cm.false_negatives)}
            </div>
            <div className="text-[10px] text-ed-silverDim">Malicious → Benign</div>
          </div>
          <div className="rounded-xl border border-white/25 bg-ed-burgundyDeep p-3.5">
            <div className="text-[11px] font-bold text-ed-amber">True Positives</div>
            <div className="tabular mt-1 font-mono text-lg font-bold text-ed-paper">
              {formatInt(cm.true_positives)}
            </div>
            <div className="text-[10px] text-ed-rosewash/80">Malicious → Malicious</div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-ed-rosewash">Confusion matrix unavailable.</p>
      )}

      <div className="mt-4 flex items-center justify-between text-xs text-ed-rosewash/90">
        <span className="font-mono">
          Test Loss: <strong className="text-ed-paper">{formatNum(row.test_loss)}</strong>
        </span>
        <Link
          to={`/experiments/${row.experiment_id}${query}`}
          className="inline-flex items-center gap-1 font-bold text-ed-amber hover:underline"
        >
          Round Details <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </SurfacePanel>
  )
}

export function ExperimentsComparePage() {
  const { getExperimentComparison } = useResearch()
  const query = useReportQuery()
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
  }, [getExperimentComparison])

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
        tone="burgundy"
        eyebrow="Edge-IIoTset · Test results"
        title="Centralized vs."
        serifAccent="federated learning"
        subtitle="Compare detection quality, false alarms and missed attacks across all three training methods."
        action={
          <button
            type="button"
            onClick={() => setZoomScale((z) => !z)}
            className="rounded-full border border-white/25 bg-ed-burgundy px-4 py-2 font-mono text-xs font-bold text-ed-paper transition hover:border-ed-amber hover:text-ed-amber"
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
          {/* Crisp Editorial White Benchmark Matrix */}
          <SurfacePanel tone="light" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ed-hairline bg-ed-alabaster px-6 py-4">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-ed-charcoal">
                  Benchmark Metrics Ledger
                </h2>
                <SplitBadge split="Test Split" />
              </div>
              <span className="font-mono text-[11px] text-ed-ash">
                Best Val Loss comes from Validation Split checkpoint selection
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-ed-hairline text-left text-xs">
                <thead className="bg-ed-parchment font-mono text-[11px] uppercase tracking-wider text-ed-ash">
                  <tr>
                    <th className="px-5 py-3.5">Experiment</th>
                    <th className="px-3 py-3.5">Algorithm</th>
                    <th className="px-2.5 py-3.5 text-right">Acc</th>
                    <th className="px-2.5 py-3.5 text-right">Prec</th>
                    <th className="px-2.5 py-3.5 text-right">Rec</th>
                    <th className="px-2.5 py-3.5 text-right">F1</th>
                    <th className="px-2.5 py-3.5 text-right">ROC-AUC</th>
                    <th className="px-2.5 py-3.5 text-right">PR-AUC</th>
                    <th className="px-2.5 py-3.5 text-right">Test Loss</th>
                    <th className="px-2.5 py-3.5 text-right">Val Loss</th>
                    <th className="px-2.5 py-3.5 text-right">Time</th>
                    <th className="px-5 py-3.5 text-right">Rounds</th>
                  </tr>
                </thead>
                <tbody className="tabular divide-y divide-ed-hairline font-mono">
                  {data.experiments.map((row) => (
                    <tr key={row.experiment_id} className="transition-colors hover:bg-ed-rosewash/40">
                      <td className="px-5 py-3.5 font-sans">
                        <Link
                          to={`/experiments/${row.experiment_id}${query}`}
                          className="font-bold text-ed-charcoal hover:text-ed-burgundy hover:underline"
                        >
                          {row.experiment_name}
                        </Link>
                        <div className="mt-1">
                          <RegimeBadge experimentType={row.experiment_type} />
                        </div>
                      </td>
                      <td className="px-3 py-3.5 font-sans text-ed-ash">{row.algorithm}</td>
                      <td className="px-2.5 py-3.5 text-right font-bold text-ed-charcoal">
                        {formatPct(row.test_accuracy)}
                      </td>
                      <td className="px-2.5 py-3.5 text-right">{formatPct(row.test_precision)}</td>
                      <td className="px-2.5 py-3.5 text-right">{formatPct(row.test_recall)}</td>
                      <td className="px-2.5 py-3.5 text-right font-bold text-ed-burgundy">
                        {formatPct(row.test_f1)}
                      </td>
                      <td className="px-2.5 py-3.5 text-right">{formatPct(row.test_roc_auc)}</td>
                      <td className="px-2.5 py-3.5 text-right">{formatPct(row.test_pr_auc)}</td>
                      <td className="px-2.5 py-3.5 text-right text-ed-ash">
                        {formatNum(row.test_loss)}
                      </td>
                      <td className="px-2.5 py-3.5 text-right text-ed-ash">
                        {formatNum(row.best_validation_loss)}
                      </td>
                      <td className="px-2.5 py-3.5 text-right text-ed-ash">
                        {formatDuration(row.training_duration_seconds)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-ed-ash">
                        {row.best_round ?? '—'}/{row.total_rounds}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfacePanel>

          {/* Alternating Dark & Light Interactive Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfacePanel tone="dark" className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-alabaster">
                  Precision vs. Malicious Recall (%)
                </h3>
                <SplitBadge split="Test Split" dark />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#2D2D37" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#8E94A0" fontSize={11} />
                    <YAxis stroke="#8E94A0" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip contentStyle={DARK_TOOLTIP} formatter={(val: number) => `${val.toFixed(2)}%`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Precision" fill="#C94B67" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="Recall" fill="#EA9465" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel tone="light" className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-charcoal">
                  Accuracy &amp; F1 Score (%)
                </h3>
                <SplitBadge split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#D8D1C5" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#6A6761" fontSize={11} />
                    <YAxis stroke="#6A6761" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip contentStyle={LIGHT_TOOLTIP} formatter={(val: number) => `${val.toFixed(2)}%`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Accuracy" fill="#1C1C1E" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="F1" name="F1 Score" fill="#B89552" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>

            <SurfacePanel tone="dark" className="p-6 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ed-alabaster">
                  Ranking Discrimination: ROC-AUC vs. PR-AUC (%)
                </h3>
                <SplitBadge split="Test Split" dark />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#2D2D37" strokeDasharray="3 3" />
                    <XAxis dataKey="regime" stroke="#8E94A0" fontSize={11} />
                    <YAxis stroke="#8E94A0" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip contentStyle={DARK_TOOLTIP} formatter={(val: number) => `${val.toFixed(2)}%`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="ROC_AUC" name="ROC-AUC" fill="#CBD0D8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="PR_AUC" name="PR-AUC" fill="#B8ACD8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfacePanel>
          </div>

          {/* Burgundy Confusion Matrices */}
          <div className="space-y-3">
            <h2 className="font-display text-xl font-bold text-ed-alabaster">
              Confusion Matrices:{' '}
              <span className="font-serif text-[1.08em] font-normal italic text-ed-amber">
                False Positives vs. Missed Attacks
              </span>
            </h2>
            <div className="grid gap-5 lg:grid-cols-3">
              {data.experiments.map((row) => (
                <ConfusionMatrixPanel key={row.experiment_id} row={row} />
              ))}
            </div>
          </div>

          {/* Dark Pairwise Deltas */}
          {deltaPairs.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              {deltaPairs.map(([pairKey, metrics]) => (
                <SurfacePanel key={pairKey} tone="dark" className="p-5">
                  <div className="flex items-center gap-2 border-b border-ed-darkBorder pb-2.5 font-mono text-xs font-bold uppercase tracking-wider text-ed-amber">
                    <Scale className="h-3.5 w-3.5" />
                    {pairKey.replace(/_/g, ' ')}
                  </div>
                  <div className="tabular mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
                    {Object.entries(metrics).map(([metricKey, val]) => (
                      <div
                        key={metricKey}
                        className="rounded-xl border border-ed-darkBorder bg-ed-obsidian px-3 py-2"
                      >
                        <div className="text-[10px] text-ed-silverDim">
                          {metricKey.replace('test_', '')}
                        </div>
                        <div className="font-bold text-ed-alabaster">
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

          {/* Off-White Editorial Interpretation */}
          <SurfacePanel tone="light" className="p-6 sm:p-8">
            <h2 className="font-display text-lg font-bold text-ed-charcoal">
              Understanding the{' '}
              <span className="font-serif text-[1.12em] font-normal italic text-ed-burgundy">
                Federated Trade-Offs
              </span>
            </h2>
            <div className="mt-4 grid gap-6 text-xs leading-relaxed text-ed-ink lg:grid-cols-2">
              <div className="space-y-2.5">
                <p>
                  <strong className="text-ed-charcoal">No Universal Winner:</strong> Centralized
                  training remains the strongest F1 reference because it optimizes across all
                  1.55M training rows jointly. Both federated regimes approach centralized ranking
                  quality (ROC-AUC within 0.16 percentage points) while keeping traffic local.
                </p>
                <p>
                  <strong className="text-ed-charcoal">IID vs. Non-IID Alert Profile:</strong>{' '}
                  Federated IID captures more true attacks (higher malicious recall) at the expense
                  of significantly more false alarms (19,325 false positives). Non-IID skew
                  concentrates benign-heavy organizations in weighted FedAvg, cutting false
                  positives to 6,731 (90.77% precision) while missing slightly more malicious flows.
                </p>
              </div>
              <div className="space-y-1.5 border-t border-ed-hairline pt-3 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="font-bold text-ed-charcoal">
                  Backend Privacy &amp; Comparison Notes
                </div>
                {data.privacy_notes.map((note, idx) => (
                  <p key={idx}>{note}</p>
                ))}
              </div>
            </div>
          </SurfacePanel>
        </>
      ) : (
        <SurfacePanel tone="dark" className="p-8 text-center text-xs text-ed-silverDim">
          No comparison data returned by the backend.
        </SurfacePanel>
      )}
    </div>
  )
}
