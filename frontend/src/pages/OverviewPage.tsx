import { useCallback, useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { ArrowRight, Lock, Radar, RefreshCw } from 'lucide-react'
import { extractErrorMessage, getExperiments, getModels } from '../services/api'
import type { ExperimentSummary, ModelRegistryItem } from '../types/api'
import {
  formatDuration,
  formatNum,
  formatPct,
  formatTypeLabel,
  isFederatedType,
} from '../constants/features'
import type { SystemOutletContext } from '../components/layout/Layout'
import {
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  RegimeTag,
  SplitTag,
  StatusTag,
  SwissPanel,
} from '../components/common/SwissUI'

export function OverviewPage() {
  const { apiState, dbState, apiHealth, dbHealth, lastCheckedAt, refreshTelemetry } =
    useOutletContext<SystemOutletContext>()

  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadOverview = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [expRes, modRes] = await Promise.all([getExperiments({ limit: 50 }), getModels()])
      setExperiments(expRes.items)
      setModels(modRes.items)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  const handleRefreshAll = async () => {
    await Promise.all([refreshTelemetry(), loadOverview()])
  }

  const centralized = experiments.find((e) => e.experiment_type === 'centralized')
  const federatedIid = experiments.find(
    (e) => e.experiment_type === 'iid' || e.experiment_type === 'federated_iid'
  )
  const federatedNonIid = experiments.find(
    (e) => e.experiment_type === 'non_iid' || e.experiment_type === 'federated_non_iid'
  )

  const bestF1Exp = experiments.reduce<ExperimentSummary | null>((best, curr) => {
    if (curr.test_f1 === null) return best
    if (!best || (best.test_f1 ?? -1) < curr.test_f1) return curr
    return best
  }, null)

  const availableModels = models.filter((m) => m.is_available)
  const modelStatusState =
    apiState === 'Disconnected'
      ? 'Disconnected'
      : loading
        ? 'Checking'
        : availableModels.length > 0
          ? 'Connected'
          : 'Unavailable'

  return (
    <div className="space-y-8">
      <PageHeader
        folio="01 / SYSTEM OVERVIEW"
        title="Collaborative Network Intrusion Detection"
        subtitle="Comparative telemetry across Centralized, Federated IID, and Federated Non-IID PyTorch MLP models trained on Edge-IIoTset."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 border border-[#E5E5E5] bg-white px-3 py-2 text-xs font-semibold text-[#171717] hover:border-[#171717]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              to="/predict"
              className="inline-flex items-center gap-1.5 bg-[#FF4F00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e04500]"
            >
              <Radar className="h-3.5 w-3.5" />
              Run Prediction
            </Link>
          </div>
        }
      />

      {/* A. System Status Grid */}
      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#737373]">
          System &amp; Connectivity Status
        </h2>
        <div className="grid border border-[#E5E5E5] bg-white sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-[#E5E5E5]">
          <div className="border-b border-[#E5E5E5] p-4 lg:border-b-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#737373]">Backend API</span>
              <StatusTag state={apiState} />
            </div>
            <div className="mt-2 text-sm font-bold text-[#171717]">
              {apiHealth ? `${apiHealth.service} v${apiHealth.version}` : 'FastAPI Offline'}
            </div>
            <div className="mt-1 text-xs text-[#737373]">
              Environment: {apiHealth?.environment ?? 'Unavailable'}
            </div>
          </div>

          <div className="border-b border-[#E5E5E5] p-4 lg:border-b-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#737373]">Database Connection</span>
              <StatusTag state={dbState} />
            </div>
            <div className="mt-2 text-sm font-bold text-[#171717]">
              {dbHealth?.connected ? `Dialect: ${dbHealth.dialect}` : 'Database Unavailable'}
            </div>
            <div className="mt-1 truncate text-xs text-[#737373]">
              {dbHealth?.detail ?? 'Cannot verify live database state'}
            </div>
          </div>

          <div className="border-b border-[#E5E5E5] p-4 sm:border-b-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#737373]">Inference Models</span>
              <StatusTag state={modelStatusState} />
            </div>
            <div className="tabular mt-2 text-sm font-bold text-[#171717]">
              {availableModels.length} / {models.length} Available
            </div>
            <div className="mt-1 text-xs text-[#737373]">48-feature float32 MLP checkpoints</div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#737373]">Last API Verification</span>
              <span className="tabular text-xs font-semibold text-[#171717]">
                {lastCheckedAt ?? 'Pending'}
              </span>
            </div>
            <div className="mt-2 text-sm font-bold text-[#171717]">
              {experiments.length} Registered Runs
            </div>
            <div className="mt-1 text-xs text-[#737373]">
              {experiments.filter((e) => isFederatedType(e.experiment_type)).length} federated •{' '}
              {experiments.filter((e) => !isFederatedType(e.experiment_type)).length} centralized
            </div>
          </div>
        </div>
      </section>

      {error && (
        <ErrorPanel
          title="Unable to retrieve experiment data from backend"
          message={error}
          onRetry={loadOverview}
        />
      )}

      {loading ? (
        <LoadingPanel />
      ) : (
        <>
          {/* B. Experiment Status & C. Best Performance Overview */}
          <div className="grid gap-6 lg:grid-cols-12">
            <SwissPanel className="p-5 lg:col-span-5">
              <div className="border-b border-[#E5E5E5] pb-3">
                <h2 className="text-sm font-bold text-[#171717]">Experiment Registry Status</h2>
                <p className="text-xs text-[#737373]">
                  Total logged experiments: {experiments.length}
                </p>
              </div>
              <div className="divide-y divide-[#E5E5E5] text-xs">
                {[
                  { label: 'Centralized Baseline', exp: centralized },
                  { label: 'Federated IID (5 Clients)', exp: federatedIid },
                  { label: 'Federated Non-IID (5 Clients)', exp: federatedNonIid },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-3">
                    <div>
                      <div className="font-semibold text-[#171717]">{row.label}</div>
                      <div className="text-[#737373]">
                        {row.exp
                          ? `${row.exp.experiment_name} • ${row.exp.total_rounds} rounds`
                          : 'Not yet recorded'}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="border border-[#E5E5E5] bg-[#F7F7F8] px-2 py-0.5 font-semibold text-[#171717]">
                        {row.exp ? row.exp.status : 'Unavailable'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </SwissPanel>

            <SwissPanel className="p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
                <div>
                  <h2 className="text-sm font-bold text-[#171717]">
                    Top Performing Benchmark ({bestF1Exp ? formatTypeLabel(bestF1Exp.experiment_type) : '—'})
                  </h2>
                  <p className="text-xs text-[#737373]">
                    Evaluated on isolated 340,231-record Edge-IIoTset test set
                  </p>
                </div>
                <SplitTag split="Test Split" />
              </div>

              {bestF1Exp ? (
                <div className="mt-4 grid grid-cols-2 gap-px border border-[#E5E5E5] bg-[#E5E5E5] sm:grid-cols-3">
                  {[
                    { label: 'Accuracy', val: formatPct(bestF1Exp.test_accuracy) },
                    { label: 'Precision', val: formatPct(bestF1Exp.test_precision) },
                    { label: 'Recall', val: formatPct(bestF1Exp.test_recall) },
                    { label: 'F1 Score', val: formatPct(bestF1Exp.test_f1), highlight: true },
                    { label: 'ROC-AUC', val: formatPct(bestF1Exp.test_roc_auc) },
                    { label: 'PR-AUC', val: formatPct(bestF1Exp.test_pr_auc) },
                  ].map((m) => (
                    <div key={m.label} className="bg-white p-4">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[#737373]">
                        {m.label}
                      </div>
                      <div
                        className={`tabular mt-1 text-2xl font-bold ${
                          m.highlight ? 'text-[#FF4F00]' : 'text-[#171717]'
                        }`}
                      >
                        {m.val}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-[#737373]">
                  No completed experiment metrics available in database.
                </div>
              )}
            </SwissPanel>
          </div>

          {/* D. Compact Experiment Comparison Preview */}
          <SwissPanel>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] px-5 py-4">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#171717]">Experiment Comparison Preview</h2>
                <SplitTag split="Test Split" />
              </div>
              <Link
                to="/experiments"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF4F00] hover:underline"
              >
                Open Full Comparison <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {experiments.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#737373]">
                No experiments returned by /api/experiments.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E5E5E5] text-left text-xs">
                  <thead className="bg-[#EFEFF1] font-semibold uppercase tracking-wider text-[#737373]">
                    <tr>
                      <th className="px-3 py-2.5">Experiment</th>
                      <th className="px-3 py-2.5">Regime</th>
                      <th className="px-2 py-2.5 text-right">Acc</th>
                      <th className="px-2 py-2.5 text-right">Prec</th>
                      <th className="px-2 py-2.5 text-right">Rec</th>
                      <th className="px-2 py-2.5 text-right">F1</th>
                      <th className="px-2 py-2.5 text-right">ROC-AUC</th>
                      <th className="px-2 py-2.5 text-right">PR-AUC</th>
                      <th className="px-2 py-2.5 text-right">Loss</th>
                      <th className="px-2 py-2.5 text-right">Time</th>
                      <th className="px-3 py-2.5 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5] bg-white">
                    {experiments.map((exp) => (
                      <tr key={exp.id} className="hover:bg-[#F7F7F8]">
                        <td className="px-3 py-2.5 font-semibold text-[#171717]">
                          {exp.experiment_name}
                        </td>
                        <td className="px-3 py-2.5">
                          <RegimeTag experimentType={exp.experiment_type} />
                        </td>
                        <td className="tabular px-2 py-2.5 text-right">{formatPct(exp.test_accuracy)}</td>
                        <td className="tabular px-2 py-2.5 text-right">{formatPct(exp.test_precision)}</td>
                        <td className="tabular px-2 py-2.5 text-right">{formatPct(exp.test_recall)}</td>
                        <td className="tabular px-2 py-2.5 text-right font-bold text-[#FF4F00]">
                          {formatPct(exp.test_f1)}
                        </td>
                        <td className="tabular px-2 py-2.5 text-right">{formatPct(exp.test_roc_auc)}</td>
                        <td className="tabular px-2 py-2.5 text-right">{formatPct(exp.test_pr_auc)}</td>
                        <td className="tabular px-2 py-2.5 text-right">{formatNum(exp.test_loss)}</td>
                        <td className="tabular px-2 py-2.5 text-right text-[#737373]">
                          {formatDuration(exp.training_duration_seconds)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Link
                            to={`/experiments/${exp.id}`}
                            className="font-semibold text-[#171717] underline hover:text-[#FF4F00]"
                          >
                            Details
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SwissPanel>

          {/* Privacy Scope Disclosure */}
          <SwissPanel className="bg-white p-5">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4F00]" />
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-[#171717]">
                  Federated Privacy Scope (Standard FedAvg Simulation)
                </div>
                <p className="leading-relaxed text-[#737373]">
                  Raw Edge-IIoTset traffic records stay isolated on each of the five simulated client
                  partitions during federated training. Standard FedAvg shares unmasked model parameter
                  updates with the coordinator and does not provide formal Differential Privacy, Secure
                  Aggregation, or defense against all gradient/model inference attacks.
                </p>
              </div>
            </div>
          </SwissPanel>
        </>
      )}
    </div>
  )
}
