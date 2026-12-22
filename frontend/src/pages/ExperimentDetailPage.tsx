import { useResearch, useReportQuery } from '../services/useResearch'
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
import { extractErrorMessage } from '../services/api'
import type {
  ExperimentClientsResponse,
  ExperimentDetail,
  ExperimentSummary,
  RoundMetric,
} from '../types/api'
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

interface ExtractedConfig {
  architecture: string
  parameters: string
  optimizer: string
  learningRate: string
  batchSize: string
  lossFunction: string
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

function extractConfigMetadata(detail: ExperimentDetail): ExtractedConfig {
  const cfg = (detail.configuration ?? {}) as Record<string, unknown>
  const model = (cfg.model ?? {}) as Record<string, unknown>
  const training = (cfg.training ?? {}) as Record<string, unknown>

  const hidden = Array.isArray(model.hidden_dims) ? model.hidden_dims.join('->') : '256->128->64'
  const archName = typeof model.architecture === 'string' ? model.architecture : 'MLPClassifier'
  const inputDim = model.input_dim ?? 48
  const totalParams =
    typeof model.total_parameters === 'number' ? model.total_parameters.toLocaleString() : '54,657'

  return {
    architecture: `${archName}(${inputDim}->${hidden}->1)`,
    parameters: totalParams,
    optimizer: String(training.optimizer ?? '—'),
    learningRate: training.learning_rate !== undefined ? String(training.learning_rate) : '—',
    batchSize: training.batch_size !== undefined ? String(training.batch_size) : '—',
    lossFunction: String(training.loss_function ?? '—'),
  }
}

export function ExperimentDetailPage() {
  const { getExperiments, getExperimentDetail, getExperimentRounds, getExperimentClients } = useResearch()
  const query = useReportQuery()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const parsedRouteId = id && /^\d+$/.test(id) ? Number(id) : null
  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(parsedRouteId)
  const [detail, setDetail] = useState<ExperimentDetail | null>(null)
  const [rounds, setRounds] = useState<RoundMetric[]>([])
  const [clientData, setClientData] = useState<ExperimentClientsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    if (/^\d+$/.test(id) && Number(id) >= 1) {
      setSelectedId(Number(id))
    } else {
      setSelectedId(null)
      setError('Invalid experiment identifier in URL.')
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    let active = true
    getExperiments({ limit: 50 })
      .then((res) => {
        if (!active) return
        setExperiments(res.items)
        if (!id && res.items.length > 0) {
          setSelectedId(res.items[0].id)
        }
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err))
      })
    return () => {
      active = false
    }
  }, [id, getExperiments])

  const loadDetail = useCallback(async () => {
    if (!selectedId || Number.isNaN(selectedId)) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [det, rnd] = await Promise.all([
        getExperimentDetail(selectedId),
        getExperimentRounds(selectedId, { limit: 200 }),
      ])
      setDetail(det)
      setRounds(rnd.items)

      if (det.total_clients > 1) {
        const cli = await getExperimentClients(selectedId, { limit: 200 })
        setClientData(cli)
      } else {
        setClientData(null)
      }
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [selectedId, getExperimentDetail, getExperimentRounds, getExperimentClients])

  useEffect(() => {
    loadDetail()
  }, [loadDetail])

  const cfg = detail ? extractConfigMetadata(detail) : null
  const bestRoundRow =
    detail?.best_round !== null
      ? rounds.find((r) => r.round_number === detail?.best_round)
      : undefined
  const roundZero = rounds.find((r) => r.round_number === 0)

  const chartData = rounds.map((r) => ({
    round: r.round_number,
    label: r.round_number === 0 ? 'R0 (Init)' : `R${r.round_number}`,
    trainLoss: r.training_loss,
    valLoss: r.validation_loss,
    accuracyPct: r.accuracy !== null ? Number((r.accuracy * 100).toFixed(2)) : null,
    precisionPct: r.precision !== null ? Number((r.precision * 100).toFixed(2)) : null,
    recallPct: r.recall !== null ? Number((r.recall * 100).toFixed(2)) : null,
    f1Pct: r.f1_score !== null ? Number((r.f1_score * 100).toFixed(2)) : null,
    rocAucPct: r.roc_auc !== null ? Number((r.roc_auc * 100).toFixed(2)) : null,
  }))

  return (
    <div className="space-y-8">
      <PageHeroHeader
        tone="dark"
        eyebrow={`Experiment details${detail ? ` · Run #${detail.id}` : ''}`}
        title={detail ? formatTypeLabel(detail.experiment_type) : 'Experiment'}
        serifAccent="results"
        subtitle="Follow the training history and inspect the selected checkpoint’s results on the held-out test set."
        action={
          experiments.length > 0 ? (
            <select
              aria-label="Select experiment to inspect"
              value={selectedId ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value)
                setSelectedId(nextId)
                navigate(`/experiments/${nextId}${query}`)
              }}
              className="rounded-full border border-ed-darkBorder bg-ed-panelDark px-4 py-2 font-mono text-xs text-ed-alabaster focus:border-ed-amber focus:outline-none"
            >
              {experiments.map((exp) => (
                <option key={exp.id} value={exp.id}>
                  #{exp.id} — {exp.experiment_name}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {error && <ErrorNotice message={error} onRetry={loadDetail} />}

      {loading ? (
        <LoadingSkeleton />
      ) : detail && cfg ? (
        <>
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Dark Configuration Panel */}
            <SurfacePanel tone="dark" className="p-6 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-ed-darkBorder pb-3">
                <h2 className="font-display text-base font-bold text-ed-alabaster">
                  Architecture &amp; Training Config
                </h2>
                <RegimeBadge experimentType={detail.experiment_type} />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <dt className="text-ed-silverDim">Architecture</dt>
                <dd className="tabular font-mono font-bold text-ed-amber">{cfg.architecture}</dd>
                <dt className="text-ed-silverDim">Parameters</dt>
                <dd className="tabular font-mono text-ed-alabaster">{cfg.parameters}</dd>
                <dt className="text-ed-silverDim">Clients</dt>
                <dd className="tabular font-mono text-ed-alabaster">{detail.total_clients}</dd>
                <dt className="text-ed-silverDim">
                  {detail.experiment_type === 'centralized' ? 'Epochs' : 'Federated Rounds'}
                </dt>
                <dd className="tabular font-mono text-ed-alabaster">{detail.total_rounds}</dd>
                <dt className="text-ed-silverDim">Batch Size</dt>
                <dd className="tabular font-mono text-ed-alabaster">{cfg.batchSize}</dd>
                <dt className="text-ed-silverDim">Learning Rate</dt>
                <dd className="tabular font-mono text-ed-alabaster">{cfg.learningRate}</dd>
                <dt className="text-ed-silverDim">Optimizer</dt>
                <dd className="font-mono text-ed-alabaster">{cfg.optimizer}</dd>
                <dt className="text-ed-silverDim">Loss Function</dt>
                <dd className="font-mono text-ed-alabaster">{cfg.lossFunction}</dd>
                <dt className="text-ed-silverDim">Duration</dt>
                <dd className="tabular font-mono text-ed-alabaster">
                  {formatDuration(detail.training_duration_seconds)}
                </dd>
              </dl>
            </SurfacePanel>

            {/* Burgundy Validation vs Test Panel */}
            <SurfacePanel tone="burgundy" className="p-6 lg:col-span-7">
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                    <h2 className="font-display text-base font-bold text-ed-paper">
                      Best Checkpoint (#{detail.best_round ?? '—'})
                    </h2>
                    <SplitBadge split="Validation Split" dark />
                  </div>
                  <dl className="tabular mt-4 grid grid-cols-2 gap-y-2 font-mono text-xs">
                    <dt className="font-sans text-ed-rosewash/80">Validation Loss</dt>
                    <dd className="text-right font-bold text-ed-amber">
                      {formatNum(detail.best_validation_loss)}
                    </dd>
                    <dt className="font-sans text-ed-rosewash/80">Val Accuracy</dt>
                    <dd className="text-right text-ed-paper">{formatPct(bestRoundRow?.accuracy)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Val Precision</dt>
                    <dd className="text-right text-ed-paper">{formatPct(bestRoundRow?.precision)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Val Recall</dt>
                    <dd className="text-right text-ed-paper">{formatPct(bestRoundRow?.recall)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Val F1 Score</dt>
                    <dd className="text-right text-ed-paper">{formatPct(bestRoundRow?.f1_score)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Val ROC-AUC</dt>
                    <dd className="text-right text-ed-paper">{formatPct(bestRoundRow?.roc_auc)}</dd>
                  </dl>
                </div>

                <div className="border-t border-white/15 pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                    <h2 className="font-display text-base font-bold text-ed-paper">Final Evaluation</h2>
                    <SplitBadge split="Test Split" dark />
                  </div>
                  <dl className="tabular mt-4 grid grid-cols-2 gap-y-2 font-mono text-xs">
                    <dt className="font-sans text-ed-rosewash/80">Test Loss</dt>
                    <dd className="text-right text-ed-paper">{formatNum(detail.test_loss)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Test Accuracy</dt>
                    <dd className="text-right text-ed-paper">{formatPct(detail.test_accuracy)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Test Precision</dt>
                    <dd className="text-right text-ed-paper">{formatPct(detail.test_precision)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Test Recall</dt>
                    <dd className="text-right text-ed-paper">{formatPct(detail.test_recall)}</dd>
                    <dt className="font-sans text-ed-rosewash/80">Test F1 Score</dt>
                    <dd className="text-right font-bold text-ed-amber">
                      {formatPct(detail.test_f1)}
                    </dd>
                    <dt className="font-sans text-ed-rosewash/80">ROC-AUC / PR-AUC</dt>
                    <dd className="text-right text-ed-paper">
                      {formatPct(detail.test_roc_auc)} / {formatPct(detail.test_pr_auc)}
                    </dd>
                  </dl>
                </div>
              </div>

              {roundZero && (
                <div className="mt-4 rounded-xl border border-white/15 bg-ed-obsidian/55 p-3.5 text-xs text-ed-silver">
                  <span className="font-bold text-ed-amber">
                    Round 0 Pre-Training Weight Evaluation:
                  </span>{' '}
                  Measured before Round 1 federated updates (Val Loss{' '}
                  <span className="font-mono text-ed-paper">
                    {formatNum(roundZero.validation_loss)}
                  </span>
                  , Val Accuracy{' '}
                  <span className="font-mono text-ed-paper">{formatPct(roundZero.accuracy)}</span>,
                  Val F1{' '}
                  <span className="font-mono text-ed-paper">{formatPct(roundZero.f1_score)}</span>).
                </div>
              )}
            </SurfacePanel>
          </div>

          {/* Alternating Charts */}
          {chartData.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-2">
              <SurfacePanel tone="light" className="p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-ed-charcoal">
                    Loss Convergence Curve
                  </h3>
                  <SplitBadge split="Validation Split" />
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid stroke="#D8D1C5" strokeDasharray="3 3" />
                      <XAxis dataKey="label" stroke="#6A6761" fontSize={11} />
                      <YAxis stroke="#6A6761" fontSize={11} />
                      <Tooltip contentStyle={LIGHT_TOOLTIP} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="trainLoss"
                        name="Training Loss"
                        stroke="#6B1D2F"
                        strokeWidth={2.4}
                        connectNulls={false}
                        isAnimationActive={false}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="valLoss"
                        name="Validation Loss"
                        stroke="#D96B38"
                        strokeWidth={2.4}
                        connectNulls={false}
                        isAnimationActive={false}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SurfacePanel>

              <SurfacePanel tone="dark" className="p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-ed-alabaster">
                    Validation Metrics Across Rounds (%)
                  </h3>
                  <SplitBadge split="Validation Split" dark />
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid stroke="#2D2D37" strokeDasharray="3 3" />
                      <XAxis dataKey="label" stroke="#8E94A0" fontSize={11} />
                      <YAxis stroke="#8E94A0" fontSize={11} domain={['auto', 100]} unit="%" />
                      <Tooltip contentStyle={DARK_TOOLTIP} formatter={(val: number) => `${val.toFixed(2)}%`} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="accuracyPct"
                        name="Accuracy %"
                        stroke="#F6F3EC"
                        strokeWidth={2}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="precisionPct"
                        name="Precision %"
                        stroke="#B89552"
                        strokeWidth={1.8}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="recallPct"
                        name="Recall %"
                        stroke="#EA9465"
                        strokeWidth={1.8}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="f1Pct"
                        name="F1 %"
                        stroke="#B8ACD8"
                        strokeWidth={2.3}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="rocAucPct"
                        name="ROC-AUC %"
                        stroke="#8E94A0"
                        strokeDasharray="4 2"
                        strokeWidth={1.5}
                        connectNulls={false}
                        isAnimationActive={false}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SurfacePanel>
            </div>
          )}

          {clientData && (
            <FederatedContributionTimeline
              experimentName={detail.experiment_name}
              clients={clientData.clients.map((c) => c.client_id)}
              roundMetrics={clientData.round_metrics}
              rounds={rounds}
            />
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <SurfacePanel tone="burgundy" className="p-6 lg:col-span-4">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <h3 className="font-display text-base font-bold text-ed-paper">
                  Test Confusion Matrix
                </h3>
                <SplitBadge split="Test Split" dark />
              </div>
              {detail.confusion_matrix ? (
                <div className="mt-4 grid grid-cols-2 gap-2.5 text-center text-xs">
                  <div className="rounded-xl border border-emerald-400/25 bg-ed-obsidian/65 p-3">
                    <div className="font-bold text-emerald-300">TN</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-ed-paper">
                      {formatInt(detail.confusion_matrix.true_negatives)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-ed-orange/40 bg-ed-obsidian/65 p-3">
                    <div className="font-bold text-ed-amber">FP</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-ed-paper">
                      {formatInt(detail.confusion_matrix.false_positives)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-ed-lavender/35 bg-ed-obsidian/65 p-3">
                    <div className="font-bold text-ed-lavender">FN</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-ed-paper">
                      {formatInt(detail.confusion_matrix.false_negatives)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/25 bg-ed-burgundyDeep p-3">
                    <div className="font-bold text-ed-amber">TP</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-ed-paper">
                      {formatInt(detail.confusion_matrix.true_positives)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-ed-rosewash">No confusion matrix stored.</p>
              )}
            </SurfacePanel>

            <SurfacePanel tone="light" className="overflow-hidden lg:col-span-8">
              <div className="flex items-center justify-between border-b border-ed-hairline bg-ed-alabaster px-6 py-4">
                <h3 className="font-display text-base font-bold text-ed-charcoal">
                  Round / Epoch Metrics ({rounds.length} entries)
                </h3>
                <SplitBadge split="Validation Split" />
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-ed-hairline text-left text-xs">
                  <thead className="bg-ed-parchment font-mono text-[11px] uppercase tracking-wider text-ed-ash">
                    <tr>
                      <th className="px-4 py-3">Step</th>
                      <th className="px-2.5 py-3 text-right">Train Loss</th>
                      <th className="px-2.5 py-3 text-right">Val Loss</th>
                      <th className="px-2.5 py-3 text-right">Acc</th>
                      <th className="px-2.5 py-3 text-right">Prec</th>
                      <th className="px-2.5 py-3 text-right">Rec</th>
                      <th className="px-2.5 py-3 text-right">F1</th>
                      <th className="px-2.5 py-3 text-right">ROC-AUC</th>
                      <th className="px-4 py-3 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="tabular divide-y divide-ed-hairline font-mono">
                    {rounds.map((r) => (
                      <tr
                        key={r.id}
                        className={
                          r.round_number === detail.best_round
                            ? 'bg-ed-rosewash/70 font-bold text-ed-charcoal'
                            : r.round_number === 0
                              ? 'bg-ed-alabaster/80 text-ed-ash'
                              : 'hover:bg-ed-alabaster/50'
                        }
                      >
                        <td className="px-4 py-2.5 font-bold text-ed-charcoal">
                          {r.round_number === 0
                            ? 'R0 (Init Eval)'
                            : `#${r.round_number}${r.round_number === detail.best_round ? ' (Best)' : ''}`}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">{formatNum(r.training_loss)}</td>
                        <td className="px-2.5 py-2.5 text-right">{formatNum(r.validation_loss)}</td>
                        <td className="px-2.5 py-2.5 text-right">{formatPct(r.accuracy)}</td>
                        <td className="px-2.5 py-2.5 text-right">{formatPct(r.precision)}</td>
                        <td className="px-2.5 py-2.5 text-right">{formatPct(r.recall)}</td>
                        <td className="px-2.5 py-2.5 text-right">{formatPct(r.f1_score)}</td>
                        <td className="px-2.5 py-2.5 text-right">{formatPct(r.roc_auc)}</td>
                        <td className="px-4 py-2.5 text-right">{formatDuration(r.duration_seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SurfacePanel>
          </div>
        </>
      ) : (
        <SurfacePanel tone="dark" className="p-8 text-center text-xs text-ed-silverDim">
          Select an experiment to inspect details.
        </SurfacePanel>
      )}
    </div>
  )
}
