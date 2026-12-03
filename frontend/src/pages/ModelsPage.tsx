import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Layers, Radar, Star, XCircle } from 'lucide-react'
import { extractErrorMessage, getModels } from '../services/api'
import type { ModelRegistryItem } from '../types/api'
import { formatTypeLabel } from '../constants/features'
import { Badge, Card, ErrorBanner, LoadingState, PageHeader, typeBadgeVariant } from '../components/ui'

export function ModelsPage() {
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getModels()
      setModels(res.items)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Model Registry"
        subtitle="Inspect registered Centralized and Federated MLP models, expected input dimensions, and inference availability."
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : models.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-400">
          No trained models registered in the database.
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {models.map((model) => (
            <Card key={model.id} className="flex flex-col justify-between p-5">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={typeBadgeVariant(model.model_type)}>
                        {formatTypeLabel(model.model_type)}
                      </Badge>
                      {model.is_best && (
                        <Badge variant="cyan">
                          <Star className="h-3 w-3" /> Best
                        </Badge>
                      )}
                    </div>
                    <h3 className="mt-2 font-mono text-base font-bold text-white">
                      {model.model_name}
                    </h3>
                  </div>
                  <div className="rounded-lg border border-edge bg-obsidian p-2 text-cyan-400">
                    <Layers className="h-4 w-4" />
                  </div>
                </div>

                <dl className="space-y-2 rounded-lg border border-edge/80 bg-obsidian/60 p-3 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <dt className="shrink-0 text-slate-400">Architecture</dt>
                    <dd className="break-all text-right font-mono text-slate-200">{model.architecture}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Feature Count</dt>
                    <dd className="font-mono text-cyan-300">{model.feature_count} float32</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Experiment ID</dt>
                    <dd>
                      <Link
                        to={`/experiments/${model.experiment_id}`}
                        className="font-mono text-cyan-400 hover:underline"
                      >
                        #{model.experiment_id}
                      </Link>
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Checkpoint Availability</dt>
                    <dd className="flex items-center gap-1 font-semibold">
                      {model.is_available ? (
                        <span className="flex items-center gap-1 text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-rose-300">
                          <XCircle className="h-3.5 w-3.5" /> Missing
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-edge/70 pt-3">
                <span className="text-[11px] text-slate-500">
                  Registered {new Date(model.created_at).toLocaleDateString()}
                </span>
                <Link
                  to={`/predict?model=${encodeURIComponent(model.model_name)}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    model.is_available
                      ? 'bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                      : 'pointer-events-none bg-slate-800 text-slate-500'
                  }`}
                >
                  <Radar className="h-3.5 w-3.5" />
                  Run Inference
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
