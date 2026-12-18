import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Radar,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react'
import { extractErrorMessage, getModels, runPrediction } from '../services/api'
import type { ModelRegistryItem, PredictResponse } from '../types/api'
import {
  FEATURE_GROUPS,
  FEATURE_NAMES,
  SAMPLE_HTTP_GET_SCALED_48,
  SAMPLE_SYN_BURST_SCALED_48,
  ZERO_VECTOR_48,
  formatPct,
  formatTypeLabel,
} from '../constants/features'
import {
  ErrorNotice,
  LoadingSkeleton,
  PageHeroHeader,
  RegimeBadge,
  SurfacePanel,
} from '../components/common/ObservatoryUI'

function parseNumberStrict(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()
  if (lower === 'nan' || lower === 'infinity' || lower === '-infinity' || lower === 'inf') {
    return null
  }
  const num = Number(trimmed)
  if (!Number.isFinite(num)) return null
  return num
}

export function PredictPage() {
  const [searchParams] = useSearchParams()
  const requestedModel = searchParams.get('model')

  const [models, setModels] = useState<ModelRegistryItem[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [threshold, setThreshold] = useState<number>(0.5)
  const [fieldStrings, setFieldStrings] = useState<string[]>(() =>
    ZERO_VECTOR_48.map((v) => String(v))
  )
  const [bulkInput, setBulkInput] = useState<string>('')
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    arp_icmp: true,
    http_numeric: true,
    tcp_transport: true,
    udp_transport: false,
    mqtt_iiot: false,
    modbus_ics: false,
    onehot_flags: false,
  })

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

  const applyVectorPreset = (values: number[]) => {
    setFieldStrings(values.map((v) => String(v)))
    setValidationError(null)
    setBulkError(null)
    setApiError(null)
  }

  const applyBulkPaste = () => {
    setBulkError(null)
    const trimmed = bulkInput.trim()
    if (!trimmed) {
      setBulkError('Paste 48 comma-separated numbers or a JSON array of 48 floats.')
      return
    }
    let items: unknown[]
    try {
      if (trimmed.startsWith('[')) {
        const parsed = JSON.parse(trimmed)
        if (!Array.isArray(parsed)) {
          setBulkError('JSON input must be an array of 48 numbers.')
          return
        }
        items = parsed
      } else {
        items = trimmed.split(/[\s,;]+/).filter((s) => s.length > 0)
      }
    } catch {
      setBulkError('Invalid JSON or numeric syntax.')
      return
    }

    if (items.length !== 48) {
      setBulkError(`Expected exactly 48 values; received ${items.length}.`)
      return
    }

    const nextStrings: string[] = []
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      if (typeof item === 'boolean' || item === null) {
        setBulkError(`Feature [${i}] (${FEATURE_NAMES[i]}) is invalid.`)
        return
      }
      const num = parseNumberStrict(String(item))
      if (num === null) {
        setBulkError(`Feature [${i}] (${FEATURE_NAMES[i]}) must be a finite number.`)
        return
      }
      nextStrings.push(String(num))
    }

    setFieldStrings(nextStrings)
    setValidationError(null)
  }

  const handleFieldChange = (idx: number, val: string) => {
    setFieldStrings((prev) => {
      const copy = [...prev]
      copy[idx] = val
      return copy
    })
    setValidationError(null)
  }

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const setAllGroups = (open: boolean) => {
    const next: Record<string, boolean> = {}
    for (const g of FEATURE_GROUPS) next[g.id] = open
    setExpandedGroups(next)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setApiError(null)
    setValidationError(null)

    if (!selectedModel) {
      setValidationError('No available checkpoint is selected.')
      return
    }

    if (fieldStrings.length !== 48) {
      setValidationError(`Expected exactly 48 features, found ${fieldStrings.length}.`)
      return
    }

    const numericFeatures: number[] = []
    for (let i = 0; i < 48; i += 1) {
      const parsed = parseNumberStrict(fieldStrings[i] ?? '')
      if (parsed === null) {
        setValidationError(
          `Field [${i}] (${FEATURE_NAMES[i]}) must contain a valid finite number (empty, NaN, and Infinity are rejected).`
        )
        return
      }
      numericFeatures.push(parsed)
    }

    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      setValidationError('Threshold must be a finite value between 0.00 and 1.00.')
      return
    }

    setSubmitting(true)
    try {
      const res = await runPrediction({
        features: numericFeatures,
        model_name: selectedModel,
        threshold,
      })
      setResult(res)
    } catch (err) {
      setResult(null)
      setApiError(extractErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const availableModels = models.filter((m) => m.is_available)

  return (
    <div className="space-y-8">
      <PageHeroHeader
        eyebrow="05 · Threat Analysis Workspace"
        title="Live Intrusion Detection Inference"
        subtitle="Select a trained model checkpoint, adjust the probability threshold, and score a 48-dimensional preprocessed telemetry vector via POST /api/predict."
      />

      <SurfacePanel className="border-cs-lavender/60 bg-cs-lavender/20 p-5">
        <div className="flex items-start gap-3 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cs-forest" />
          <div className="space-y-1">
            <div className="font-display font-bold text-cs-charcoal">
              Preprocessed 48-Feature Model Input Only
            </div>
            <p className="text-cs-graphite">
              Each prediction requires <strong className="text-cs-charcoal">48 finite float32</strong>{' '}
              features matching the training preprocessing pipeline (32 standardized protocol
              metrics + 16 one-hot flags). Raw CSV files and packet captures are not uploaded or
              scaled in the browser.
            </p>
          </div>
        </div>
      </SurfacePanel>

      {apiError && (
        <ErrorNotice title="Prediction request failed" message={apiError} onRetry={loadModels} />
      )}

      {loadingModels ? (
        <LoadingSkeleton label="Loading model registry for inference..." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Structured Analysis Form */}
          <SurfacePanel className="p-6 lg:col-span-8">
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {/* Model & Threshold */}
              <div className="grid gap-4 border-b border-cs-border pb-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="model-select" className="block text-xs font-semibold text-cs-charcoal">
                    Trained Model Checkpoint
                  </label>
                  <select
                    id="model-select"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    disabled={availableModels.length === 0}
                    className="mt-1.5 w-full rounded-2xl border border-cs-border bg-cs-ivory px-3.5 py-2.5 font-mono text-xs text-cs-charcoal focus:border-cs-forest focus:outline-none disabled:opacity-50"
                  >
                    {availableModels.length === 0 ? (
                      <option value="">No available models in registry</option>
                    ) : (
                      availableModels.map((m) => (
                        <option key={m.id} value={m.model_name}>
                          {m.model_name} ({formatTypeLabel(m.model_type)}
                          {m.is_best ? ' · Best' : ''})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="threshold-range" className="block text-xs font-semibold text-cs-charcoal">
                    Classification Threshold:{' '}
                    <span className="tabular font-mono font-bold text-cs-forest">
                      {threshold.toFixed(2)}
                    </span>
                  </label>
                  <input
                    id="threshold-range"
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="mt-3.5 w-full accent-cs-forest"
                  />
                </div>
              </div>

              {/* Quick Sample Vectors & Bulk JSON/CSV Input */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cs-charcoal">
                    Quick Sample Vectors &amp; Validation Tests
                  </span>
                  <div className="flex gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setAllGroups(true)}
                      className="font-medium text-cs-forest hover:underline"
                    >
                      Expand All 48 Fields
                    </button>
                    <span className="text-cs-border">|</span>
                    <button
                      type="button"
                      onClick={() => setAllGroups(false)}
                      className="text-cs-graphite hover:text-cs-charcoal"
                    >
                      Collapse Groups
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(ZERO_VECTOR_48)}
                    className="rounded-full border border-cs-border bg-cs-ivory px-3.5 py-1.5 text-xs font-medium text-cs-charcoal transition hover:bg-cs-stone"
                  >
                    Zero Vector (48)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(SAMPLE_HTTP_GET_SCALED_48)}
                    className="rounded-full border border-cs-border bg-cs-ivory px-3.5 py-1.5 text-xs font-medium text-cs-charcoal transition hover:bg-cs-lime"
                  >
                    Sample: Scaled HTTP GET
                  </button>
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(SAMPLE_SYN_BURST_SCALED_48)}
                    className="rounded-full border border-cs-border bg-cs-ivory px-3.5 py-1.5 text-xs font-medium text-cs-charcoal transition hover:bg-cs-persimmon/30"
                  >
                    Sample: Scaled TCP SYN Burst
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const copy = [...fieldStrings]
                      copy[0] = ''
                      setFieldStrings(copy)
                      setValidationError(null)
                    }}
                    className="rounded-full border border-cs-persimmon/45 bg-cs-persimmon/15 px-3.5 py-1.5 text-xs font-medium text-cs-charcoal transition hover:bg-cs-persimmon/30"
                  >
                    Simulate Missing Field [0]
                  </button>
                </div>

                <div className="rounded-2xl border border-cs-border bg-cs-ivory p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="bulk-vector" className="text-xs font-medium text-cs-graphite">
                      Paste 48-Value JSON Array or Comma-Separated Vector
                    </label>
                    <button
                      type="button"
                      onClick={applyBulkPaste}
                      className="rounded-full border border-cs-forest/30 bg-cs-lime px-3.5 py-1 text-xs font-semibold text-cs-charcoal transition hover:brightness-95"
                    >
                      Apply to 48 Fields
                    </button>
                  </div>
                  <input
                    id="bulk-vector"
                    type="text"
                    value={bulkInput}
                    onChange={(e) => setBulkInput(e.target.value)}
                    placeholder="e.g. [0, 0, -0.2, ...] or 48 comma-separated numbers"
                    className="mt-2.5 w-full rounded-xl border border-cs-border bg-cs-paper px-3.5 py-2 font-mono text-xs text-cs-charcoal focus:border-cs-forest focus:outline-none"
                  />
                  {bulkError && <p className="mt-1.5 text-xs font-medium text-cs-persimmon">{bulkError}</p>}
                </div>
              </div>

              {/* Logical Protocol Groups (48 Structured Fields Total) */}
              <div className="space-y-2.5">
                {FEATURE_GROUPS.map((group) => {
                  const isOpen = expandedGroups[group.id] ?? false
                  const indices = Array.from(
                    { length: group.endIndex - group.startIndex + 1 },
                    (_, k) => group.startIndex + k
                  )
                  return (
                    <div
                      key={group.id}
                      className="overflow-hidden rounded-2xl border border-cs-border bg-cs-ivory/75"
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-cs-stone/60"
                      >
                        <div>
                          <div className="font-display text-xs font-bold text-cs-charcoal sm:text-sm">
                            {group.title}{' '}
                            <span className="font-mono font-normal text-cs-forest">
                              [{String(group.startIndex).padStart(2, '0')}–
                              {String(group.endIndex).padStart(2, '0')}]
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-cs-graphite">{group.description}</div>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-cs-graphite" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-cs-graphite" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="grid gap-3 border-t border-cs-border bg-cs-paper p-4 sm:grid-cols-2 md:grid-cols-3">
                          {indices.map((idx) => (
                            <div key={idx}>
                              <label
                                htmlFor={`feature-${idx}`}
                                className="tabular block truncate font-mono text-[11px] text-cs-graphite"
                                title={FEATURE_NAMES[idx]}
                              >
                                [{String(idx).padStart(2, '0')}] {FEATURE_NAMES[idx]}
                              </label>
                              <input
                                id={`feature-${idx}`}
                                type="text"
                                inputMode="decimal"
                                value={fieldStrings[idx] ?? ''}
                                onChange={(e) => handleFieldChange(idx, e.target.value)}
                                className="tabular mt-1 w-full rounded-xl border border-cs-border bg-cs-ivory px-3 py-1.5 font-mono text-xs text-cs-charcoal focus:border-cs-forest focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {validationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-cs-persimmon/50 bg-cs-persimmon/15 px-4 py-3 text-xs text-cs-charcoal"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-cs-persimmon" />
                  <span>{validationError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 border-t border-cs-border pt-4">
                <button
                  type="submit"
                  disabled={submitting || availableModels.length === 0}
                  className="inline-flex items-center gap-2 rounded-full bg-cs-lime px-6 py-3 text-xs font-bold text-cs-charcoal shadow-soft transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Radar className="h-4 w-4" />
                  {submitting ? 'Scoring Vector...' : 'Submit Prediction'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyVectorPreset(ZERO_VECTOR_48)
                    setBulkInput('')
                    setResult(null)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cs-border bg-cs-ivory px-4 py-3 text-xs font-semibold text-cs-charcoal transition hover:bg-cs-stone"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Vector
                </button>
              </div>
            </form>
          </SurfacePanel>

          {/* Classification Result Panel */}
          <SurfacePanel className="h-fit p-6 lg:col-span-4">
            <div className="border-b border-cs-border pb-3.5">
              <h2 className="font-display text-base font-bold text-cs-charcoal">
                Threat Assessment Output
              </h2>
              <p className="font-mono text-[11px] text-cs-graphite">
                Live inference from POST /api/predict
              </p>
            </div>

            {result ? (
              <div className="mt-4 space-y-5">
                <div
                  className={`rounded-2xl border p-5 ${
                    result.predicted_class === 1
                      ? 'border-cs-persimmon/55 bg-cs-persimmon/20'
                      : 'border-cs-forest/25 bg-cs-lime/35'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-cs-charcoal">
                    {result.predicted_class === 1 ? (
                      <ShieldAlert className="h-4 w-4 text-cs-persimmon" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-cs-forest" />
                    )}
                    Classification Verdict
                  </div>
                  <div
                    className={`mt-2 font-display text-3xl font-bold ${
                      result.predicted_class === 1 ? 'text-cs-charcoal' : 'text-cs-forest'
                    }`}
                  >
                    {result.classification_label}
                  </div>
                  <div className="tabular mt-1 font-mono text-xs text-cs-charcoal">
                    Class {result.predicted_class} (
                    {result.predicted_class === 1 ? 'Malicious Intrusion' : 'Benign Flow'})
                  </div>
                </div>

                {/* Probability Meter */}
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-cs-graphite">Malicious Probability</span>
                    <span className="tabular font-mono text-base font-bold text-cs-charcoal">
                      {formatPct(result.malicious_probability)}
                    </span>
                  </div>
                  <div className="relative h-3.5 w-full overflow-hidden rounded-full border border-cs-border bg-cs-stone">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, result.malicious_probability * 100))}%`,
                        backgroundColor: result.predicted_class === 1 ? '#E98262' : '#294B3A',
                      }}
                    />
                  </div>
                  <div className="tabular flex justify-between font-mono text-[10px] text-cs-graphite">
                    <span>0.00</span>
                    <span>Threshold {result.threshold_used.toFixed(2)}</span>
                    <span>1.00</span>
                  </div>
                </div>

                <dl className="divide-y divide-cs-border border-t border-cs-border font-mono text-xs">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="font-sans text-cs-graphite">Selected Model</dt>
                    <dd className="font-semibold text-cs-charcoal">{result.model_name}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="font-sans text-cs-graphite">Regime</dt>
                    <dd>
                      <RegimeBadge experimentType={result.model_type} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="font-sans text-cs-graphite">Features Scored</dt>
                    <dd className="tabular text-cs-charcoal">{result.feature_count}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="font-sans text-cs-graphite">Status</dt>
                    <dd className="font-semibold text-cs-forest">Completed (HTTP 200)</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-cs-border bg-cs-ivory p-6 text-center text-xs text-cs-graphite">
                Submit 48 validated numerical features to classify network traffic. Predictions are
                never simulated offline.
              </div>
            )}
          </SurfacePanel>
        </div>
      )}
    </div>
  )
}
