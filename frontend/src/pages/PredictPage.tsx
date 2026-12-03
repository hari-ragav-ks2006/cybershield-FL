import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Info, Radar, RotateCcw, ShieldAlert } from 'lucide-react'
import { extractErrorMessage, getModels, runPrediction } from '../services/api'
import type { ModelRegistryItem, PredictResponse } from '../types/api'
import {
  FEATURE_NAMES,
  SAMPLE_HTTP_GET_SCALED_48,
  SAMPLE_SYN_BURST_SCALED_48,
  ZERO_VECTOR_48,
  formatPct,
  formatTypeLabel,
} from '../constants/features'
import { Badge, Card, ErrorBanner, LoadingState, PageHeader } from '../components/ui'

function parseFeatureVectorText(raw: string): { values: number[] | null; error: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { values: null, error: 'Feature vector cannot be empty; provide exactly 48 finite numbers.' }
  }

  let parsedItems: unknown[]
  try {
    if (trimmed.startsWith('[')) {
      const jsonVal = JSON.parse(trimmed)
      if (!Array.isArray(jsonVal)) {
        return { values: null, error: 'JSON input must be an array of 48 numbers.' }
      }
      parsedItems = jsonVal
    } else {
      parsedItems = trimmed
        .split(/[\s,;]+/)
        .filter((part) => part.length > 0)
        .map((part) => Number(part))
    }
  } catch {
    return { values: null, error: 'Invalid syntax. Paste a JSON array or comma-separated numbers.' }
  }

  if (parsedItems.length !== 48) {
    return {
      values: null,
      error: `Expected exactly 48 features, received ${parsedItems.length}.`,
    }
  }

  const nums: number[] = []
  for (let i = 0; i < parsedItems.length; i += 1) {
    const val = parsedItems[i]
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return {
        values: null,
        error: `Feature #${i} (${FEATURE_NAMES[i]}) is not a finite number.`,
      }
    }
    nums.push(val)
  }

  return { values: nums, error: null }
}

export function PredictPage() {
  const [searchParams] = useSearchParams()
  const requestedModel = searchParams.get('model')

  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [threshold, setThreshold] = useState<number>(0.5)
  const [vectorText, setVectorText] = useState<string>(ZERO_VECTOR_48.join(', '))
  const [gridExpanded, setGridExpanded] = useState<boolean>(false)

  const [loadingModels, setLoadingModels] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [result, setResult] = useState<PredictResponse | null>(null)

  const loadModels = useCallback(async () => {
    setLoadingModels(true)
    setApiError(null)
    try {
      const res = await getModels()
      const available = res.items.filter((m) => m.is_available)
      setModels(res.items)
      if (requestedModel && available.some((m) => m.model_name === requestedModel)) {
        setSelectedModel(requestedModel)
      } else {
        const best = available.find((m) => m.is_best) ?? available[0]
        setSelectedModel(best?.model_name ?? '')
      }
    } catch (err) {
      setApiError(extractErrorMessage(err))
    } finally {
      setLoadingModels(false)
    }
  }, [requestedModel])

  useEffect(() => {
    loadModels()
  }, [loadModels])

  const parsed = useMemo(() => parseFeatureVectorText(vectorText), [vectorText])

  const handleGridCellChange = (index: number, rawVal: string) => {
    const base = parsed.values ? [...parsed.values] : [...ZERO_VECTOR_48]
    const num = Number(rawVal)
    base[index] = Number.isFinite(num) ? num : 0
    setVectorText(base.join(', '))
    setValidationError(null)
  }

  const applyPreset = (preset: number[]) => {
    setVectorText(preset.join(', '))
    setValidationError(null)
    setApiError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setApiError(null)
    setValidationError(null)

    if (parsed.error || !parsed.values) {
      setValidationError(parsed.error ?? 'Invalid 48-feature vector.')
      return
    }
    if (threshold < 0 || threshold > 1 || !Number.isFinite(threshold)) {
      setValidationError('Threshold must be a finite number between 0.0 and 1.0.')
      return
    }

    setSubmitting(true)
    try {
      const res = await runPrediction({
        features: parsed.values,
        model_name: selectedModel || null,
        threshold,
      })
      setResult(res)
    } catch (err) {
      setApiError(extractErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Intrusion Detection Inference"
        subtitle="Score 48-dimensional preprocessed Edge-IIoTset traffic vectors with trained Centralized or Federated models."
      />

      {/* Explicit Preprocessed Input Requirement Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-4 text-xs text-cyan-100">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400" />
        <div className="space-y-1">
          <p className="font-semibold">Preprocessed 48-Feature Contract Required</p>
          <p className="text-cyan-100/80">
            <code>POST /api/predict</code> strictly expects{' '}
            <strong>48 preprocessed float32 values</strong> (32 standardized numerical features + 16
            one-hot protocol/categorical flags). Raw unscaled CSV rows or PCAP files are not accepted.
          </p>
        </div>
      </div>

      {apiError && <ErrorBanner message={apiError} onRetry={loadModels} />}

      {loadingModels ? (
        <LoadingState label="Loading registered models..." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="model-select" className="block text-xs font-semibold text-slate-300">
                    Trained Model
                  </label>
                  <select
                    id="model-select"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-edge bg-obsidian px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {models
                      .filter((m) => m.is_available)
                      .map((m) => (
                        <option key={m.id} value={m.model_name}>
                          {m.model_name} ({formatTypeLabel(m.model_type)}
                          {m.is_best ? ' ★' : ''})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="threshold-input" className="block text-xs font-semibold text-slate-300">
                    Decision Threshold: <span className="font-mono text-cyan-300">{threshold.toFixed(2)}</span>
                  </label>
                  <input
                    id="threshold-input"
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="mt-3 w-full accent-cyan-400"
                  />
                </div>
              </div>

              {/* Presets */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Presets:</span>
                <button
                  type="button"
                  onClick={() => applyPreset(ZERO_VECTOR_48)}
                  className="rounded-lg border border-edge bg-surface px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50"
                >
                  Zero Vector (48)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset(SAMPLE_HTTP_GET_SCALED_48)}
                  className="rounded-lg border border-edge bg-surface px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50"
                >
                  Scaled HTTP GET Sample
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset(SAMPLE_SYN_BURST_SCALED_48)}
                  className="rounded-lg border border-edge bg-surface px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50"
                >
                  Scaled TCP SYN Burst
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVectorText('0, 0, 0')
                    setValidationError(null)
                  }}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-500/20"
                >
                  Test Invalid (3 features)
                </button>
              </div>

              {/* Feature Textarea */}
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="feature-vector" className="text-xs font-semibold text-slate-300">
                    48 Preprocessed Float32 Features (Comma / JSON Array)
                  </label>
                  <button
                    type="button"
                    onClick={() => setGridExpanded((g) => !g)}
                    className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                  >
                    {gridExpanded ? 'Hide 48-Slot Editor' : 'Open 48-Slot Named Editor'}
                  </button>
                </div>
                <textarea
                  id="feature-vector"
                  rows={4}
                  value={vectorText}
                  onChange={(e) => {
                    setVectorText(e.target.value)
                    setValidationError(null)
                  }}
                  placeholder="Enter 48 comma-separated numbers or a JSON array of 48 floats..."
                  className="mt-1.5 w-full rounded-lg border border-edge bg-obsidian p-3 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span className={parsed.error ? 'text-amber-300' : 'text-emerald-300'}>
                    {parsed.error ? parsed.error : 'Valid vector: 48/48 finite float values'}
                  </span>
                </div>
              </div>

              {gridExpanded && (
                <div className="max-h-72 overflow-y-auto rounded-lg border border-edge bg-obsidian/70 p-3">
                  <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                    {FEATURE_NAMES.map((fname, idx) => (
                      <div key={fname} className="space-y-1">
                        <label
                          htmlFor={`feat-${idx}`}
                          className="block truncate font-mono text-[10px] text-slate-400"
                          title={fname}
                        >
                          [{idx}] {fname}
                        </label>
                        <input
                          id={`feat-${idx}`}
                          type="number"
                          step="any"
                          value={parsed.values ? parsed.values[idx] : 0}
                          onChange={(e) => handleGridCellChange(idx, e.target.value)}
                          className="w-full rounded border border-edge bg-panel px-2 py-1 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {validationError && validationError !== parsed.error && (
                <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{validationError}</span>
                </div>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting || !selectedModel}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Radar className="h-4 w-4" />
                  {submitting ? 'Scoring Vector...' : 'Run Intrusion Prediction'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset(ZERO_VECTOR_48)
                    setResult(null)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </form>
          </Card>

          {/* Prediction Result Card */}
          <Card className="flex flex-col justify-between p-5">
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-white">Classification Result</h3>
              {result ? (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl border p-4 text-center ${
                      result.predicted_class === 1
                        ? 'border-rose-500/50 bg-rose-500/10'
                        : 'border-emerald-500/50 bg-emerald-500/10'
                    }`}
                  >
                    <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-obsidian/80">
                      {result.predicted_class === 1 ? (
                        <ShieldAlert className="h-5 w-5 text-rose-400" />
                      ) : (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      )}
                    </div>
                    <div
                      className={`text-2xl font-bold ${
                        result.predicted_class === 1 ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {result.classification_label}
                    </div>
                    <div className="mt-1 font-mono text-xs text-slate-300">
                      Malicious Probability: {formatPct(result.malicious_probability)}
                    </div>
                  </div>

                  {/* Probability bar */}
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-400">
                      <span>Threat Score</span>
                      <span className="font-mono text-white">
                        {result.malicious_probability.toFixed(6)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-obsidian">
                      <div
                        className={`h-full transition-all ${
                          result.predicted_class === 1 ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(0, result.malicious_probability * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <dl className="space-y-2 rounded-lg border border-edge bg-obsidian/70 p-3 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Model</dt>
                      <dd className="font-mono text-cyan-300">{result.model_name}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Regime</dt>
                      <dd>
                        <Badge variant="neutral">{formatTypeLabel(result.model_type)}</Badge>
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Threshold Used</dt>
                      <dd className="font-mono text-white">{result.threshold_used.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Features Scored</dt>
                      <dd className="font-mono text-white">{result.feature_count}</dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-edge bg-obsidian/40 p-6 text-center text-xs text-slate-400">
                  Submit a valid 48-feature vector to inspect the model&apos;s classification output and
                  probability score.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
