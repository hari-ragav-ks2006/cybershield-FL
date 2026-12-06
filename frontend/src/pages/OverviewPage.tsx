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
      {/* Hero Section */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="rounded-lg border border-obs-border bg-gradient-to-b from-obs-panel to-obs-base p-6 sm:p-8"
      >
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-obs-cyan">
              <ShieldCheck className="h-4 w-4" />
              <span>FEDERATED SECURITY OBSERVATORY · EDGE-IIOTSET</span>
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Collaborative Intrusion Detection Without Sharing Raw Network Traffic
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-obs-muted sm:text-base">
              CyberShield FL simulates five independent organizations collaboratively training a{' '}
              <span className="font-mono text-white">48 → 256 → 128 → 64 → 1</span> PyTorch MLP via
              Flower <span className="font-mono text-white">FedAvg</span>. Local telemetry stays inside
              each organization while only aggregated model parameters move across the network.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/clients"
                className="inline-flex items-center gap-2 rounded bg-obs-cyan px-4 py-2.5 text-xs font-bold text-obs-void transition hover:bg-obs-ice"
              >
                <Network className="h-4 w-4" />
                Explore 5-Client Topology
              </Link>
              <Link
                to="/predict"
                className="inline-flex items-center gap-2 rounded border border-obs-border bg-obs-panel px-4 py-2.5 text-xs font-semibold text-white transition hover:border-obs-cyan/60"
              >
                <Radar className="h-4 w-4 text-obs-cyan" />
                Open Threat Analysis Workspace
              </Link>
              <button
                type="button"
                onClick={handleRefreshAll}
                className="inline-flex items-center gap-1.5 rounded border border-obs-border px-3 py-2.5 text-xs font-medium text-obs-muted transition hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Status
              </button>
            </div>
          </div>

          {/* Live Backend Status Panel (Distinct from Historical Experiment Data) */}
          <div className="rounded-lg border border-obs-border bg-obs-void/80 p-4 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between border-b border-obs-border pb-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-obs-muted">
                Live Backend &amp; Store Status
              </span>
              <span className="tabular font-mono text-[10px] text-obs-dim">
                {lastCheckedAt ?? 'Pending'}
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-obs-muted">
                  <Cpu className="h-3.5 w-3.5 text-obs-cyan" />
                  FastAPI Service
                </span>
                <StatusPill state={apiState} />
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-obs-muted">
                  <Database className="h-3.5 w-3.5 text-obs-cyan" />
                  Database ({dbHealth?.dialect ?? 'unverified'})
                </span>
                <StatusPill state={dbState} />
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-obs-muted">
                  <Layers className="h-3.5 w-3.5 text-obs-cyan" />
                  Checkpoints Ready
                </span>
                <span className="tabular font-mono font-semibold text-white">
                  {availableModels.length} / {models.length}
                </span>
              </div>
            </div>
            <div className="mt-3 border-t border-obs-border pt-2.5 text-[11px] text-obs-dim">
              {apiHealth ? `Service ${apiHealth.service} v${apiHealth.version}` : 'API unreachable'} ·{' '}
              {experiments.length} historical runs loaded
            </div>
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

      {/* Signature 3D Interactive Observatory */}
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
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold text-white">
                  Historical Benchmark Leader (
                  {bestF1Exp ? formatTypeLabel(bestF1Exp.experiment_type) : 'Unavailable'})
                </h2>
                <SplitBadge split="Test Split" />
              </div>
              <Link
                to="/experiments"
                className="inline-flex items-center gap-1 text-xs font-semibold text-obs-cyan hover:text-obs-ice"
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
              <SurfacePanel className="p-6 text-center text-xs text-obs-muted">
                No historical benchmark records found.
              </SurfacePanel>
            )}
          </section>

          {/* Centralized vs IID vs Non-IID Comparison Preview */}
          <SurfacePanel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-obs-border px-5 py-4">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  Historical Experiment Runs ({experiments.length})
                </h2>
                <SplitBadge split="Test Split" />
              </div>
              <span className="font-mono text-[11px] text-obs-muted">
                {experiments.filter((e) => isFederatedType(e.experiment_type)).length} federated ·{' '}
                {experiments.filter((e) => !isFederatedType(e.experiment_type)).length} centralized
              </span>
            </div>

            {experiments.length === 0 ? (
              <div className="p-8 text-center text-xs text-obs-muted">
                No persisted experiments returned by /api/experiments.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-obs-border text-left text-xs">
                  <thead className="bg-obs-base font-mono text-[11px] uppercase tracking-wider text-obs-muted">
                    <tr>
                      <th className="px-4 py-3">Experiment</th>
                      <th className="px-3 py-3">Regime</th>
                      <th className="px-3 py-3 text-right">Acc</th>
                      <th className="px-3 py-3 text-right">Prec</th>
                      <th className="px-3 py-3 text-right">Rec</th>
                      <th className="px-3 py-3 text-right">F1</th>
                      <th className="px-3 py-3 text-right">ROC-AUC</th>
                      <th className="px-3 py-3 text-right">PR-AUC</th>
                      <th className="px-3 py-3 text-right">Loss</th>
                      <th className="px-3 py-3 text-right">Time</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="tabular divide-y divide-obs-border/70 font-mono">
                    {experiments.map((exp) => (
                      <tr key={exp.id} className="transition-colors hover:bg-obs-elevated/40">
                        <td className="px-4 py-3 font-sans font-semibold text-white">
                          {exp.experiment_name}
                        </td>
                        <td className="px-3 py-3">
                          <RegimeBadge experimentType={exp.experiment_type} />
                        </td>
                        <td className="px-3 py-3 text-right text-white">
                          {formatPct(exp.test_accuracy)}
                        </td>
                        <td className="px-3 py-3 text-right">{formatPct(exp.test_precision)}</td>
                        <td className="px-3 py-3 text-right">{formatPct(exp.test_recall)}</td>
                        <td className="px-3 py-3 text-right font-semibold text-obs-cyan">
                          {formatPct(exp.test_f1)}
                        </td>
                        <td className="px-3 py-3 text-right">{formatPct(exp.test_roc_auc)}</td>
                        <td className="px-3 py-3 text-right">{formatPct(exp.test_pr_auc)}</td>
                        <td className="px-3 py-3 text-right text-obs-muted">
                          {formatNum(exp.test_loss)}
                        </td>
                        <td className="px-3 py-3 text-right text-obs-muted">
                          {formatDuration(exp.training_duration_seconds)}
                        </td>
                        <td className="px-4 py-3 text-right font-sans">
                          <Link
                            to={`/experiments/${exp.id}`}
                            className="font-semibold text-obs-cyan hover:underline"
                          >
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfacePanel>

          {/* Workflow & Honest Privacy Disclosure */}
          <div className="grid gap-6 lg:grid-cols-12">
            <SurfacePanel className="p-5 lg:col-span-7">
              <h2 className="font-display text-base font-bold text-white">
                How Federated Training Works Across Rounds
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {FEDAVG_FLOW_PHASES.map((phase) => (
                  <div
                    key={phase.id}
                    className="rounded border border-obs-border bg-obs-base p-3.5"
                  >
                    <div className="font-mono text-xs font-semibold text-obs-cyan">
                      Step {phase.step} · {phase.title}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-obs-muted">
                      {phase.description}
                    </p>
                  </div>
                ))}
              </div>
            </SurfacePanel>

            <SurfacePanel className="border-obs-warning/30 p-5 lg:col-span-5">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-obs-warning" />
                <div className="space-y-2">
                  <h2 className="font-display text-base font-bold text-white">
                    Privacy Boundaries &amp; Simulation Scope
                  </h2>
                  <p className="text-xs leading-relaxed text-obs-muted">
                    While federated learning avoids transmitting raw Edge-IIoTset traffic records to
                    a central store, ordinary <span className="font-mono text-white">FedAvg</span>{' '}
                    does not guarantee complete privacy: exchanged gradient/parameter updates can
                    still leak statistical information.
                  </p>
                  <div className="flex items-start gap-2 rounded border border-obs-border bg-obs-base p-2.5 text-[11px] text-obs-muted">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-obs-warning" />
                    <span>
                      Differential Privacy, Secure Aggregation, and multi-host distributed execution
                      are not currently implemented; results reflect an isolated five-client Flower
                      simulation on a single machine.
                    </span>
                  </div>
                </div>
              </div>
            </SurfacePanel>
          </div>
        </>
      )}
    </div>
  )
}
