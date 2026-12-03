import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Database,
  Layers,
  Lock,
  Network,
  Radar,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import {
  extractErrorMessage,
  getDatabaseHealth,
  getExperiments,
  getHealth,
  getModels,
} from '../services/api'
import type {
  DatabaseHealthResponse,
  ExperimentSummary,
  HealthResponse,
  ModelRegistryItem,
} from '../types/api'
import { formatDuration, formatPct, formatTypeLabel, isFederatedType } from '../constants/features'
import { Badge, Card, ErrorBanner, LoadingState, PageHeader, typeBadgeVariant } from '../components/ui'

export function OverviewPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [dbHealth, setDbHealth] = useState<DatabaseHealthResponse | null>(null)
  const [experiments, setExperiments] = useState<ExperimentSummary[]>([])
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [h, db, expRes, modRes] = await Promise.all([
        getHealth(),
        getDatabaseHealth(),
        getExperiments({ limit: 50 }),
        getModels(),
      ])
      setHealth(h)
      setDbHealth(db)
      setExperiments(expRes.items)
      setModels(modRes.items)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const bestF1Experiment = experiments.reduce<ExperimentSummary | null>((best, curr) => {
    if (curr.test_f1 === null) return best
    if (!best || (best.test_f1 ?? -1) < curr.test_f1) return curr
    return best
  }, null)

  const availableModelsCount = models.filter((m) => m.is_available).length
  const federatedCount = experiments.filter(
    (e) => e.total_clients > 1 || isFederatedType(e.experiment_type)
  ).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Overview"
        subtitle="Privacy-preserving collaborative network intrusion detection powered by PyTorch MLP & Flower FedAvg on Edge-IIoTset."
        action={
          <Link
            to="/predict"
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
          >
            <Radar className="h-4 w-4" />
            Launch Intrusion Detector
          </Link>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          {/* Hero Architecture Banner */}
          <Card className="relative overflow-hidden border-cyan-500/30 bg-gradient-to-br from-panel via-surface/90 to-obsidian p-6">
            <div className="grid gap-6 lg:grid-cols-3 lg:items-center">
              <div className="space-y-3 lg:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="cyan">Edge-IIoTset • 48 Features</Badge>
                  <Badge variant="emerald">Flower FedAvg • 5 Clients</Badge>
                  <Badge variant="neutral">PyTorch MLP (48→256→128→64→1)</Badge>
                </div>
                <h2 className="text-xl font-bold text-white">
                  Collaborative Intrusion Detection Without Sharing Raw Packet Traffic
                </h2>
                <p className="text-sm leading-relaxed text-slate-300">
                  Each participating organization trains locally on its own network telemetry partitions
                  and shares only model weight updates with the aggregation server. Compare centralized
                  training against IID and heterogeneous Non-IID federated simulations, inspect round
                  convergence, and run real-time 48-feature inference.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-edge bg-obsidian/70 p-4 text-xs">
                <div className="space-y-1">
                  <div className="text-slate-400">API Service</div>
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    {health?.status === 'ok' ? 'Healthy' : 'Degraded'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">v{health?.version ?? '—'}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-slate-400">Database Layer</div>
                  <div
                    className={`flex items-center gap-1.5 font-semibold ${
                      dbHealth?.connected ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    <Database className="h-4 w-4" />
                    {dbHealth?.connected ? 'Connected' : 'Unavailable'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {dbHealth?.dialect ?? 'unknown'} ({health?.environment ?? 'dev'})
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* KPI Grid */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider">Experiments Logged</span>
                <Activity className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 text-3xl font-bold text-white">{experiments.length}</div>
              <p className="mt-1 text-xs text-slate-400">
                {federatedCount} federated • {experiments.length - federatedCount} centralized
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider">Top Test F1 Score</span>
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-3xl font-bold text-emerald-300">
                {formatPct(bestF1Experiment?.test_f1)}
              </div>
              <p className="mt-1 truncate text-xs text-slate-400">
                {bestF1Experiment
                  ? `${formatTypeLabel(bestF1Experiment.experiment_type)} (${bestF1Experiment.algorithm})`
                  : 'No completed experiments'}
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider">Registered Models</span>
                <Layers className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 text-3xl font-bold text-white">
                {availableModelsCount}
                <span className="text-base font-normal text-slate-500"> / {models.length}</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">Available checkpoints for live scoring</p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider">Privacy Guarantee</span>
                <Lock className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 text-3xl font-bold text-white">5 Clients</div>
              <p className="mt-1 text-xs text-slate-400">
                Raw packets stay local; only weight tensors aggregate
              </p>
            </Card>
          </div>

          {/* Persisted Experiments Snapshot */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Experiment Runs</h3>
              <Link
                to="/compare"
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
              >
                Full Benchmark Comparison <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {experiments.length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-400">
                No experiments have been imported into the database yet.
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-3">
                {experiments.map((exp) => (
                  <Card
                    key={exp.id}
                    className="flex flex-col justify-between p-5 transition hover:border-cyan-500/40"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Badge variant={typeBadgeVariant(exp.experiment_type)}>
                            {formatTypeLabel(exp.experiment_type)}
                          </Badge>
                          <h4 className="mt-2 text-base font-bold text-white">{exp.experiment_name}</h4>
                          <p className="text-xs text-slate-400">
                            {exp.algorithm} • {exp.total_clients} client{exp.total_clients === 1 ? '' : 's'} •{' '}
                            {exp.total_rounds} round{exp.total_rounds === 1 ? '' : 's'}
                          </p>
                        </div>
                        <Badge variant={exp.status === 'completed' ? 'emerald' : 'amber'}>
                          {exp.status}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-edge/80 bg-obsidian/60 p-3 text-xs">
                        <div>
                          <div className="text-slate-400">Accuracy</div>
                          <div className="font-mono text-sm font-semibold text-white">
                            {formatPct(exp.test_accuracy)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">F1 Score</div>
                          <div className="font-mono text-sm font-semibold text-cyan-300">
                            {formatPct(exp.test_f1)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">ROC-AUC</div>
                          <div className="font-mono text-sm font-semibold text-white">
                            {formatPct(exp.test_roc_auc)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">PR-AUC</div>
                          <div className="font-mono text-sm font-semibold text-white">
                            {formatPct(exp.test_pr_auc)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-edge/70 pt-3 text-xs text-slate-400">
                      <span>Duration: {formatDuration(exp.training_duration_seconds)}</span>
                      <Link
                        to={`/experiments/${exp.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-cyan-400 hover:text-cyan-300"
                      >
                        Inspect Rounds <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Quick Workflows */}
          <div className="grid gap-4 md:grid-cols-3">
            <Link to="/compare" className="group">
              <Card className="h-full p-5 transition group-hover:border-cyan-500/40">
                <div className="flex items-center gap-2 text-cyan-300">
                  <ShieldCheck className="h-5 w-5" />
                  <h3 className="font-semibold text-white">Centralized vs Federated</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Compare Accuracy, Precision, Recall, F1, ROC-AUC, PR-AUC, deltas, and 2x2 confusion
                  matrices across Centralized, IID, and Non-IID runs.
                </p>
              </Card>
            </Link>
            <Link to="/clients" className="group">
              <Card className="h-full p-5 transition group-hover:border-cyan-500/40">
                <div className="flex items-center gap-2 text-emerald-300">
                  <Network className="h-5 w-5" />
                  <h3 className="font-semibold text-white">Client Heterogeneity</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Inspect how balanced IID partitions differ from Non-IID label-skewed organizations in
                  sample counts, benign/malicious ratios, and FedAvg weights.
                </p>
              </Card>
            </Link>
            <Link to="/predict" className="group">
              <Card className="h-full p-5 transition group-hover:border-cyan-500/40">
                <div className="flex items-center gap-2 text-amber-300">
                  <ShieldAlert className="h-5 w-5" />
                  <h3 className="font-semibold text-white">Real-Time Inference</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Evaluate preprocessed 48-feature vectors with any available trained model and tune the
                  classification probability threshold interactively.
                </p>
              </Card>
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
