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
import { ArrowRight } from 'lucide-react'
import { extractErrorMessage, getExperimentComparison } from '../services/api'
import type { ComparisonRow, ExperimentCompareResponse } from '../types/api'
import { formatDuration, formatInt, formatNum, formatPct, formatTypeLabel } from '../constants/features'
import {
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  RegimeTag,
  SplitTag,
  SwissPanel,
} from '../components/common/SwissUI'

function formatDeltaPts(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val >= 0 ? '+' : ''
  return `${sign}${(val * 100).toFixed(2)} pts`
}

function ConfusionMatrixCard({ row }: { row: ComparisonRow }) {
  const cm = row.confusion_matrix
  return (
    <SwissPanel className="p-4">
      <div className="flex items-start justify-between gap-2 border-b border-[#E5E5E5] pb-3">
        <div>
          <RegimeTag experimentType={row.experiment_type} />
          <h4 className="mt-2 text-sm font-bold text-[#171717]">{row.experiment_name}</h4>
        </div>
        <SplitTag split="Test Split" />
      </div>

      {cm ? (
        <div className="mt-3 grid grid-cols-2 gap-px border border-[#E5E5E5] bg-[#E5E5E5] text-center text-xs">
          <div className="bg-white p-3">
            <div className="text-[11px] font-semibold text-[#737373]">True Negatives</div>
            <div className="tabular mt-1 text-lg font-bold text-[#171717]">
              {formatInt(cm.true_negatives)}
            </div>
            <div className="text-[10px] text-[#737373]">Actual Benign • Pred Benign</div>
          </div>
          <div className="bg-[#FFF4EE] p-3">
            <div className="text-[11px] font-semibold text-[#FF4F00]">False Positives</div>
            <div className="tabular mt-1 text-lg font-bold text-[#171717]">
              {formatInt(cm.false_positives)}
            </div>
            <div className="text-[10px] text-[#737373]">Actual Benign • Pred Malicious</div>
          </div>
          <div className="bg-[#FEF2F2] p-3">
            <div className="text-[11px] font-semibold text-[#E4002B]">False Negatives</div>
            <div className="tabular mt-1 text-lg font-bold text-[#171717]">
              {formatInt(cm.false_negatives)}
            </div>
            <div className="text-[10px] text-[#737373]">Actual Malicious • Pred Benign</div>
          </div>
          <div className="bg-white p-3">
            <div className="text-[11px] font-semibold text-[#15803D]">True Positives</div>
            <div className="tabular mt-1 text-lg font-bold text-[#171717]">
              {formatInt(cm.true_positives)}
            </div>
            <div className="text-[10px] text-[#737373]">Actual Malicious • Pred Malicious</div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#737373]">No confusion matrix stored.</p>
      )}

      <div className="mt-3 flex justify-end">
        <Link
          to={`/experiments/${row.experiment_id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF4F00] hover:underline"
        >
          Inspect Round History <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </SwissPanel>
  )
}

export function ExperimentsComparePage() {
  const [data, setData] = useState<ExperimentCompareResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [zoomAxis, setZoomAxis] = useState(true)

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

  const domainBounds: [number, number] = zoomAxis ? [65, 100] : [0, 100]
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
      <PageHeader
        folio="02 / EXPERIMENT COMPARISON"
        title="Centralized vs. Federated Benchmarks"
        subtitle="Controlled evaluation across Centralized MLP, 5-Client Federated IID, and 5-Client Federated Non-IID regimes."
        action={
          <button
            type="button"
            onClick={() => setZoomAxis((z) => !z)}
            className="border border-[#171717] bg-white px-3 py-2 text-xs font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
          >
            {zoomAxis ? 'Scale: 65–100%' : 'Scale: 0–100%'}
          </button>
        }
      />

      {error && (
        <ErrorPanel title="Failed to load comparison data" message={error} onRetry={loadComparison} />
      )}

      {loading ? (
        <LoadingPanel />
      ) : data && data.experiments.length > 0 ? (
        <>
          {/* Benchmark Table */}
          <SwissPanel>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] px-5 py-4">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#171717]">Isolated Test Evaluation Matrix</h2>
                <SplitTag split="Test Split" />
              </div>
              <span className="text-xs text-[#737373]">
                Best Validation Loss column reflects Validation Split early stopping checkpoint
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E5E5E5] text-left text-xs">
                <thead className="bg-[#EFEFF1] font-semibold uppercase tracking-wider text-[#737373]">
                  <tr>
                    <th className="px-3 py-2.5">Experiment</th>
                    <th className="px-3 py-2.5">Algorithm</th>
                    <th className="px-2.5 py-2.5 text-right">Acc (Test)</th>
                    <th className="px-2.5 py-2.5 text-right">Prec (Test)</th>
                    <th className="px-2.5 py-2.5 text-right">Rec (Test)</th>
                    <th className="px-2.5 py-2.5 text-right">F1 (Test)</th>
                    <th className="px-2.5 py-2.5 text-right">ROC-AUC</th>
                    <th className="px-2.5 py-2.5 text-right">PR-AUC</th>
                    <th className="px-2.5 py-2.5 text-right">Test Loss</th>
                    <th className="px-2.5 py-2.5 text-right">Best Val Loss</th>
                    <th className="px-2.5 py-2.5 text-right">Duration</th>
                    <th className="px-3 py-2.5 text-right">Rounds</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] bg-white">
                  {data.experiments.map((row) => (
                    <tr key={row.experiment_id} className="hover:bg-[#F7F7F8]">
                      <td className="px-3 py-3">
                        <Link
                          to={`/experiments/${row.experiment_id}`}
                          className="font-bold text-[#171717] underline hover:text-[#FF4F00]"
                        >
                          {row.experiment_name}
                        </Link>
                        <div className="mt-1">
                          <RegimeTag experimentType={row.experiment_type} />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[#737373]">{row.algorithm}</td>
                      <td className="tabular px-2.5 py-3 text-right font-semibold">
                        {formatPct(row.test_accuracy)}
                      </td>
                      <td className="tabular px-2.5 py-3 text-right">{formatPct(row.test_precision)}</td>
                      <td className="tabular px-2.5 py-3 text-right">{formatPct(row.test_recall)}</td>
                      <td className="tabular px-2.5 py-3 text-right font-bold text-[#FF4F00]">
                        {formatPct(row.test_f1)}
                      </td>
                      <td className="tabular px-2.5 py-3 text-right">{formatPct(row.test_roc_auc)}</td>
                      <td className="tabular px-2.5 py-3 text-right">{formatPct(row.test_pr_auc)}</td>
                      <td className="tabular px-2.5 py-3 text-right">{formatNum(row.test_loss)}</td>
                      <td className="tabular px-2.5 py-3 text-right text-[#737373]">
                        {formatNum(row.best_validation_loss)}
                      </td>
                      <td className="tabular px-2.5 py-3 text-right text-[#737373]">
                        {formatDuration(row.training_duration_seconds)}
                      </td>
                      <td className="tabular px-3 py-3 text-right text-[#737373]">
                        {row.best_round ?? '—'}/{row.total_rounds}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SwissPanel>

          {/* 5 Metric Charts Grid */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* 1. Accuracy */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Accuracy Comparison (%)</h3>
                <SplitTag split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="regime" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Bar dataKey="Accuracy" fill="#171717" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>

            {/* 2. Precision vs Recall */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">Precision vs. Recall (%)</h3>
                <SplitTag split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="regime" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Precision" fill="#171717" />
                    <Bar dataKey="Recall" fill="#FF4F00" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>

            {/* 3. F1 Score */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">F1 Score Comparison (%)</h3>
                <SplitTag split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="regime" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Bar dataKey="F1" name="F1 Score" fill="#FF4F00" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>

            {/* 4 & 5. ROC-AUC & PR-AUC */}
            <SwissPanel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171717]">ROC-AUC &amp; PR-AUC Comparison (%)</h3>
                <SplitTag split="Test Split" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                    <XAxis dataKey="regime" stroke="#737373" fontSize={11} />
                    <YAxis stroke="#737373" fontSize={11} domain={domainBounds} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      formatter={(val: number) => `${val.toFixed(2)}%`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="ROC_AUC" name="ROC-AUC" fill="#171717" />
                    <Bar dataKey="PR_AUC" name="PR-AUC" fill="#737373" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SwissPanel>
          </div>

          {/* 6. Confusion Matrices */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#737373]">
              Confusion Matrices (Test Split)
            </h2>
            <div className="grid gap-4 lg:grid-cols-3">
              {data.experiments.map((row) => (
                <ConfusionMatrixCard key={row.experiment_id} row={row} />
              ))}
            </div>
          </div>

          {/* Pairwise Deltas */}
          {deltaPairs.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#737373]">
                Pairwise Metric Deltas
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                {deltaPairs.map(([pairKey, metrics]) => (
                  <SwissPanel key={pairKey} className="p-4">
                    <div className="border-b border-[#E5E5E5] pb-2 text-xs font-bold uppercase tracking-wider text-[#171717]">
                      {pairKey.replace(/_/g, ' ')}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      {Object.entries(metrics).map(([metricKey, val]) => (
                        <div key={metricKey} className="border border-[#E5E5E5] bg-[#F7F7F8] p-2">
                          <div className="text-[11px] text-[#737373]">
                            {metricKey.replace('test_', '')}
                          </div>
                          <div className="tabular font-bold text-[#171717]">
                            {metricKey.includes('loss')
                              ? `${(val ?? 0) >= 0 ? '+' : ''}${formatNum(val)}`
                              : formatDeltaPts(val)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </SwissPanel>
                ))}
              </div>
            </div>
          )}

          {/* Plain English Interpretation */}
          <SwissPanel className="p-6">
            <h2 className="text-sm font-bold text-[#171717]">
              Result Interpretation (Centralized vs. IID vs. Non-IID)
            </h2>
            <div className="mt-3 grid gap-4 text-xs leading-relaxed text-[#737373] lg:grid-cols-2">
              <div className="space-y-2">
                <p>
                  <strong className="text-[#171717]">Centralized Baseline:</strong> Acts as the reference
                  upper baseline trained directly on pooled records, achieving the strongest F1 Score and
                  ROC-AUC/PR-AUC balance without cross-client aggregation variance.
                </p>
                <p>
                  <strong className="text-[#171717]">Federated IID vs. Non-IID Trade-Off:</strong> Under
                  IID partitioning, FedAvg achieves higher malicious recall (catching more attacks) at the
                  cost of lower precision and higher false positives. Under Non-IID label-skewed partitioning,
                  FedAvg produces higher precision and fewer false alarms while trading away malicious
                  recall. Neither federated regime dominates every metric simultaneously.
                </p>
              </div>
              <div className="space-y-1.5 border-t border-[#E5E5E5] pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                <div className="font-semibold text-[#171717]">Backend Privacy &amp; Evaluation Notes</div>
                {data.privacy_notes.map((note, idx) => (
                  <p key={idx}>• {note}</p>
                ))}
              </div>
            </div>
          </SwissPanel>
        </>
      ) : (
        <SwissPanel className="p-8 text-center text-xs text-[#737373]">
          No comparison rows returned by the backend.
        </SwissPanel>
      )}
    </div>
  )
}
