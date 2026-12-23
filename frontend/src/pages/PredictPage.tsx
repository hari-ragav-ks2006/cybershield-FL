import { useCallback, useEffect, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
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
import type { ObservatoryOutletContext } from '../components/layout/ObservatoryShell'
import { extractErrorMessage, getModels, reportOnly, runPrediction } from '../services/api'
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
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return null
  const num = Number(trimmed)
  if (!Number.isFinite(num) || Math.abs(num) > 1_000_000) return null
  return num
}

export function PredictPage() {
  const { revision, dbState } = useOutletContext<ObservatoryOutletContext>()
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
  // Tie a verdict to the exact input snapshot, including edits made during a request.
  const [scored, setScored] = useState<{
    fields: string[]
    model: string
    threshold: number
    response: PredictResponse
  } | null>(null)
  const result = !bulkInput.trim() && scored && scored.fields === fieldStrings && scored.model === selectedModel &&
    scored.threshold === threshold ? scored.response : null

  const loadModels = useCallback(async () => {
    setLoadingModels(true)
    setScored(null)
    setApiError(null)
    try {
      const res = await getModels()
      const available = res.items.filter((m) => m.is_available && m.integrity_verified === true)
      setModels(res.items)
      if (requestedModel && !available.some(m => m.model_name === requestedModel)) {
        setSelectedModel('')
        setValidationError('The requested checkpoint is unavailable or unverified. Select a verified model.')
      } else if (requestedModel) {
        setSelectedModel(requestedModel)
      } else {
        const best = available.find((m) => m.is_best) ?? available[0]
        setSelectedModel(current => available.some(m => m.model_name === current) ? current : best?.model_name ?? '')
      }
    } catch (err) {
      setModels([])
      setSelectedModel('')
      setApiError(extractErrorMessage(err))
    } finally {
      setLoadingModels(false)
    }
  }, [requestedModel])

  useEffect(() => {
    if (!reportOnly && dbState !== 'Checking') void loadModels()
  }, [loadModels, revision, dbState])

  const applyVectorPreset = (values: number[]) => {
    setBulkInput('')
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
        if (parsed.some(item => typeof item !== 'number')) {
          setBulkError('Use a flat JSON array containing only numbers.')
          return
        }
        items = parsed
      } else {
        items = trimmed.split(/[,;]/).flatMap(part => part.trim().split(/\s+/))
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
        setBulkError(`Feature [${i}] (${FEATURE_NAMES[i]}) must be a finite number between −1,000,000 and 1,000,000.`)
        return
      }
      nextStrings.push(String(num))
    }

    setBulkInput('')
    setFieldStrings(nextStrings)
    setValidationError(null)
    if (models.length) setApiError(null)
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

    if (bulkInput.trim()) {
      setValidationError('Apply the pasted vector or clear the paste box before submitting.')
      return
    }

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
          `Field [${i}] (${FEATURE_NAMES[i]}) must be a number between −1,000,000 and 1,000,000.`
        )
        return
      }
      numericFeatures.push(parsed)
    }

    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      setValidationError('Threshold must be a finite value between 0.00 and 1.00.')
      return
    }

    setScored(null)
    setSubmitting(true)
    try {
      const res = await runPrediction({
        features: numericFeatures,
        model_name: selectedModel,
        threshold,
      })
      setScored({ fields: fieldStrings, model: selectedModel, threshold, response: res })
    } catch (err) {
      setScored(null)
      setApiError(extractErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const availableModels = models.filter((m) => m.is_available && m.integrity_verified === true)

  return (
    <div className="space-y-8">
      <PageHeroHeader
        tone="burgundy"
        eyebrow="Threat analysis"
        title="Intrusion"
        serifAccent="prediction"
        subtitle="Choose a checkpoint, set the decision threshold and classify a network traffic sample."
      />

      <SurfacePanel tone="dark" className="border-ed-amber/30 p-5">
        <div className="flex items-start gap-3 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ed-amber" />
          <div className="space-y-1">
            <div className="font-display font-bold text-ed-alabaster">
              Input format
            </div>
            <p className="text-ed-silverDim">
              Enter 48 preprocessed values in training order. The model uses 32 standardized measurements and 16 one-hot flags.
            </p>
          </div>
        </div>
      </SurfacePanel>

      {reportOnly && (
        <SurfacePanel tone="light" className="p-6">
          <h2 className="font-display text-lg font-bold">Recorded preview</h2>
          <p className="my-3 text-sm">Prediction requires the CyberShield API, a connected database and a trained checkpoint. You can explore the 48 input fields here.</p>
          <a className="text-sm font-bold underline" href="https://github.com/hari-ragav-ks2006/cybershield-FL#connect-postgresql-and-run-predictions">Local setup instructions</a>
        </SurfacePanel>
      )}

      {apiError && (
        <ErrorNotice title={availableModels.length ? "Prediction unavailable" : "Model service unavailable"} message={availableModels.length ? apiError : 'Connect to the model service to run predictions. You can prepare your inputs here.'} onRetry={loadModels} />
      )}

      {!loadingModels && !apiError && !availableModels.length && (
        <ErrorNotice title="No verified checkpoint available" message="Ask the server owner to restore the registered model files, then retry." onRetry={loadModels} />
      )}

      {loadingModels && !reportOnly ? (
        <LoadingSkeleton label="Loading model registry for inference..." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Dark Graphite Feature Workbench */}
          <SurfacePanel tone="dark" className="p-6 lg:col-span-8">
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              <div className="grid gap-4 border-b border-ed-darkBorder pb-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="model-select" className="block text-xs font-bold text-ed-alabaster">
                    Trained Model Checkpoint
                  </label>
                  <select
                    id="model-select"
                    value={selectedModel}
                    onChange={(e) => { setSelectedModel(e.target.value); setValidationError(null) }}
                    disabled={availableModels.length === 0}
                    className="mt-1.5 w-full rounded-xl border border-ed-darkBorder bg-ed-obsidian px-3.5 py-2.5 font-mono text-xs text-ed-alabaster focus:border-ed-amber focus:outline-none disabled:opacity-50"
                  >
                    {!selectedModel && availableModels.length > 0 && <option disabled value="">Choose a verified checkpoint</option>}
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
                  <label htmlFor="threshold-range" className="block text-xs font-bold text-ed-alabaster">
                    Classification Threshold:{' '}
                    <span className="tabular font-mono font-bold text-ed-amber">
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
                    className="mt-3.5 w-full accent-ed-orange"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ed-alabaster">
                    Sample inputs
                  </span>
                  <div className="flex gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setAllGroups(true)}
                      className="font-bold text-ed-amber hover:underline"
                    >
                      Expand All 48 Fields
                    </button>
                    <span className="text-ed-darkBorder">|</span>
                    <button
                      type="button"
                      onClick={() => setAllGroups(false)}
                      className="text-ed-silverDim hover:text-ed-alabaster"
                    >
                      Collapse Groups
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(ZERO_VECTOR_48)}
                    className="rounded-full border border-ed-darkBorder bg-ed-obsidian px-3.5 py-1.5 text-xs font-semibold text-ed-alabaster transition hover:border-ed-silver"
                  >
                    Zero Vector (48)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(SAMPLE_HTTP_GET_SCALED_48)}
                    className="rounded-full border border-emerald-400/35 bg-ed-sage/25 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-ed-sage/40"
                  >
                    Sample: Scaled HTTP GET
                  </button>
                  <button
                    type="button"
                    onClick={() => applyVectorPreset(SAMPLE_SYN_BURST_SCALED_48)}
                    className="rounded-full border border-ed-orange/50 bg-ed-orange/20 px-3.5 py-1.5 text-xs font-semibold text-ed-amber transition hover:bg-ed-orange/35"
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
                    className="rounded-full border border-ed-claret/60 bg-ed-burgundyDeep px-3.5 py-1.5 text-xs font-semibold text-ed-rosewash transition hover:bg-ed-burgundy"
                  >
                    Simulate Missing Field [0]
                  </button>
                </div>

                <div className="rounded-xl border border-ed-darkBorder bg-ed-obsidian p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="bulk-vector" className="text-xs font-medium text-ed-silverDim">
                      Paste 48-Value JSON Array or Comma-Separated Vector
                    </label>
                    <button
                      type="button"
                      onClick={applyBulkPaste}
                      className="rounded-full bg-ed-orange px-3.5 py-1 text-xs font-bold text-ed-obsidian transition hover:bg-ed-amber"
                    >
                      Apply to 48 Fields
                    </button>
                  </div>
                  <input
                    id="bulk-vector"
                    type="text"
                    value={bulkInput}
                    onChange={(e) => { setBulkInput(e.target.value); setBulkError(null); setValidationError(null); setScored(null) }}
                    placeholder="e.g. [0, 0, -0.2, ...] or 48 comma-separated numbers"
                    className="mt-2.5 w-full rounded-xl border border-ed-darkBorder bg-ed-graphite px-3.5 py-2 font-mono text-xs text-ed-alabaster focus:border-ed-amber focus:outline-none"
                  />
                  {bulkError && <p className="mt-1.5 text-xs font-bold text-ed-amber">{bulkError}</p>}
                </div>
              </div>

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
                      className="overflow-hidden rounded-xl border border-ed-darkBorder bg-ed-obsidian/90"
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-ed-graphite"
                      >
                        <div>
                          <div className="font-display text-xs font-bold text-ed-alabaster sm:text-sm">
                            {group.title}{' '}
                            <span className="font-mono font-normal text-ed-amber">
                              [{String(group.startIndex).padStart(2, '0')}–
                              {String(group.endIndex).padStart(2, '0')}]
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-ed-silverDim">{group.description}</div>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-ed-silverDim" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-ed-silverDim" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="grid gap-3 border-t border-ed-darkBorder bg-ed-graphite p-4 sm:grid-cols-2 md:grid-cols-3">
                          {indices.map((idx) => (
                            <div key={idx}>
                              <label
                                htmlFor={`feature-${idx}`}
                                className="tabular block truncate font-mono text-[11px] text-ed-silverDim"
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
                                className="tabular mt-1 w-full rounded-lg border border-ed-darkBorder bg-ed-obsidian px-3 py-1.5 font-mono text-xs text-ed-alabaster focus:border-ed-amber focus:outline-none"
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
                  className="flex items-start gap-2 rounded-xl border border-ed-orange/60 bg-ed-burgundyDeep px-4 py-3 text-xs text-ed-rosewash"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ed-amber" />
                  <span>{validationError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 border-t border-ed-darkBorder pt-4">
                <button
                  type="submit"
                  disabled={submitting || !selectedModel || availableModels.length === 0}
                  className="inline-flex items-center gap-2 rounded-full bg-ed-burgundy px-6 py-3 text-xs font-bold text-ed-paper shadow-glowBurgundy transition hover:bg-ed-claret disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Radar className="h-4 w-4" />
                  {submitting ? 'Scoring Vector...' : 'Submit Prediction'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyVectorPreset(ZERO_VECTOR_48)
                    setBulkInput('')
                    setScored(null)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ed-darkBorder bg-ed-obsidian px-4 py-3 text-xs font-bold text-ed-alabaster transition hover:border-ed-amber"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Vector
                </button>
              </div>
            </form>
          </SurfacePanel>

          {/* Reactive Contrasting Right Assessment Pillar */}
          <SurfacePanel
            tone={result ? (result.predicted_class === 1 ? 'burgundy' : 'light') : 'light'}
            className="h-fit p-6 lg:col-span-4"
          >
            <div
              className={`border-b pb-3.5 ${
                result && result.predicted_class === 1 ? 'border-white/15' : 'border-ed-hairline'
              }`}
            >
              <h2
                className={`font-display text-base font-bold ${
                  result && result.predicted_class === 1 ? 'text-ed-paper' : 'text-ed-charcoal'
                }`}
              >
                Prediction result
              </h2>
              <p
                className={`font-mono text-[11px] ${
                  result && result.predicted_class === 1 ? 'text-ed-rosewash/80' : 'text-ed-ash'
                }`}
              >
                Model output
              </p>
            </div>

            {result ? (
              <div role="status" className="mt-4 space-y-5">
                <div
                  className={`rounded-2xl border p-5 ${
                    result.predicted_class === 1
                      ? 'border-ed-amber/50 bg-ed-obsidian/60'
                      : 'border-ed-sage/35 bg-ed-sage/10'
                  }`}
                >
                  <div
                    className={`flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider ${
                      result.predicted_class === 1 ? 'text-ed-amber' : 'text-ed-sage'
                    }`}
                  >
                    {result.predicted_class === 1 ? (
                      <ShieldAlert className="h-4 w-4 text-ed-orange" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-ed-sage" />
                    )}
                    Classification Verdict
                  </div>
                  <div
                    className={`mt-2 font-display text-3xl font-bold ${
                      result.predicted_class === 1 ? 'text-ed-paper' : 'text-ed-sage'
                    }`}
                  >
                    {result.classification_label}
                  </div>
                  <div
                    className={`tabular mt-1 font-mono text-xs ${
                      result.predicted_class === 1 ? 'text-ed-rosewash' : 'text-ed-charcoal'
                    }`}
                  >
                    Class {result.predicted_class} (
                    {result.predicted_class === 1 ? 'Malicious Intrusion' : 'Benign Flow'})
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span
                      className={
                        result.predicted_class === 1 ? 'text-ed-rosewash/85' : 'text-ed-ash'
                      }
                    >
                      Malicious Probability
                    </span>
                    <span
                      className={`tabular font-mono text-base font-bold ${
                        result.predicted_class === 1 ? 'text-ed-amber' : 'text-ed-charcoal'
                      }`}
                    >
                      {formatPct(result.malicious_probability)}
                    </span>
                  </div>
                  <div
                    className={`relative h-3.5 w-full overflow-hidden rounded-full border ${
                      result.predicted_class === 1
                        ? 'border-white/20 bg-ed-obsidian'
                        : 'border-ed-hairline bg-ed-parchment'
                    }`}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, result.malicious_probability * 100))}%`,
                        backgroundColor: result.predicted_class === 1 ? '#D96B38' : '#2E6A52',
                      }}
                    />
                  </div>
                  <div
                    className={`tabular flex justify-between font-mono text-[10px] ${
                      result.predicted_class === 1 ? 'text-ed-rosewash/80' : 'text-ed-ash'
                    }`}
                  >
                    <span>0.00</span>
                    <span>Threshold {result.threshold_used.toFixed(2)}</span>
                    <span>1.00</span>
                  </div>
                </div>

                <dl
                  className={`divide-y border-t font-mono text-xs ${
                    result.predicted_class === 1
                      ? 'divide-white/15 border-white/15'
                      : 'divide-ed-hairline border-ed-hairline'
                  }`}
                >
                  <div className="flex items-center justify-between py-2.5">
                    <dt
                      className={`font-sans ${
                        result.predicted_class === 1 ? 'text-ed-rosewash/80' : 'text-ed-ash'
                      }`}
                    >
                      Selected Model
                    </dt>
                    <dd
                      className={`font-bold ${
                        result.predicted_class === 1 ? 'text-ed-paper' : 'text-ed-charcoal'
                      }`}
                    >
                      {result.model_name}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt
                      className={`font-sans ${
                        result.predicted_class === 1 ? 'text-ed-rosewash/80' : 'text-ed-ash'
                      }`}
                    >
                      Regime
                    </dt>
                    <dd>
                      <RegimeBadge experimentType={result.model_type} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt
                      className={`font-sans ${
                        result.predicted_class === 1 ? 'text-ed-rosewash/80' : 'text-ed-ash'
                      }`}
                    >
                      Features Scored
                    </dt>
                    <dd
                      className={`tabular ${
                        result.predicted_class === 1 ? 'text-ed-paper' : 'text-ed-charcoal'
                      }`}
                    >
                      {result.feature_count}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt
                      className={`font-sans ${
                        result.predicted_class === 1 ? 'text-ed-rosewash/80' : 'text-ed-ash'
                      }`}
                    >
                      Status
                    </dt>
                    <dd
                      className={`font-bold ${
                        result.predicted_class === 1 ? 'text-ed-amber' : 'text-ed-sage'
                      }`}
                    >
                      Completed (HTTP 200)
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-ed-hairline bg-ed-alabaster p-6 text-center text-xs text-ed-ash">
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
