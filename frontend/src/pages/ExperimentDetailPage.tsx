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
import {
  extractErrorMessage,
  getExperimentClients,
  getExperimentDetail,
  getExperimentRounds,
  getExperiments,
} from '../services/api'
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
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(id ? Number(id) : null)
  const [detail, setDetail] = useState<ExperimentDetail | null>(null)
  const [rounds, setRounds] = useState<RoundMetric[]>([])
  const [clientData, setClientData] = useState<ExperimentClientsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (id) setSelectedId(Number(id))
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
  }, [id])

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
  }, [selectedId])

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
        eyebrow={`02B · Experiment Explorer${detail ? ` · Run #${detail.id}` : ''}`}
        title={detail ? detail.experiment_name : 'Experiment Details'}
        subtitle="Inspect hyperparameters, Round 0 baseline vs. training progression, isolated test confusion matrix, and Federated Contribution Timeline."
        action={
          experiments.length > 0 ? (
            <select
              aria-label="Select experiment to inspect"
              value={selectedId ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value)
                setSelectedId(nextId)
                navigate(`/experiments/${nextId}`)
              }}
              className="rounded border border-obs-border bg-obs-panel px-3 py-2 font-mono text-xs text-white focus:border-obs-cyan focus:outline-none"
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

      {error && <ErrorNotice message={error} onRetry={loadDetail} />}

      {loading ? (
        <LoadingSkeleton />
      ) : detail && cfg ? (
        <>
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Configuration */}
            <SurfacePanel className="p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-obs-border pb-3">
                <h2 className="font-display text-sm font-bold text-white">
                  Architecture &amp; Training Config
                </h2>
                <RegimeBadge experimentType={detail.experiment_type} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <dt className="text-obs-muted">Architecture</dt>
                <dd className="tabular font-mono font-semibold text-white">{cfg.architecture}</dd>
                <dt className="text-obs-muted">Parameters</dt>
                <dd className="tabular font-mono text-white">{cfg.parameters}</dd>
                <dt className="text-obs-muted">Clients</dt>
                <dd className="tabular font-mono text-white">{detail.total_clients}</dd>
                <dt className="text-obs-muted">
                  {detail.experiment_type === 'centralized' ? 'Epochs' : 'Federated Rounds'}
                </dt>
                <dd className="tabular font-mono text-white">{detail.total_rounds}</dd>
                <dt className="text-obs-muted">Batch Size</dt>
                <dd className="tabular font-mono text-white">{cfg.batchSize}</dd>
                <dt className="text-obs-muted">Learning Rate</dt>
                <dd className="tabular font-mono text-white">{cfg.learningRate}</dd>
                <dt className="text-obs-muted">Optimizer</dt>
                <dd className="font-mono text-white">{cfg.optimizer}</dd>
                <dt className="text-obs-muted">Loss Function</dt>
                <dd className="font-mono text-white">{cfg.lossFunction}</dd>
                <dt className="text-obs-muted">Duration</dt>
                <dd className="tabular font-mono text-white">
                  {formatDuration(detail.training_duration_seconds)}
                </dd>
              </dl>
            </SurfacePanel>

            {/* Validation vs Test Metrics */}
            <SurfacePanel className="p-5 lg:col-span-7">
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between border-b border-obs-border pb-2">
                    <h2 className="font-display text-sm font-bold text-white">
                      Best Checkpoint (#{detail.best_round ?? '—'})
                    </h2>
                    <SplitBadge split="Validation Split" />
                  </div>
                  <dl className="tabular mt-3 grid grid-cols-2 gap-y-2 font-mono text-xs">
                    <dt className="font-sans text-obs-muted">Validation Loss</dt>
                    <dd className="text-right font-bold text-obs-cyan">
                      {formatNum(detail.best_validation_loss)}
                    </dd>
                    <dt className="font-sans text-obs-muted">Val Accuracy</dt>
                    <dd className="text-right text-white">{formatPct(bestRoundRow?.accuracy)}</dd>
                    <dt className="font-sans text-obs-muted">Val Precision</dt>
                    <dd className="text-right text-white">{formatPct(bestRoundRow?.precision)}</dd>
                    <dt className="font-sans text-obs-muted">Val Recall</dt>
                    <dd className="text-right text-white">{formatPct(bestRoundRow?.recall)}</dd>
                    <dt className="font-sans text-obs-muted">Val F1 Score</dt>
                    <dd className="text-right text-white">{formatPct(bestRoundRow?.f1_score)}</dd>
                    <dt className="font-sans text-obs-muted">Val ROC-AUC</dt>
                    <dd className="text-right text-white">{formatPct(bestRoundRow?.roc_auc)}</dd>
                  </dl>
                </div>

                <div className="border-t border-obs-border pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <div className="flex items-center justify-between border-b border-obs-border pb-2">
                    <h2 className="font-display text-sm font-bold text-white">Final Evaluation</h2>
                    <SplitBadge split="Test Split" />
                  </div>
                  <dl className="tabular mt-3 grid grid-cols-2 gap-y-2 font-mono text-xs">
                    <dt className="font-sans text-obs-muted">Test Loss</dt>
                    <dd className="text-right text-white">{formatNum(detail.test_loss)}</dd>
                    <dt className="font-sans text-obs-muted">Test Accuracy</dt>
                    <dd className="text-right text-white">{formatPct(detail.test_accuracy)}</dd>
                    <dt className="font-sans text-obs-muted">Test Precision</dt>
                    <dd className="text-right text-white">{formatPct(detail.test_precision)}</dd>
                    <dt className="font-sans text-obs-muted">Test Recall</dt>
                    <dd className="text-right text-white">{formatPct(detail.test_recall)}</dd>
                    <dt className="font-sans text-obs-muted">Test F1 Score</dt>
                    <dd className="text-right font-bold text-obs-cyan">
                      {formatPct(detail.test_f1)}
                    </dd>
                    <dt className="font-sans text-obs-muted">ROC-AUC / PR-AUC</dt>
                    <dd className="text-right text-white">
                      {formatPct(detail.test_roc_auc)} / {formatPct(detail.test_pr_auc)}
                    </dd>
                  </dl>
                </div>
              </div>

              {roundZero && (
                <div className="mt-4 rounded border border-obs-border bg-obs-base p-3 text-xs text-obs-muted">
                  <span className="font-semibold text-white">
                    Round 0 Pre-Training Weight Evaluation:
                  </span>{' '}
                  Measured before Round 1 federated updates (Val Loss{' '}
                  <span className="font-mono text-white">
                    {formatNum(roundZero.validation_loss)}
                  </span>
                  , Val Accuracy{' '}
                  <span className="font-mono text-white">{formatPct(roundZero.accuracy)}</span>, Val
                  F1 <span className="font-mono text-white">{formatPct(roundZero.f1_score)}</span>).
                </div>
              )}
            </SurfacePanel>
          </div>

          {/* Progress Charts */}
          {chartData.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-2">
              <SurfacePanel className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-white">
                    Loss Convergence Curve
                  </h3>
                  <SplitBadge split="Validation Split" />
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                      <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                      <YAxis stroke="#94A3B8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#080E1A',
                          border: '1px solid #1E2D47',
                          color: '#F1F5F9',
                          fontSize: 12,
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="trainLoss"
                        name="Training Loss"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        connectNulls={false}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="valLoss"
                        name="Validation Loss"
                        stroke="#F59E0B"
                        strokeWidth={2}
                        connectNulls={false}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SurfacePanel>

              <SurfacePanel className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-white">
                    Validation Metrics Across Rounds (%)
                  </h3>
                  <SplitBadge split="Validation Split" />
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid stroke="#1E2D47" strokeDasharray="3 3" />
                      <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                      <YAxis stroke="#94A3B8" fontSize={11} domain={['auto', 100]} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#080E1A',
                          border: '1px solid #1E2D47',
                          color: '#F1F5F9',
                          fontSize: 12,
                        }}
                        formatter={(val: number) => `${val.toFixed(2)}%`}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="accuracyPct"
                        name="Accuracy %"
                        stroke="#10B981"
                        strokeWidth={2}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="precisionPct"
                        name="Precision %"
                        stroke="#38BDF8"
                        strokeWidth={1.5}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="recallPct"
                        name="Recall %"
                        stroke="#F59E0B"
                        strokeWidth={1.5}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="f1Pct"
                        name="F1 %"
                        stroke="#22D3EE"
                        strokeWidth={2}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="rocAucPct"
                        name="ROC-AUC %"
                        stroke="#94A3B8"
                        strokeDasharray="4 2"
                        strokeWidth={1.5}
                        connectNulls={false}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SurfacePanel>
            </div>
          )}

          {/* Signature Analytical Component: Federated Contribution Timeline */}
          {clientData && (
            <FederatedContributionTimeline
              experimentName={detail.experiment_name}
              clients={clientData.clients.map((c) => c.client_id)}
              roundMetrics={clientData.round_metrics}
              rounds={rounds}
            />
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <SurfacePanel className="p-5 lg:col-span-4">
              <div className="flex items-center justify-between border-b border-obs-border pb-3">
                <h3 className="font-display text-sm font-bold text-white">Test Confusion Matrix</h3>
                <SplitBadge split="Test Split" />
              </div>
              {detail.confusion_matrix ? (
                <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs">
                  <div className="rounded border border-obs-benign/30 bg-obs-benign/10 p-3">
                    <div className="text-obs-benign">TN</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.true_negatives)}
                    </div>
                  </div>
                  <div className="rounded border border-obs-warning/30 bg-obs-warning/10 p-3">
                    <div className="text-obs-warning">FP</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.false_positives)}
                    </div>
                  </div>
                  <div className="rounded border border-obs-malicious/30 bg-obs-malicious/10 p-3">
                    <div className="text-obs-malicious">FN</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.false_negatives)}
                    </div>
                  </div>
                  <div className="rounded border border-obs-cyan/30 bg-obs-cyan/10 p-3">
                    <div className="text-obs-cyan">TP</div>
                    <div className="tabular mt-1 font-mono text-base font-bold text-white">
                      {formatInt(detail.confusion_matrix.true_positives)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-obs-muted">No confusion matrix stored.</p>
              )}
            </SurfacePanel>

            <SurfacePanel className="overflow-hidden lg:col-span-8">
              <div className="flex items-center justify-between border-b border-obs-border px-5 py-4">
                <h3 className="font-display text-sm font-bold text-white">
                  Round / Epoch Metrics ({rounds.length} entries)
                </h3>
                <SplitBadge split="Validation Split" />
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-obs-border text-left text-xs">
                  <thead className="bg-obs-base font-mono text-[11px] uppercase tracking-wider text-obs-muted">
                    <tr>
                      <th className="px-3 py-2.5">Step</th>
                      <th className="px-2.5 py-2.5 text-right">Train Loss</th>
                      <th className="px-2.5 py-2.5 text-right">Val Loss</th>
                      <th className="px-2.5 py-2.5 text-right">Acc</th>
                      <th className="px-2.5 py-2.5 text-right">Prec</th>
                      <th className="px-2.5 py-2.5 text-right">Rec</th>
                      <th className="px-2.5 py-2.5 text-right">F1</th>
                      <th className="px-2.5 py-2.5 text-right">ROC-AUC</th>
                      <th className="px-3 py-2.5 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="tabular divide-y divide-obs-border/70 font-mono">
                    {rounds.map((r) => (
                      <tr
                        key={r.id}
                        className={
                          r.round_number === detail.best_round
                            ? 'bg-obs-cyan/10 text-obs-cyan'
                            : r.round_number === 0
                              ? 'bg-obs-base/70 text-obs-dim'
                              : 'hover:bg-obs-elevated/40'
                        }
                      >
                        <td className="px-3 py-2 font-semibold text-white">
                          {r.round_number === 0
                            ? 'R0 (Init Eval)'
                            : `#${r.round_number}${r.round_number === detail.best_round ? ' (Best)' : ''}`}
                        </td>
                        <td className="px-2.5 py-2 text-right">{formatNum(r.training_loss)}</td>
                        <td className="px-2.5 py-2 text-right">{formatNum(r.validation_loss)}</td>
                        <td className="px-2.5 py-2 text-right">{formatPct(r.accuracy)}</td>
                        <td className="px-2.5 py-2 text-right">{formatPct(r.precision)}</td>
                        <td className="px-2.5 py-2 text-right">{formatPct(r.recall)}</td>
                        <td className="px-2.5 py-2 text-right">{formatPct(r.f1_score)}</td>
                        <td className="px-2.5 py-2 text-right">{formatPct(r.roc_auc)}</td>
                        <td className="px-3 py-2 text-right">{formatDuration(r.duration_seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SurfacePanel>
          </div>
        </>
      ) : (
        <SurfacePanel className="p-8 text-center text-xs text-obs-muted">
          Select an experiment to inspect details.
        </SurfacePanel>
      )}
    </div>
  )
}
