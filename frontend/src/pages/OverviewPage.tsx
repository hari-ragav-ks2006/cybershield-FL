import { useCallback, useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Cpu,
  Database,
  Layers,
  Lock,
  Network,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import {
  extractErrorMessage,
  getExperimentClients,
  getExperimentRounds,
  getExperiments,
  getModels,
} from '../services/api'
import type {
  ExperimentClientsResponse,
  ExperimentSummary,
  ModelRegistryItem,
  RoundMetric,
} from '../types/api'
import {
  formatDuration,
  formatNum,
  formatPct,
  formatTypeLabel,
  isFederatedType,
} from '../constants/features'
import type { ObservatoryOutletContext } from '../components/layout/ObservatoryShell'
import {
  ErrorNotice,
  LoadingSkeleton,
  MetricTile,
  PageHeroHeader,
  RegimeBadge,
  SplitBadge,
  StatusPill,
  SurfacePanel,
} from '../components/common/ObservatoryUI'
import { FederatedObservatory } from '../components/three/FederatedObservatory'
import { FEDAVG_FLOW_PHASES } from '../components/three/observatoryTypes'

export function OverviewPage() {
  const { apiState, dbState, apiHealth, dbHealth, lastCheckedAt, refreshTelemetry } =
    useOutletContext<ObservatoryOutletContext>()

  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [obsRegime, setObsRegime] = useState<'iid' | 'non_iid'>('iid')
  const [clientsMap, setClientsMap] = useState<Record<string, ExperimentClientsResponse>>({})
  const [roundsMap, setRoundsMap] = useState<Record<string, RoundMetric[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [expRes, modRes] = await Promise.all([getExperiments({ limit: 50 }), getModels()])
      setExperiments(expRes.items)
      setModels(modRes.items)

      const fed = expRes.items.filter((e) => e.total_clients > 1)
      if (fed.length > 0) {
        const loaded = await Promise.all(
          fed.map(async (e) => {
            const [cli, rnd] = await Promise.all([
              getExperimentClients(e.id, { limit: 200 }),
              getExperimentRounds(e.id, { limit: 100 }),
            ])
            const key =
              e.experiment_type === 'non_iid' || e.experiment_type === 'federated_non_iid'
                ? 'non_iid'
                : 'iid'
            return { key, cli, rounds: rnd.items }
          })
        )
        const cMap: Record<string, ExperimentClientsResponse> = {}
        const rMap: Record<string, RoundMetric[]> = {}
        for (const item of loaded) {
          cMap[item.key] = item.cli
          rMap[item.key] = item.rounds
        }
        setClientsMap(cMap)
        setRoundsMap(rMap)
      }
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleRefreshAll = async () => {
    await Promise.all([refreshTelemetry(), loadData()])
  }

  const bestF1Exp = experiments.reduce<ExperimentSummary | null>((best, curr) => {
    if (curr.test_f1 === null) return best
    if (!best || (best.test_f1 ?? -1) < curr.test_f1) return curr
    return best
  }, null)

  const availableModels = models.filter((m) => m.is_available)
  const activeObsClients = clientsMap[obsRegime]
  const activeObsRounds = roundsMap[obsRegime] ?? []

  return (
    <div className="space-y-8">
      <PageHeroHeader
        eyebrow="Observatory Command · Live Telemetry"
        title="System Overview & 3D Topology"
        subtitle="Inspect five decentralized Edge-IIoT client partitions, Flower FedAvg round convergence, and real-time FastAPI inference health."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/predict"
              className="inline-flex items-center gap-2 rounded-full bg-cs-lime px-5 py-2.5 text-xs font-semibold text-cs-charcoal transition hover:brightness-95"
            >
              <Radar className="h-4 w-4" />
              Score 48-Feature Payload
            </Link>
            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 rounded-full border border-cs-border bg-cs-paper px-4 py-2.5 text-xs font-medium text-cs-charcoal transition hover:bg-cs-stone"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Status
            </button>
          </div>
        }
      />

      {/* Live Backend Status Strip */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-cs-border bg-cs-paper p-4 shadow-soft">
          <div className="flex items-center justify-between text-xs text-cs-graphite">
            <span className="flex items-center gap-1.5 font-mono uppercase">
              <Cpu className="h-3.5 w-3.5 text-cs-forest" /> FastAPI Service
            </span>
            <StatusPill state={apiState} />
          </div>
          <div className="mt-2 font-mono text-xs text-cs-charcoal">
            {apiHealth ? `${apiHealth.service} v${apiHealth.version}` : 'Service unreachable'}
          </div>
        </div>

        <div className="rounded-2xl border border-cs-border bg-cs-paper p-4 shadow-soft">
          <div className="flex items-center justify-between text-xs text-cs-graphite">
            <span className="flex items-center gap-1.5 font-mono uppercase">
              <Database className="h-3.5 w-3.5 text-cs-forest" /> Database Store
            </span>
            <StatusPill state={dbState} />
          </div>
          <div className="mt-2 font-mono text-xs text-cs-charcoal">
            Dialect: {dbHealth?.dialect ?? 'unverified'} (PostgreSQL schema target)
          </div>
        </div>

        <div className="rounded-2xl border border-cs-border bg-cs-paper p-4 shadow-soft">
          <div className="flex items-center justify-between text-xs text-cs-graphite">
            <span className="flex items-center gap-1.5 font-mono uppercase">
              <Layers className="h-3.5 w-3.5 text-cs-forest" /> Checkpoints Ready
            </span>
            <span className="rounded-full bg-cs-stone px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cs-charcoal">
              {availableModels.length} / {models.length}
            </span>
          </div>
          <div className="mt-2 font-mono text-xs text-cs-charcoal">
            MLP (48 → 256 → 128 → 64 → 1)
          </div>
        </div>

        <div className="rounded-2xl border border-cs-border bg-cs-paper p-4 shadow-soft">
          <div className="flex items-center justify-between text-xs text-cs-graphite">
            <span className="flex items-center gap-1.5 font-mono uppercase">
              <Network className="h-3.5 w-3.5 text-cs-forest" /> Synced Runs
            </span>
            <span className="tabular font-mono text-xs font-semibold text-cs-forest">
              {experiments.length} experiments
            </span>
          </div>
          <div className="mt-2 font-mono text-xs text-cs-graphite">
            Checked: {lastCheckedAt ?? 'Pending'}
          </div>
        </div>
      </motion.section>

      {error && (
        <ErrorNotice
          title="Unable to fetch backend experiment telemetry"
          message={error}
          onRetry={loadData}
        />
      )}

      {loading ? (
        <LoadingSkeleton label="Loading 3D Federated Observatory and historical metrics..." />
      ) : (
        <>
          {activeObsClients && (
            <FederatedObservatory
              regime={obsRegime}
              onRegimeChange={setObsRegime}
              experimentName={activeObsClients.experiment_name}
              clients={activeObsClients.clients}
              roundMetrics={activeObsClients.round_metrics}
              rounds={activeObsRounds}
            />
          )}

          {/* Top Historical Benchmark Metrics */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-cs-charcoal">
                  Benchmark Leader ({bestF1Exp ? formatTypeLabel(bestF1Exp.experiment_type) : 'Unavailable'})
                </h2>
                <SplitBadge split="Test Split" />
              </div>
              <Link
                to="/experiments"
                className="inline-flex items-center gap-1 text-xs font-semibold text-cs-forest hover:underline"
              >
                Compare All Regimes <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {bestF1Exp ? (
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
                <MetricTile label="Test Accuracy" value={formatPct(bestF1Exp.test_accuracy)} />
                <MetricTile label="Precision" value={formatPct(bestF1Exp.test_precision)} />
                <MetricTile label="Recall" value={formatPct(bestF1Exp.test_recall)} />
                <MetricTile
                  label="F1 Score"
                  value={formatPct(bestF1Exp.test_f1)}
                  tone="cyan"
                  sublabel="Best F1 regime"
                />
                <MetricTile label="ROC-AUC" value={formatPct(bestF1Exp.test_roc_auc)} />
                <MetricTile label="PR-AUC" value={formatPct(bestF1Exp.test_pr_auc)} />
              </div>
            ) : (
              <SurfacePanel className="p-6 text-center text-xs text-cs-graphite">
                No historical benchmark records found.
              </SurfacePanel>
            )}
          </section>

          {/* Historical Experiment Runs Table */}
          <SurfacePanel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cs-border px-6 py-4">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-cs-charcoal">
                  Historical Experiment Runs ({experiments.length})
                </h2>
                <SplitBadge split="Test Split" />
              </div>
              <span className="font-mono text-[11px] text-cs-graphite">
                {experiments.filter((e) => isFederatedType(e.experiment_type)).length} federated ·{' '}
                {experiments.filter((e) => !isFederatedType(e.experiment_type)).length} centralized
              </span>
            </div>

            {experiments.length === 0 ? (
              <div className="p-8 text-center text-xs text-cs-graphite">
                No persisted experiments returned by /api/experiments.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-cs-border text-left text-xs">
                  <thead className="bg-cs-ivory font-mono text-[11px] uppercase tracking-wider text-cs-graphite">
                    <tr>
                      <th className="px-5 py-3.5">Experiment</th>
                      <th className="px-3 py-3.5">Regime</th>
                      <th className="px-3 py-3.5 text-right">Acc</th>
                      <th className="px-3 py-3.5 text-right">Prec</th>
                      <th className="px-3 py-3.5 text-right">Rec</th>
                      <th className="px-3 py-3.5 text-right">F1</th>
                      <th className="px-3 py-3.5 text-right">ROC-AUC</th>
                      <th className="px-3 py-3.5 text-right">PR-AUC</th>
                      <th className="px-3 py-3.5 text-right">Loss</th>
                      <th className="px-3 py-3.5 text-right">Time</th>
                      <th className="px-5 py-3.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="tabular divide-y divide-cs-border font-mono">
                    {experiments.map((exp) => (
                      <tr key={exp.id} className="transition-colors hover:bg-cs-ivory/70">
                        <td className="px-5 py-3.5 font-semibold text-cs-charcoal">
                          {exp.experiment_name}
                        </td>
                        <td className="px-3 py-3.5">
                          <RegimeBadge experimentType={exp.experiment_type} />
                        </td>
                        <td className="px-3 py-3.5 text-right">{formatPct(exp.test_accuracy)}</td>
                        <td className="px-3 py-3.5 text-right">{formatPct(exp.test_precision)}</td>
                        <td className="px-3 py-3.5 text-right">{formatPct(exp.test_recall)}</td>
                        <td className="px-3 py-3.5 text-right font-semibold text-cs-forest">
                          {formatPct(exp.test_f1)}
                        </td>
                        <td className="px-3 py-3.5 text-right">{formatPct(exp.test_roc_auc)}</td>
                        <td className="px-3 py-3.5 text-right">{formatPct(exp.test_pr_auc)}</td>
                        <td className="px-3 py-3.5 text-right text-cs-graphite">
                          {formatNum(exp.test_loss)}
                        </td>
                        <td className="px-3 py-3.5 text-right text-cs-graphite">
                          {formatDuration(exp.training_duration_seconds)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            to={`/experiments/${exp.id}`}
                            className="font-sans text-xs font-semibold text-cs-forest hover:underline"
                          >
                            Inspect →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfacePanel>

          {/* How FedAvg Works & Research Transparency Note */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfacePanel className="p-6">
              <div className="flex items-center gap-2 font-display text-base font-bold text-cs-charcoal">
                <Lock className="h-4 w-4 text-cs-forest" />
                <span>How Privacy-Preserving FedAvg Operates</span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {FEDAVG_FLOW_PHASES.map((phase) => (
                  <div
                    key={phase.id}
                    className="rounded-2xl border border-cs-border bg-cs-ivory p-4 text-xs"
                  >
                    <div className="font-mono font-semibold text-cs-forest">
                      STEP {phase.step} · {phase.title}
                    </div>
                    <p className="mt-1.5 leading-relaxed text-cs-graphite">{phase.description}</p>
                  </div>
                ))}
              </div>
            </SurfacePanel>

            <SurfacePanel className="p-6">
              <div className="flex items-center gap-2 font-display text-base font-bold text-cs-charcoal">
                <ShieldAlert className="h-4 w-4 text-cs-persimmon" />
                <span>Research &amp; Deployment Scope Notice</span>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-cs-graphite">
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cs-forest" />
                  <span>
                    Experiments evaluated centralized vs five-client IID and Non-IID Flower FedAvg
                    across 10 communication rounds on preprocessed Edge-IIoTset features.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cs-forest" />
                  <span>
                    Database connectivity runs with{' '}
                    <span className="font-mono font-medium text-cs-charcoal">
                      {dbHealth?.dialect ?? 'unverified'}
                    </span>{' '}
                    in this environment; live PostgreSQL connectivity remains outside local sandbox.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cs-persimmon" />
                  <span>
                    Raw edge traffic stays partitioned across simulated clients; differential
                    privacy noise or secure aggregation are not yet active.
                  </span>
                </li>
              </ul>
            </SurfacePanel>
          </div>
        </>
      )}
    </div>
  )
}
