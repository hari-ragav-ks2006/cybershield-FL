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
import { FederatedContributionTimeline } from '../components/clients/FederatedContributionTimeline'
import {
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  RegimeTag,
  SplitTag,
  SwissPanel,
} from '../components/common/SwissUI'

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
  const archStr = `${archName}(${inputDim}->${hidden}->1)`

  const totalParams =
    typeof model.total_parameters === 'number' ? model.total_parameters.toLocaleString() : '54,657'

  return {
    architecture: archStr,
    parameters: totalParams,
    optimizer: String(training.optimizer ?? '—'),
    learningRate:
      training.learning_rate !== undefined ? String(training.learning_rate) : '—',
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
  const bestRoundRow = detail?.best_round !== null ? rounds.find((r) => r.round_number === detail?.best_round) : undefined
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
      <PageHeader
        folio={`02B / EXPERIMENT DETAILS${detail ? ` #${detail.id}` : ''}`}
        title={detail ? detail.experiment_name : 'Experiment Details'}
        subtitle="Full training configuration, validation progress per round/epoch, and isolated test set evaluation."
        action={
          experiments.length > 0 ? (
            <select
              aria-label="Switch experiment"
              value={selectedId ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value)
                setSelectedId(nextId)
                navigate(`/experiments/${nextId}`)
              }}
              className="border border-[#171717] bg-white px-3 py-2 text-xs font-semibold text-[#171717] focus:outline-none"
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

      {error && <ErrorPanel message={error} onRetry={loadDetail} />}

      {loading ? (
        <LoadingPanel />
      ) : detail && cfg ? (
        <>
          {/* Configuration & Evaluation Split Cards */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Config */}
            <SwissPanel className="p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
                <h2 className="text-sm font-bold text-[#171717]">Model &amp; Training Configuration</h2>
                <RegimeTag experimentType={detail.experiment_type} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <dt className="text-[#737373]">Architecture</dt>
                <dd className="tabular font-semibold text-[#171717]">{cfg.architecture}</dd>
                <dt className="text-[#737373]">Parameters</dt>
                <dd className="tabular font-semibold text-[#171717]">{cfg.parameters}</dd>
                <dt className="text-[#737373]">Clients</dt>
                <dd className="tabular font-semibold text-[#171717]">{detail.total_clients}</dd>
                <dt className="text-[#737373]">
                  {detail.experiment_type === 'centralized' ? 'Epochs' : 'Federated Rounds'}
                </dt>
                <dd className="tabular font-semibold text-[#171717]">{detail.total_rounds}</dd>
                <dt className="text-[#737373]">Batch Size</dt>
                <dd className="tabular font-semibold text-[#171717]">{cfg.batchSize}</dd>
                <dt className="text-[#737373]">Learning Rate</dt>
                <dd className="tabular font-semibold text-[#171717]">{cfg.learningRate}</dd>
                <dt className="text-[#737373]">Optimizer</dt>
                <dd className="font-semibold text-[#171717]">{cfg.optimizer}</dd>
                <dt className="text-[#737373]">Loss Function</dt>
                <dd className="font-semibold text-[#171717]">{cfg.lossFunction}</dd>
                <dt className="text-[#737373]">Training Duration</dt>
                <dd className="tabular font-semibold text-[#171717]">
                  {formatDuration(detail.training_duration_seconds)}
                </dd>
              </dl>
            </SwissPanel>

            {/* Validation vs Test Summaries */}
            <SwissPanel className="p-5 lg:col-span-7">
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-2">
                    <h2 className="text-sm font-bold text-[#171717]">
                      Best Checkpoint (Round #{detail.best_round ?? '—'})
                    </h2>
                    <SplitTag split="Validation Split" />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-y-2 text-xs">
                    <dt className="text-[#737373]">Validation Loss</dt>
                    <dd className="tabular font-bold text-[#FF4F00]">
                      {formatNum(detail.best_validation_loss)}
                    </dd>
                    <dt className="text-[#737373]">Val Accuracy</dt>
                    <dd className="tabular font-semibold">{formatPct(bestRoundRow?.accuracy)}</dd>
                    <dt className="text-[#737373]">Val Precision</dt>
                    <dd className="tabular font-semibold">{formatPct(bestRoundRow?.precision)}</dd>
                    <dt className="text-[#737373]">Val Recall</dt>
                    <dd className="tabular font-semibold">{formatPct(bestRoundRow?.recall)}</dd>
                    <dt className="text-[#737373]">Val F1 Score</dt>
                    <dd className="tabular font-semibold">{formatPct(bestRoundRow?.f1_score)}</dd>
                    <dt className="text-[#737373]">Val ROC-AUC</dt>
                    <dd className="tabular font-semibold">{formatPct(bestRoundRow?.roc_auc)}</dd>
                  </dl>
                </div>

                <div className="border-t border-[#E5E5E5] pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-2">
                    <h2 className="text-sm font-bold text-[#171717]">Final Evaluation</h2>
                    <SplitTag split="Test Split" />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-y-2 text-xs">
                    <dt className="text-[#737373]">Test Loss</dt>
                    <dd className="tabular font-semibold">{formatNum(detail.test_loss)}</dd>
                    <dt className="text-[#737373]">Test Accuracy</dt>
                    <dd className="tabular font-semibold">{formatPct(detail.test_accuracy)}</dd>
                    <dt className="text-[#737373]">Test Precision</dt>
                    <dd className="tabular font-semibold">{formatPct(detail.test_precision)}</dd>
                    <dt className="text-[#737373]">Test Recall</dt>
                    <dd className="tabular font-semibold">{formatPct(detail.test_recall)}</dd>
                    <dt className="text-[#737373]">Test F1 Score</dt>
                    <dd className="tabular font-bold text-[#FF4F00]">{formatPct(detail.test_f1)}</dd>
                    <dt className="text-[#737373]">Test ROC-AUC / PR-AUC</dt>
                    <dd className="tabular font-semibold">
                      {formatPct(detail.test_roc_auc)} / {formatPct(detail.test_pr_auc)}
                    </dd>
                  </dl>
                </div>
              </div>

              {roundZero && (
                <div className="mt-4 border-t border-[#E5E5E5] bg-[#F7F7F8] p-3 text-xs text-[#737373]">
                  <strong className="text-[#171717]">Round 0 Initial-Weight Baseline:</strong> Recorded
                  prior to federated training (Validation Loss {formatNum(roundZero.validation_loss)},
                  Validation Accuracy {formatPct(roundZero.accuracy)}, Validation F1{' '}
                  {formatPct(roundZero.f1_score)}). Distinct from Rounds 1–{detail.total_rounds}.
                </div>
              )}
            </SwissPanel>
          </div>

          {/* Training Progress Charts */}
          {chartData.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-2">
              <SwissPanel className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#171717]">
                    Training vs. Validation Loss
                  </h3>
                  <SplitTag split="Validation Split" />
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                      <XAxis dataKey="label" stroke="#737373" fontSize={11} />
                      <YAxis stroke="#737373" fontSize={11} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="trainLoss"
                        name="Training Loss"
                        stroke="#737373"
                        strokeWidth={2}
                        connectNulls={false}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="valLoss"
                        name="Validation Loss"
                        stroke="#FF4F00"
                        strokeWidth={2}
                        connectNulls={false}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SwissPanel>

              <SwissPanel className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#171717]">
                    Validation Metrics Across Rounds (%)
                  </h3>
                  <SplitTag split="Validation Split" />
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid stroke="#E5E5E5" strokeDasharray="2 2" />
                      <XAxis dataKey="label" stroke="#737373" fontSize={11} />
                      <YAxis stroke="#737373" fontSize={11} domain={['auto', 100]} unit="%" />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #171717', fontSize: 12 }}
                        formatter={(val: number) => `${val.toFixed(2)}%`}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="accuracyPct"
                        name="Accuracy %"
                        stroke="#171717"
                        strokeWidth={2}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="precisionPct"
                        name="Precision %"
                        stroke="#737373"
                        strokeDasharray="4 2"
                        strokeWidth={1.5}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="recallPct"
                        name="Recall %"
                        stroke="#E4002B"
                        strokeWidth={1.5}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="f1Pct"
                        name="F1 %"
                        stroke="#FF4F00"
                        strokeWidth={2}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="rocAucPct"
                        name="ROC-AUC %"
                        stroke="#15803D"
                        strokeWidth={1.5}
                        connectNulls={false}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SwissPanel>
            </div>
          )}

          {/* Federated Contribution Timeline (for federated runs) */}
          {clientData && (
            <FederatedContributionTimeline
              experimentName={detail.experiment_name}
              clients={clientData.clients.map((c) => c.client_id)}
              roundMetrics={clientData.round_metrics}
              rounds={rounds}
            />
          )}

          {/* Confusion Matrix & Round History */}
          <div className="grid gap-6 lg:grid-cols-12">
            <SwissPanel className="p-5 lg:col-span-4">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
                <h3 className="text-sm font-bold text-[#171717]">Test Confusion Matrix</h3>
                <SplitTag split="Test Split" />
              </div>
              {detail.confusion_matrix ? (
                <div className="mt-4 grid grid-cols-2 gap-px border border-[#E5E5E5] bg-[#E5E5E5] text-center text-xs">
                  <div className="bg-white p-3">
                    <div className="text-[#737373]">TN</div>
                    <div className="tabular mt-1 text-base font-bold text-[#171717]">
                      {formatInt(detail.confusion_matrix.true_negatives)}
                    </div>
                  </div>
                  <div className="bg-[#FFF4EE] p-3">
                    <div className="text-[#FF4F00]">FP</div>
                    <div className="tabular mt-1 text-base font-bold text-[#171717]">
                      {formatInt(detail.confusion_matrix.false_positives)}
                    </div>
                  </div>
                  <div className="bg-[#FEF2F2] p-3">
                    <div className="text-[#E4002B]">FN</div>
                    <div className="tabular mt-1 text-base font-bold text-[#171717]">
                      {formatInt(detail.confusion_matrix.false_negatives)}
                    </div>
                  </div>
                  <div className="bg-white p-3">
                    <div className="text-[#15803D]">TP</div>
                    <div className="tabular mt-1 text-base font-bold text-[#171717]">
                      {formatInt(detail.confusion_matrix.true_positives)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#737373]">No confusion matrix stored.</p>
              )}
            </SwissPanel>

            <SwissPanel className="overflow-hidden lg:col-span-8">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] px-5 py-4">
                <h3 className="text-sm font-bold text-[#171717]">
                  Round / Epoch Telemetry ({rounds.length} entries)
                </h3>
                <SplitTag split="Validation Split" />
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E5E5E5] text-left text-xs">
                  <thead className="bg-[#EFEFF1] font-semibold uppercase tracking-wider text-[#737373]">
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
                  <tbody className="tabular divide-y divide-[#E5E5E5] bg-white">
                    {rounds.map((r) => (
                      <tr
                        key={r.id}
                        className={
                          r.round_number === detail.best_round
                            ? 'bg-[#FFF4EE] font-semibold'
                            : r.round_number === 0
                              ? 'bg-[#F7F7F8] text-[#737373]'
                              : 'hover:bg-[#F7F7F8]'
                        }
                      >
                        <td className="px-3 py-2 font-semibold text-[#171717]">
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
            </SwissPanel>
          </div>
        </>
      ) : (
        <SwissPanel className="p-8 text-center text-xs text-[#737373]">
          Select an experiment to inspect details.
        </SwissPanel>
      )}
    </div>
  )
}
