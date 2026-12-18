import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, Layers, Radar, X } from 'lucide-react'
import { extractErrorMessage, getExperiments, getModelById, getModels } from '../services/api'
import type { ExperimentSummary, ModelRegistryItem } from '../types/api'
import { formatPct } from '../constants/features'
import {
  ErrorNotice,
  LoadingSkeleton,
  PageHeroHeader,
  RegimeBadge,
  SplitBadge,
  StatusPill,
  SurfacePanel,
} from '../components/common/ObservatoryUI'

export function ModelsPage() {
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [expMap, setExpMap] = useState<Record<number, ExperimentSummary>>({})
  const [inspectedModel, setInspectedModel] = useState<ModelRegistryItem | null>(null)
  const [inspectLoading, setInspectLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadRegistry = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [modRes, expRes] = await Promise.all([getModels(), getExperiments({ limit: 50 })])
      setModels(modRes.items)
      const map: Record<number, ExperimentSummary> = {}
      for (const e of expRes.items) {
        map[e.id] = e
      }
      setExpMap(map)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadRegistry()
  }, [loadRegistry])

  const handleInspect = async (modelId: number) => {
    setInspectLoading(true)
    try {
      const item = await getModelById(modelId)
      setInspectedModel(item)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setInspectLoading(false)
    }
  }

  return (
    <div className="space-y-8">
      <PageHeroHeader
        eyebrow="04 · Model Registry"
        title="Trained Intrusion"
        serifAccent="Checkpoints"
        subtitle="Inspect registered Centralized and Federated PyTorch MLP checkpoints, training regime metadata, and test evaluation metrics. Internal server paths are never exposed."
      />

      {error && <ErrorNotice message={error} onRetry={loadRegistry} />}

      {loading ? (
        <LoadingSkeleton />
      ) : models.length === 0 ? (
        <SurfacePanel className="p-8 text-center text-xs text-ed-ash">
          No trained models registered in the database.
        </SurfacePanel>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {models.map((model) => {
              const exp = expMap[model.experiment_id]
              return (
                <SurfacePanel key={model.id} className="flex flex-col justify-between p-6">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-ed-hairline pb-3.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <RegimeBadge experimentType={model.model_type} />
                          {model.is_best && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-ed-burgundy px-2.5 py-0.5 font-mono text-[10px] font-bold text-ed-paper">
                              <Award className="h-3 w-3 text-ed-amber" />
                              Best Checkpoint
                            </span>
                          )}
                        </div>
                        <h2 className="mt-2.5 font-mono text-base font-bold text-ed-charcoal">
                          {model.model_name}
                        </h2>
                      </div>
                      <StatusPill state={model.is_available ? 'Connected' : 'Unavailable'} />
                    </div>

                    <dl className="space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <dt className="shrink-0 text-ed-ash">Architecture</dt>
                        <dd className="break-all text-right font-mono text-ed-charcoal">
                          {model.architecture}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-ed-ash">Input Features</dt>
                        <dd className="tabular font-mono font-bold text-ed-burgundy">
                          {model.feature_count} float32
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-ed-ash">Experiment</dt>
                        <dd>
                          <Link
                            to={`/experiments/${model.experiment_id}`}
                            className="font-mono font-bold text-ed-charcoal underline hover:text-ed-burgundy"
                          >
                            {exp ? exp.experiment_name : `#${model.experiment_id}`}
                          </Link>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-ed-ash">Training Status</dt>
                        <dd className="font-mono text-ed-charcoal">
                          {exp ? exp.status : 'Unavailable'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-ed-ash">Registered</dt>
                        <dd className="tabular font-mono text-ed-ash">
                          {new Date(model.created_at).toLocaleString()}
                        </dd>
                      </div>
                    </dl>

                    {exp && (
                      <div className="border-t border-ed-hairline pt-3.5">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-ed-ash">
                            Associated Run Performance
                          </span>
                          <SplitBadge split="Test Split" />
                        </div>
                        <div className="tabular grid grid-cols-3 gap-2 font-mono text-xs">
                          <div className="rounded-xl border border-ed-hairline bg-ed-alabaster p-2.5">
                            <div className="text-[10px] text-ed-ash">Acc</div>
                            <div className="font-bold text-ed-charcoal">
                              {formatPct(exp.test_accuracy)}
                            </div>
                          </div>
                          <div className="rounded-xl border border-ed-hairline bg-ed-alabaster p-2.5">
                            <div className="text-[10px] text-ed-ash">F1</div>
                            <div className="font-bold text-ed-burgundy">
                              {formatPct(exp.test_f1)}
                            </div>
                          </div>
                          <div className="rounded-xl border border-ed-hairline bg-ed-alabaster p-2.5">
                            <div className="text-[10px] text-ed-ash">ROC-AUC</div>
                            <div className="font-bold text-ed-charcoal">
                              {formatPct(exp.test_roc_auc)}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-ed-hairline pt-4">
                    <button
                      type="button"
                      onClick={() => handleInspect(model.id)}
                      className="rounded-full border border-ed-hairline bg-ed-alabaster px-4 py-1.5 text-xs font-semibold text-ed-charcoal transition hover:border-ed-burgundy"
                    >
                      Inspect Metadata
                    </button>
                    <Link
                      to={`/predict?model=${encodeURIComponent(model.model_name)}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                        model.is_available
                          ? 'bg-ed-burgundy text-ed-paper hover:bg-ed-claret'
                          : 'pointer-events-none bg-ed-parchment text-ed-ash'
                      }`}
                    >
                      <Radar className="h-3.5 w-3.5" />
                      Run Prediction
                    </Link>
                  </div>
                </SurfacePanel>
              )
            })}
          </div>

          {inspectedModel && (
            <SurfacePanel className="border-ed-burgundy/40 p-6">
              <div className="flex items-center justify-between border-b border-ed-hairline pb-3">
                <div className="flex items-center gap-2.5">
                  <Layers className="h-4 w-4 text-ed-burgundy" />
                  <div>
                    <h3 className="font-display text-base font-bold text-ed-charcoal">
                      Registry Record #{inspectedModel.id} — {inspectedModel.model_name}
                    </h3>
                    <p className="font-mono text-[11px] text-ed-ash">
                      GET /api/models/{inspectedModel.id} · checkpoint_path intentionally omitted
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedModel(null)}
                  className="rounded-full border border-ed-hairline p-1.5 text-ed-ash transition hover:border-ed-burgundy hover:text-ed-burgundy"
                  aria-label="Close model metadata drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {inspectLoading ? (
                <p className="mt-3 text-xs text-ed-ash">Refreshing metadata...</p>
              ) : (
                <div className="mt-4 grid gap-4 font-mono text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="font-sans text-ed-ash">Model Identifier</div>
                    <div className="mt-1 font-bold text-ed-charcoal">{inspectedModel.model_name}</div>
                  </div>
                  <div>
                    <div className="font-sans text-ed-ash">Experiment Type</div>
                    <div className="mt-1 text-ed-charcoal">{inspectedModel.model_type}</div>
                  </div>
                  <div>
                    <div className="font-sans text-ed-ash">Architecture</div>
                    <div className="mt-1 text-ed-charcoal">{inspectedModel.architecture}</div>
                  </div>
                  <div>
                    <div className="font-sans text-ed-ash">Availability / Best</div>
                    <div className="mt-1 font-bold text-ed-burgundy">
                      {inspectedModel.is_available ? 'Ready' : 'Missing'} · Best:{' '}
                      {inspectedModel.is_best ? 'Yes' : 'No'}
                    </div>
                  </div>
                </div>
              )}
            </SurfacePanel>
          )}
        </div>
      )}
    </div>
  )
}
