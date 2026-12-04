import { useCallback, useEffect, useState } from 'react'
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
import {
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  RegimeTag,
  SwissPanel,
} from '../components/common/SwissUI'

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
      setBulkError('Paste 48 comma-separated numbers or a JSON array before applying.')
      return
    }
    let items: unknown[]
    try {
      if (trimmed.startsWith('[')) {
        const parsed = JSON.parse(trimmed)
        if (!Array.isArray(parsed)) {
          setBulkError('JSON payload must be an array of exactly 48 finite numbers.')
          return
        }
        items = parsed
      } else {
        items = trimmed.split(/[\s,;]+/).filter((s) => s.length > 0)
      }
    } catch {
      setBulkError('Invalid syntax. Provide a JSON array or comma-separated numeric values.')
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
        setBulkError(`Feature #${i} (${FEATURE_NAMES[i]}) is invalid.`)
        return
      }
      const parsedNum = parseNumberStrict(String(item))
      if (parsedNum === null) {
        setBulkError(`Feature #${i} (${FEATURE_NAMES[i]}) must be a finite number.`)
        return
      }
      nextStrings.push(String(parsedNum))
    }

    setFieldStrings(nextStrings)
    setValidationError(null)
  }

  const handleFieldChange = (idx: number, nextValue: string) => {
    setFieldStrings((prev) => {
      const copy = [...prev]
      copy[idx] = nextValue
      return copy
    })
    setValidationError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setApiError(null)
    setValidationError(null)

    if (!selectedModel) {
      setValidationError('No available trained model is selected.')
      return
    }

    if (fieldStrings.length !== 48) {
      setValidationError(`Expected exactly 48 feature fields, found ${fieldStrings.length}.`)
      return
    }

    const numericFeatures: number[] = []
    for (let i = 0; i < 48; i += 1) {
      const parsed = parseNumberStrict(fieldStrings[i] ?? '')
      if (parsed === null) {
        setValidationError(
          `Field [${i}] (${FEATURE_NAMES[i]}) must contain a valid finite number (NaN, Infinity, and empty values are rejected).`
        )
        return
      }
      numericFeatures.push(parsed)
    }

    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      setValidationError('Threshold must be a finite number between 0.00 and 1.00.')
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
      <PageHeader
        folio="05 / INTRUSION PREDICTION"
        title="Live 48-Feature Inference Console"
        subtitle="Score preprocessed Edge-IIoTset numerical feature vectors via POST /api/predict using any available registered MLP model."
      />

      {/* Explicit Preprocessed Input Notice */}
      <SwissPanel className="border-l-4 border-l-[#FF4F00] p-4">
        <div className="flex items-start gap-3 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4F00]" />
          <div className="space-y-1">
            <div className="font-bold text-[#171717]">Preprocessed 48-Feature Model Input Only</div>
            <p className="text-[#737373]">
              These 48 fields correspond directly to the standardized numerical features (slots 0–31) and
              one-hot encoded protocol flags (slots 32–47) produced by the training pipeline. Raw CSV
              files and packet captures are not accepted, and the frontend does not perform dataset
              preprocessing.
            </p>
          </div>
        </div>
      </SwissPanel>

      {apiError && (
        <ErrorPanel title="Inference request failed" message={apiError} onRetry={loadModels} />
      )}

      {loadingModels ? (
        <LoadingPanel label="Fetching registered models..." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Structured 48-Field Form */}
          <SwissPanel className="p-5 lg:col-span-8">
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {/* Model & Threshold Controls */}
              <div className="grid gap-4 border-b border-[#E5E5E5] pb-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="model-select" className="block text-xs font-bold text-[#171717]">
                    Model Checkpoint
                  </label>
                  <select
                    id="model-select"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    disabled={availableModels.length === 0}
                    className="mt-1.5 w-full border border-[#171717] bg-white px-3 py-2 text-xs font-semibold text-[#171717] focus:outline-none disabled:bg-[#EFEFF1]"
                  >
                    {availableModels.length === 0 ? (
                      <option value="">No available models in registry</option>
                    ) : (
                      availableModels.map((m) => (
                        <option key={m.id} value={m.model_name}>
                          {m.model_name} — {formatTypeLabel(m.model_type)}
                          {m.is_best ? ' (Best)' : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="threshold-range" className="block text-xs font-bold text-[#171717]">
                    Decision Threshold:{' '}
                    <span className="tabular text-[#FF4F00]">{threshold.toFixed(2)}</span>
                  </label>
                  <input
                    id="threshold-range"
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="mt-3 w-full accent-[#FF4F00]"
                  />
                </div>
              </div>

              {/* Sample Vector Presets */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#171717]">Sample Preprocessed Vectors</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(ZERO_VECTOR_48)}
                    className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:border-[#171717]"
                  >
                    Zero Vector (48)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(SAMPLE_HTTP_GET_SCALED_48)}
                    className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:border-[#171717]"
                  >
                    Sample: Scaled HTTP GET
                  </button>
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(SAMPLE_SYN_BURST_SCALED_48)}
                    className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:border-[#171717]"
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
                    className="border border-[#E5E5E5] bg-[#F7F7F8] px-3 py-1.5 text-xs font-medium text-[#737373] hover:border-[#E4002B] hover:text-[#E4002B]"
                  >
                    Simulate Missing Field [0]
                  </button>
                </div>
              </div>

              {/* Bulk Paste Helper (populates the 48 structured inputs) */}
              <div className="border border-[#E5E5E5] bg-[#F7F7F8] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="bulk-vector" className="text-xs font-semibold text-[#171717]">
                    Populate 48 Fields from Numeric List or JSON Array
                  </label>
                  <button
                    type="button"
                    onClick={applyBulkPaste}
                    className="border border-[#171717] bg-white px-2.5 py-1 text-xs font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                  >
                    Apply Values to Fields
                  </button>
                </div>
                <input
                  id="bulk-vector"
                  type="text"
                  value={bulkInput}
                  onChange={(e) => setBulkInput(e.target.value)}
                  placeholder="Optional: paste 48 comma-separated floats or [0, 0, ...] to populate the 48 inputs below"
                  className="mt-2 w-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#171717] focus:border-[#171717] focus:outline-none"
                />
                {bulkError && <p className="mt-1.5 text-xs text-[#E4002B]">{bulkError}</p>}
              </div>

              {/* Structured 48 Feature Inputs */}
              <div className="space-y-4">
                <div>
                  <h3 className="border-b border-[#E5E5E5] pb-1.5 text-xs font-bold uppercase tracking-wider text-[#737373]">
                    00–31 • Standardized Numerical Protocol Features (32)
                  </h3>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 md:grid-cols-4">
                    {FEATURE_NAMES.slice(0, 32).map((fname, idx) => (
                      <div key={fname}>
                        <label
                          htmlFor={`feature-${idx}`}
                          className="tabular block truncate text-[11px] font-medium text-[#737373]"
                          title={fname}
                        >
                          [{String(idx).padStart(2, '0')}] {fname}
                        </label>
                        <input
                          id={`feature-${idx}`}
                          type="text"
                          inputMode="decimal"
                          value={fieldStrings[idx] ?? ''}
                          onChange={(e) => handleFieldChange(idx, e.target.value)}
                          className="tabular mt-1 w-full border border-[#E5E5E5] bg-white px-2 py-1 text-xs text-[#171717] focus:border-[#FF4F00] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="border-b border-[#E5E5E5] pb-1.5 text-xs font-bold uppercase tracking-wider text-[#737373]">
                    32–47 • One-Hot Categorical Indicators (16)
                  </h3>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 md:grid-cols-4">
                    {FEATURE_NAMES.slice(32, 48).map((fname, offset) => {
                      const idx = 32 + offset
                      return (
                        <div key={fname}>
                          <label
                            htmlFor={`feature-${idx}`}
                            className="tabular block truncate text-[11px] font-medium text-[#737373]"
                            title={fname}
                          >
                            [{idx}] {fname}
                          </label>
                          <input
                            id={`feature-${idx}`}
                            type="text"
                            inputMode="decimal"
                            value={fieldStrings[idx] ?? ''}
                            onChange={(e) => handleFieldChange(idx, e.target.value)}
                            className="tabular mt-1 w-full border border-[#E5E5E5] bg-white px-2 py-1 text-xs text-[#171717] focus:border-[#FF4F00] focus:outline-none"
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {validationError && (
                <div className="flex items-start gap-2 border border-[#E4002B] bg-[#FEF2F2] px-3 py-2.5 text-xs text-[#171717]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E4002B]" />
                  <span>{validationError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 border-t border-[#E5E5E5] pt-4">
                <button
                  type="submit"
                  disabled={submitting || availableModels.length === 0}
                  className="inline-flex items-center gap-2 bg-[#FF4F00] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#e04500] disabled:bg-[#E5E5E5] disabled:text-[#737373]"
                >
                  <Radar className="h-4 w-4" />
                  {submitting ? 'Submitting...' : 'Submit Prediction'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyVectorPreset(ZERO_VECTOR_48)
                    setBulkInput('')
                    setResult(null)
                  }}
                  className="inline-flex items-center gap-1.5 border border-[#E5E5E5] bg-white px-4 py-2.5 text-xs font-semibold text-[#171717] hover:border-[#171717]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Fields
                </button>
              </div>
            </form>
          </SwissPanel>

          {/* Classification Result Panel */}
          <SwissPanel className="h-fit p-5 lg:col-span-4">
            <div className="border-b border-[#E5E5E5] pb-3">
              <h2 className="text-sm font-bold text-[#171717]">Prediction Output</h2>
              <p className="text-xs text-[#737373]">Returned directly by POST /api/predict</p>
            </div>

            {result ? (
              <div className="mt-4 space-y-5">
                <div
                  className={`border p-5 ${
                    result.predicted_class === 1
                      ? 'border-[#E4002B] bg-[#FEF2F2]'
                      : 'border-[#15803D] bg-[#F0FDF4]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {result.predicted_class === 1 ? (
                      <ShieldAlert className="h-5 w-5 text-[#E4002B]" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5 text-[#15803D]" />
                    )}
                    <span className="text-xs font-bold uppercase tracking-wider text-[#737373]">
                      Classification Result
                    </span>
                  </div>
                  <div
                    className={`mt-2 text-3xl font-bold ${
                      result.predicted_class === 1 ? 'text-[#E4002B]' : 'text-[#15803D]'
                    }`}
                  >
                    {result.classification_label}
                  </div>
                  <div className="tabular mt-1 text-xs text-[#171717]">
                    Predicted Class: <strong>{result.predicted_class}</strong> (
                    {result.predicted_class === 1 ? 'Malicious Activity' : 'Benign Traffic'})
                  </div>
                </div>

                {/* Probability Meter */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#737373]">Malicious Probability</span>
                    <span className="tabular text-base font-bold text-[#171717]">
                      {formatPct(result.malicious_probability)}
                    </span>
                  </div>
                  <div className="h-3 w-full border border-[#E5E5E5] bg-[#F7F7F8]">
                    <div
                      className={`h-full ${
                        result.predicted_class === 1 ? 'bg-[#E4002B]' : 'bg-[#15803D]'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(0, result.malicious_probability * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="tabular flex justify-between text-[11px] text-[#737373]">
                    <span>0.00 (Benign)</span>
                    <span>Threshold {result.threshold_used.toFixed(2)}</span>
                    <span>1.00 (Malicious)</span>
                  </div>
                </div>

                <dl className="divide-y divide-[#E5E5E5] border-t border-[#E5E5E5] text-xs">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#737373]">Selected Model</dt>
                    <dd className="font-bold text-[#171717]">{result.model_name}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#737373]">Training Regime</dt>
                    <dd>
                      <RegimeTag experimentType={result.model_type} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#737373]">Features Scored</dt>
                    <dd className="tabular font-semibold text-[#171717]">{result.feature_count}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#737373]">Prediction Status</dt>
                    <dd className="font-semibold text-[#15803D]">Completed (HTTP 200)</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="mt-4 border border-dashed border-[#E5E5E5] bg-[#F7F7F8] p-6 text-center text-xs text-[#737373]">
                Submit 48 valid finite features to inspect live classification results. No prediction is
                simulated when the backend is unavailable.
              </div>
            )}
          </SwissPanel>
        </div>
      )}
    </div>
  )
}
