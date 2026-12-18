import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Clock, WifiOff } from 'lucide-react'

export type ServiceState = 'Connected' | 'Disconnected' | 'Checking' | 'Unavailable'

export function SurfacePanel({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={`rounded-2xl border border-ed-hairline bg-ed-paper shadow-plate ${className}`}
    >
      {children}
    </section>
  )
}

export function PageHeroHeader({
  eyebrow,
  title,
  serifAccent,
  subtitle,
  action,
}: {
  eyebrow: string
  title: string
  serifAccent?: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-5 border-b border-ed-hairline pb-7 md:flex-row md:items-end md:justify-between">
      <div className="space-y-2.5">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-ed-burgundy">
          <span className="h-2 w-2 rounded-full bg-ed-orange" />
          <span>{eyebrow}</span>
        </div>
        <h1 className="font-display text-3xl font-bold leading-[1.06] tracking-tight text-ed-charcoal sm:text-4xl">
          {title}
          {serifAccent && (
            <>
              {' '}
              <span className="font-serif text-[1.08em] font-normal italic text-ed-burgundy">
                {serifAccent}
              </span>
            </>
          )}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ed-ash sm:text-base">{subtitle}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

export function StatusPill({ state }: { state: ServiceState }) {
  const styles: Record<ServiceState, string> = {
    Connected: 'border-ed-sage/30 bg-ed-sage/10 text-ed-sage',
    Disconnected: 'border-ed-burgundy/40 bg-ed-rosewash text-ed-burgundy',
    Checking: 'border-ed-hairline bg-ed-parchment text-ed-ash',
    Unavailable: 'border-ed-orange/45 bg-ed-orange/15 text-ed-charcoal',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold ${styles[state]}`}
    >
      {state === 'Connected' && <CheckCircle2 className="h-3 w-3 text-ed-sage" />}
      {state === 'Disconnected' && <WifiOff className="h-3 w-3 text-ed-burgundy" />}
      {state === 'Checking' && <Clock className="h-3 w-3 text-ed-ash" />}
      {state === 'Unavailable' && <AlertTriangle className="h-3 w-3 text-ed-orange" />}
      {state}
    </span>
  )
}

export function RegimeBadge({ experimentType }: { experimentType: string }) {
  const isCentral = experimentType === 'centralized'
  const isIid = experimentType === 'iid' || experimentType === 'federated_iid'
  const label = isCentral
    ? 'Centralized'
    : isIid
      ? 'Federated IID'
      : experimentType === 'non_iid' || experimentType === 'federated_non_iid'
        ? 'Federated Non-IID'
        : experimentType

  const style = isCentral
    ? 'border-ed-charcoal bg-ed-charcoal text-ed-paper'
    : isIid
      ? 'border-ed-burgundy/30 bg-ed-rosewash text-ed-burgundy'
      : 'border-ed-orange/45 bg-ed-orange/15 text-ed-charcoal'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${style}`}
    >
      {label}
    </span>
  )
}

export function SplitBadge({
  split,
}: {
  split: 'Test Split' | 'Validation Split' | 'Train Client Split' | 'Conceptual Flow'
}) {
  return (
    <span className="inline-flex items-center rounded-full border border-ed-hairline bg-ed-parchment px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ed-ash">
      {split}
    </span>
  )
}

export function MetricTile({
  label,
  value,
  sublabel,
  tone = 'default',
}: {
  label: string
  value: string
  sublabel?: string
  tone?: 'default' | 'cyan' | 'benign' | 'warning' | 'malicious'
}) {
  const toneClass = {
    default: 'text-ed-charcoal',
    cyan: 'text-ed-burgundy',
    benign: 'text-ed-sage',
    warning: 'text-ed-orange',
    malicious: 'text-ed-burgundy',
  }[tone]

  const dotClass = {
    default: 'bg-ed-charcoal',
    cyan: 'bg-ed-burgundy',
    benign: 'bg-ed-sage',
    warning: 'bg-ed-orange',
    malicious: 'bg-ed-burgundy',
  }[tone]

  return (
    <div className="rounded-2xl border border-ed-hairline bg-ed-paper p-5 shadow-plate transition-colors hover:border-ed-stone">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-ed-ash">
          {label}
        </span>
        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      </div>
      <div className={`tabular mt-2.5 font-mono text-2xl font-bold tracking-tight ${toneClass}`}>
        {value}
      </div>
      {sublabel && <div className="mt-1.5 text-xs text-ed-ash">{sublabel}</div>}
    </div>
  )
}

export function LoadingSkeleton({ label = 'Loading telemetry from FastAPI...' }: { label?: string }) {
  return (
    <div className="space-y-4 rounded-2xl border border-ed-hairline bg-ed-paper p-6">
      <div className="flex items-center gap-3 text-xs font-medium text-ed-ash">
        <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-ed-burgundy" />
        <span className="font-mono">{label}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-xl border border-ed-hairline bg-ed-parchment/70"
          />
        ))}
      </div>
    </div>
  )
}

export function ErrorNotice({
  title = 'Backend Request Failed',
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-ed-burgundy/40 bg-ed-rosewash p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ed-burgundy" />
        <div>
          <h3 className="font-display text-sm font-bold text-ed-charcoal">{title}</h3>
          <p className="mt-0.5 text-xs text-ed-ink">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-full border border-ed-burgundy bg-ed-paper px-4 py-1.5 font-mono text-xs font-bold text-ed-burgundy transition hover:bg-ed-burgundy hover:text-ed-paper"
        >
          Retry
        </button>
      )}
    </div>
  )
}
