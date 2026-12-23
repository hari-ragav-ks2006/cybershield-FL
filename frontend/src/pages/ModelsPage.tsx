import { reportRuns } from '../services/reportData'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, Layers, Radar, RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { extractErrorMessage, getExperiments, getModelById, getModels, reportOnly } from '../services/api'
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

function IntegritySummary({ models, recheck }: { models: ModelRegistryItem[]; recheck: () => void }) {
  const verified = models.filter(m => m.integrity_verified === true && m.is_available).length
  const complete = verified === models.length
  const Icon = complete ? ShieldCheck : ShieldAlert
  return (
    <section aria-label="Checkpoint integrity" className="db-panel flex flex-wrap items-center gap-5 p-6">
      <Icon className="h-9 w-9 shrink-0 text-ed-burgundy" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-display text-lg font-bold text-ed-charcoal">Checkpoint integrity</h2>
        <p className="mt-1 text-sm text-ed-ash" role="status">
          <strong className="text-ed-burgundy">{verified} of {models.length} verified</strong>
          {' · '}The server compares each file with its approved SHA-256 fingerprint before every prediction.
        </p>
        {!complete && <p className="mt-2 text-sm font-medium text-ed-burgundy">Unverified checkpoints are excluded. Check the original release files before retrying.</p>}
      </div>
      <button type="button" onClick={recheck} className="db-download">
        <RefreshCw size={15} /> Verify again
      </button>
    </section>
  )
}

function RecordedModels({retry}: {retry:()=>void}) {
  const columns=[48,256,128,64,1]
  const schematic=[6,10,8,6,1].map((count,i)=>Array.from({length:count},(_,j)=>({
    x:24+i*90, y:105+(j-(count-1)/2)*19,
  })))
  return <>
    <section className="db-panel db-archive">
      <div>
        <h2>{reportOnly ? 'Model architecture' : 'Checkpoint service offline'}</h2>
        <p>{reportOnly ? 'This preview includes training results only.' : 'Reconnect to inspect available checkpoints or run predictions.'} The recorded experiments below used the same 48-input neural network with 54,657 parameters.</p>
        {!reportOnly && <button onClick={retry}>Retry connection</button>}
      </div>
      <svg role="img" aria-label="Network layers with 48 inputs, 256, 128 and 64 hidden units and one output" viewBox="0 0 408 232">
        {schematic.map((nodes,i)=><g key={i}>
          {nodes.flatMap((point,j)=>schematic[i+1]?.map((next,k)=><line key={j+'-'+k} x1={point.x} y1={point.y} x2={next.x} y2={next.y} stroke="#b89552" strokeOpacity=".4" strokeWidth=".85"/>))}
          {nodes.map((point,j)=><circle key={j} cx={point.x} cy={point.y} r={i===4?9:5} fill={i===4?'#ea9465':'#4b1120'} stroke="#f6f3ec"/>)}
          <text x={nodes[0].x} y="222" textAnchor="middle">{columns[i]}</text>
        </g>)}
      </svg>
    </section>
    <section className="db-panel db-ledger">
      <div className="db-panelhead"><h2>Recorded training runs</h2></div>
      {reportRuns.map((run,i)=><Link key={run.type} to={'/experiments/'+(i+1)+'?source=report'}>
        {run.name}<span>Best {i===0?'epoch':'round'} {run.best} ↗</span>
      </Link>)}
    </section>
  </>
}

export function ModelsPage() {
  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [expMap, setExpMap] = useState<Record<number, ExperimentSummary>>({})
  const [inspectedModel, setInspectedModel] = useState<ModelRegistryItem | null>(null)
  const [inspectLoading, setInspectLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadRegistry = useCallback(async () => {
    if (reportOnly) return
    setLoading(true)
    setInspectedModel(null)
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
      setModels([])
      setError(err instanceof Error && !("response" in err && err.response) ? "Connect to the model service to see registered checkpoints." : extractErrorMessage(err))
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
        tone="dark"
        eyebrow="Model registry"
        title="Model"
        serifAccent="checkpoints"
        subtitle="Review the best and final checkpoints for each run, then choose an available model for prediction."
      />

      {error && models.length > 0 && <ErrorNotice message={error} onRetry={loadRegistry} />}

      {reportOnly ? <RecordedModels retry={loadRegistry}/> : loading ? (
        <LoadingSkeleton />
      ) : error && !models.length ? <RecordedModels retry={loadRegistry}/> : models.length === 0 ? (
        <SurfacePanel tone="dark" className="p-8 text-center text-xs text-ed-silverDim">
          No trained models registered in the database.
        </SurfacePanel>
      ) : (
        <div className="space-y-6">
          <IntegritySummary models={models} recheck={loadRegistry} />
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {models.map((model) => {
              const exp = expMap[model.experiment_id]
              const verified = model.is_available && model.integrity_verified === true
              const isDarkFeatured = model.is_best
              return (
                <SurfacePanel
                  key={model.id}
                  tone={isDarkFeatured ? 'burgundy' : 'light'}
                  className="flex flex-col justify-between p-6"
                >
                  <div className="space-y-4">
                    <div
                      className={`flex items-start justify-between gap-2 border-b pb-3.5 ${
                        isDarkFeatured ? 'border-white/15' : 'border-ed-hairline'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <RegimeBadge experimentType={model.model_type} />
                          {model.is_best && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-ed-orange px-2.5 py-0.5 font-mono text-[10px] font-bold text-ed-obsidian">
                              <Award className="h-3 w-3" />
                              Best Checkpoint
                            </span>
                          )}
                        </div>
                        <h2
                          className={`mt-2.5 font-mono text-base font-bold ${
                            isDarkFeatured ? 'text-ed-paper' : 'text-ed-charcoal'
                          }`}
                        >
                          {model.model_name}
                        </h2>
                      </div>
                      <StatusPill
                        state={verified ? 'Connected' : 'Unavailable'}
                        dark={isDarkFeatured}
                      />
                    </div>

                    <dl className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <dt>SHA-256</dt>
                        <dd className="font-bold">{verified ? 'Verified' : 'Unverified'}</dd>
                      </div>
                      <div className="flex items-start justify-between gap-3">
                        <dt className={isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'}>
                          Architecture
                        </dt>
                        <dd
                          className={`break-all text-right font-mono ${
                            isDarkFeatured ? 'text-ed-paper' : 'text-ed-charcoal'
                          }`}
                        >
                          {model.architecture}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className={isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'}>
                          Input Features
                        </dt>
                        <dd
                          className={`tabular font-mono font-bold ${
                            isDarkFeatured ? 'text-ed-amber' : 'text-ed-burgundy'
                          }`}
                        >
                          {model.feature_count} float32
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className={isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'}>
                          Experiment
                        </dt>
                        <dd>
                          <Link
                            to={`/experiments/${model.experiment_id}`}
                            className={`font-mono font-bold underline ${
                              isDarkFeatured
                                ? 'text-ed-paper hover:text-ed-amber'
                                : 'text-ed-charcoal hover:text-ed-burgundy'
                            }`}
                          >
                            {exp ? exp.experiment_name : `#${model.experiment_id}`}
                          </Link>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className={isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'}>
                          Training Status
                        </dt>
                        <dd
                          className={`font-mono ${
                            isDarkFeatured ? 'text-ed-paper' : 'text-ed-charcoal'
                          }`}
                        >
                          {exp ? exp.status : 'Unavailable'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className={isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'}>
                          Registered
                        </dt>
                        <dd
                          className={`tabular font-mono ${
                            isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'
                          }`}
                        >
                          {new Date(model.created_at).toLocaleString()}
                        </dd>
                      </div>
                    </dl>

                    {exp && (
                      <div
                        className={`border-t pt-3.5 ${
                          isDarkFeatured ? 'border-white/15' : 'border-ed-hairline'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span
                            className={`font-mono text-[10px] uppercase tracking-wider ${
                              isDarkFeatured ? 'text-ed-rosewash/80' : 'text-ed-ash'
                            }`}
                          >
                            Associated Run Performance
                          </span>
                          <SplitBadge split="Test Split" dark={isDarkFeatured} />
                        </div>
                        <div className="tabular grid grid-cols-3 gap-2 font-mono text-xs">
                          <div
                            className={`rounded-xl border p-2.5 ${
                              isDarkFeatured
                                ? 'border-white/15 bg-ed-obsidian/55'
                                : 'border-ed-hairline bg-ed-alabaster'
                            }`}
                          >
                            <div
                              className={`text-[10px] ${
                                isDarkFeatured ? 'text-ed-silverDim' : 'text-ed-ash'
                              }`}
                            >
                              Acc
                            </div>
                            <div
                              className={`font-bold ${
                                isDarkFeatured ? 'text-ed-paper' : 'text-ed-charcoal'
                              }`}
                            >
                              {formatPct(exp.test_accuracy)}
                            </div>
                          </div>
                          <div
                            className={`rounded-xl border p-2.5 ${
                              isDarkFeatured
                                ? 'border-white/15 bg-ed-obsidian/55'
                                : 'border-ed-hairline bg-ed-alabaster'
                            }`}
                          >
                            <div
                              className={`text-[10px] ${
                                isDarkFeatured ? 'text-ed-silverDim' : 'text-ed-ash'
                              }`}
                            >
                              F1
                            </div>
                            <div
                              className={`font-bold ${
                                isDarkFeatured ? 'text-ed-amber' : 'text-ed-burgundy'
                              }`}
                            >
                              {formatPct(exp.test_f1)}
                            </div>
                          </div>
                          <div
                            className={`rounded-xl border p-2.5 ${
                              isDarkFeatured
                                ? 'border-white/15 bg-ed-obsidian/55'
                                : 'border-ed-hairline bg-ed-alabaster'
                            }`}
                          >
                            <div
                              className={`text-[10px] ${
                                isDarkFeatured ? 'text-ed-silverDim' : 'text-ed-ash'
                              }`}
                            >
                              ROC-AUC
                            </div>
                            <div
                              className={`font-bold ${
                                isDarkFeatured ? 'text-ed-paper' : 'text-ed-charcoal'
                              }`}
                            >
                              {formatPct(exp.test_roc_auc)}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div
                    className={`mt-5 flex items-center justify-between gap-2 border-t pt-4 ${
                      isDarkFeatured ? 'border-white/15' : 'border-ed-hairline'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleInspect(model.id)}
                      className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                        isDarkFeatured
                          ? 'border-white/25 bg-ed-obsidian/45 text-ed-paper hover:border-ed-amber'
                          : 'border-ed-hairline bg-ed-alabaster text-ed-charcoal hover:border-ed-burgundy'
                      }`}
                    >
                      Inspect Metadata
                    </button>
                    {verified ? <Link
                      to={`/predict?model=${encodeURIComponent(model.model_name)}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                        model.is_available
                          ? isDarkFeatured
                            ? 'bg-ed-orange text-ed-obsidian hover:bg-ed-amber'
                            : 'bg-ed-burgundy text-ed-paper hover:bg-ed-claret'
                          : 'pointer-events-none bg-ed-parchment text-ed-ash'
                      }`}
                    >
                      <Radar className="h-3.5 w-3.5" />
                      Run Prediction
                    </Link> : <span className="text-xs font-bold">Prediction blocked</span>}
                  </div>
                </SurfacePanel>
              )
            })}
          </div>

          {inspectedModel && (
            <SurfacePanel tone="dark" className="border-ed-amber/50 p-6">
              <div className="flex items-center justify-between border-b border-ed-darkBorder pb-3">
                <div className="flex items-center gap-2.5">
                  <Layers className="h-4 w-4 text-ed-amber" />
                  <div>
                    <h3 className="font-display text-base font-bold text-ed-alabaster">
                      Registry Record #{inspectedModel.id} — {inspectedModel.model_name}
                    </h3>
                    <p className="font-mono text-[11px] text-ed-silverDim">
                      GET /api/models/{inspectedModel.id} · checkpoint_path intentionally omitted
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedModel(null)}
                  className="rounded-full border border-ed-darkBorder p-1.5 text-ed-silverDim transition hover:border-ed-amber hover:text-ed-amber"
                  aria-label="Close model metadata drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {inspectLoading ? (
                <p className="mt-3 text-xs text-ed-silverDim">Refreshing metadata...</p>
              ) : (
                <div className="mt-4 grid gap-4 font-mono text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="font-sans text-ed-silverDim">Model Identifier</div>
                    <div className="mt-1 font-bold text-ed-alabaster">
                      {inspectedModel.model_name}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-ed-silverDim">Experiment Type</div>
                    <div className="mt-1 text-ed-alabaster">{inspectedModel.model_type}</div>
                  </div>
                  <div>
                    <div className="font-sans text-ed-silverDim">Architecture</div>
                    <div className="mt-1 text-ed-alabaster">{inspectedModel.architecture}</div>
                  </div>
                  <div>
                    <div className="font-sans text-ed-silverDim">Availability / Best</div>
                    <div className="mt-1 font-bold text-ed-amber">
                      {inspectedModel.is_available && inspectedModel.integrity_verified ? 'Verified' : 'Unverified'} · Best:{' '}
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
