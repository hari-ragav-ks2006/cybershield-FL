import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Radar, X } from 'lucide-react'
import { extractErrorMessage, getExperiments, getModelById, getModels } from '../services/api'
import type { ExperimentSummary, ModelRegistryItem } from '../types/api'
import { formatPct } from '../constants/features'
import {
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  RegimeTag,
  SplitTag,
  StatusTag,
  SwissPanel,
} from '../components/common/SwissUI'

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
      <PageHeader
        folio="04 / MODEL REGISTRY"
        title="Trained Model Artifacts &amp; Availability"
        subtitle="Inspect registered PyTorch MLP checkpoints, training regime metadata, and test evaluation metrics. Internal server paths are withheld."
      />

      {error && <ErrorPanel message={error} onRetry={loadRegistry} />}

      {loading ? (
        <LoadingPanel />
      ) : models.length === 0 ? (
        <SwissPanel className="p-8 text-center text-xs text-[#737373]">
          No trained models registered in the database.
        </SwissPanel>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {models.map((model) => {
              const exp = expMap[model.experiment_id]
              return (
                <SwissPanel key={model.id} className="flex flex-col justify-between p-5">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-[#E5E5E5] pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <RegimeTag experimentType={model.model_type} />
                          {model.is_best && (
                            <span className="border border-[#FF4F00] bg-[#FFF4EE] px-2 py-0.5 text-[11px] font-semibold text-[#FF4F00]">
                              Best Checkpoint
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2 text-base font-bold text-[#171717]">
                          {model.model_name}
                        </h3>
                      </div>
                      <StatusTag state={model.is_available ? 'Connected' : 'Unavailable'} />
                    </div>

                    <dl className="space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <dt className="shrink-0 text-[#737373]">Architecture</dt>
                        <dd className="text-right font-semibold text-[#171717]">
                          {model.architecture}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#737373]">Input Dimension</dt>
                        <dd className="tabular font-semibold text-[#171717]">
                          {model.feature_count} float32 features
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#737373]">Associated Experiment</dt>
                        <dd>
                          <Link
                            to={`/experiments/${model.experiment_id}`}
                            className="font-semibold text-[#171717] underline hover:text-[#FF4F00]"
                          >
                            {exp ? exp.experiment_name : `#${model.experiment_id}`}
                          </Link>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#737373]">Training Status</dt>
                        <dd className="font-semibold text-[#171717]">
                          {exp ? exp.status : 'Unavailable'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#737373]">Registered</dt>
                        <dd className="tabular text-[#737373]">
                          {new Date(model.created_at).toLocaleString()}
                        </dd>
                      </div>
                    </dl>

                    {exp && (
                      <div className="border-t border-[#E5E5E5] pt-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                            Experiment Metrics
                          </span>
                          <SplitTag split="Test Split" />
                        </div>
                        <div className="tabular grid grid-cols-3 gap-2 text-xs">
                          <div className="bg-[#F7F7F8] p-2">
                            <div className="text-[10px] text-[#737373]">Acc</div>
                            <div className="font-bold">{formatPct(exp.test_accuracy)}</div>
                          </div>
                          <div className="bg-[#F7F7F8] p-2">
                            <div className="text-[10px] text-[#737373]">F1</div>
                            <div className="font-bold text-[#FF4F00]">{formatPct(exp.test_f1)}</div>
                          </div>
                          <div className="bg-[#F7F7F8] p-2">
                            <div className="text-[10px] text-[#737373]">ROC-AUC</div>
                            <div className="font-bold">{formatPct(exp.test_roc_auc)}</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3">
                    <button
                      type="button"
                      onClick={() => handleInspect(model.id)}
                      className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#171717] hover:border-[#171717]"
                    >
                      Inspect Metadata
                    </button>
                    <Link
                      to={`/predict?model=${encodeURIComponent(model.model_name)}`}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${
                        model.is_available
                          ? 'bg-[#FF4F00] text-white hover:bg-[#e04500]'
                          : 'pointer-events-none bg-[#E5E5E5] text-[#737373]'
                      }`}
                    >
                      <Radar className="h-3.5 w-3.5" />
                      Test Model
                    </Link>
                  </div>
                </SwissPanel>
              )
            })}
          </div>

          {/* Individual Model Inspection Panel */}
          {inspectedModel && (
            <SwissPanel className="border-[#171717] p-5">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#171717]">
                    Model Registry Record #{inspectedModel.id} — {inspectedModel.model_name}
                  </h3>
                  <p className="text-xs text-[#737373]">
                    Live response from GET /api/models/{inspectedModel.id} (filesystem path omitted)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedModel(null)}
                  className="border border-[#E5E5E5] p-1 text-[#737373] hover:text-[#171717]"
                  aria-label="Close model inspection"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {inspectLoading ? (
                <p className="mt-3 text-xs text-[#737373]">Refreshing model metadata...</p>
              ) : (
                <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-[#737373]">Model Name</div>
                    <div className="mt-0.5 font-bold text-[#171717]">{inspectedModel.model_name}</div>
                  </div>
                  <div>
                    <div className="text-[#737373]">Model Type</div>
                    <div className="mt-0.5 font-semibold text-[#171717]">
                      {inspectedModel.model_type}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#737373]">Architecture</div>
                    <div className="mt-0.5 font-semibold text-[#171717]">
                      {inspectedModel.architecture}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#737373]">Checkpoint Available</div>
                    <div className="mt-0.5 font-semibold text-[#171717]">
                      {inspectedModel.is_available ? 'Yes' : 'No'} (Best:{' '}
                      {inspectedModel.is_best ? 'Yes' : 'No'})
                    </div>
                  </div>
                </div>
              )}
            </SwissPanel>
          )}
        </div>
      )}
    </div>
  )
}
