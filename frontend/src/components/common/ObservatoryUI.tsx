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
      className={`rounded-3xl border border-cs-border bg-cs-paper shadow-soft ${className}`}
    >
      {children}
    </section>
  )
}

export function PageHeroHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-5 border-b border-cs-border pb-7 md:flex-row md:items-end md:justify-between">
      <div className="space-y-2.5">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-cs-forest">
          <span className="h-2 w-2 rounded-full bg-cs-lime ring-1 ring-cs-forest/25" />
          <span>{eyebrow}</span>
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-cs-charcoal sm:text-4xl">
          {title}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-cs-graphite sm:text-base">
          {subtitle}
        </p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

export function StatusPill({ state }: { state: ServiceState }) {
  const styles: Record<ServiceState, string> = {
    Connected: 'border-cs-forest/25 bg-cs-lime text-cs-charcoal',
    Disconnected: 'border-cs-persimmon/50 bg-cs-persimmon/20 text-cs-charcoal',
    Checking: 'border-cs-border bg-cs-stone text-cs-graphite',
    Unavailable: 'border-cs-persimmon/40 bg-cs-persimmon/15 text-cs-charcoal',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-medium ${styles[state]}`}
    >
      {state === 'Connected' && <CheckCircle2 className="h-3 w-3 text-cs-forest" />}
      {state === 'Disconnected' && <WifiOff className="h-3 w-3 text-cs-persimmon" />}
      {state === 'Checking' && <Clock className="h-3 w-3 text-cs-graphite" />}
      {state === 'Unavailable' && <AlertTriangle className="h-3 w-3 text-cs-persimmon" />}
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
    ? 'border-cs-forest/20 bg-cs-forest text-cs-paper'
    : isIid
      ? 'border-cs-lavender/60 bg-cs-lavender/35 text-cs-charcoal'
      : 'border-cs-persimmon/50 bg-cs-persimmon/25 text-cs-charcoal'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${style}`}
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
    <span className="inline-flex items-center rounded-full border border-cs-border bg-cs-stone/80 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-cs-graphite">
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
    default: 'text-cs-charcoal',
    cyan: 'text-cs-forest',
    benign: 'text-cs-forest',
    warning: 'text-cs-persimmon',
    malicious: 'text-cs-persimmon',
  }[tone]

  const dotClass = {
    default: 'bg-cs-lime',
    cyan: 'bg-cs-lime',
    benign: 'bg-cs-forest',
    warning: 'bg-cs-persimmon',
    malicious: 'bg-cs-persimmon',
  }[tone]

  return (
    <div className="rounded-2xl border border-cs-border bg-cs-paper p-5 shadow-soft transition-colors hover:border-cs-charcoal/25">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-cs-graphite">
          {label}
        </span>
        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      </div>
      <div className={`tabular mt-2.5 font-mono text-2xl font-semibold tracking-tight ${toneClass}`}>
        {value}
      </div>
      {sublabel && <div className="mt-1.5 text-xs text-cs-graphite">{sublabel}</div>}
    </div>
  )
}

export function LoadingSkeleton({ label = 'Loading telemetry from FastAPI...' }: { label?: string }) {
  return (
    <div className="space-y-4 rounded-3xl border border-cs-border bg-cs-paper p-6">
      <div className="flex items-center gap-3 text-xs font-medium text-cs-graphite">
        <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-cs-forest" />
        <span>{label}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-2xl border border-cs-border bg-cs-stone/60"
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
      className="flex flex-col gap-3 rounded-2xl border border-cs-persimmon/50 bg-cs-persimmon/15 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-cs-persimmon" />
        <div>
          <h3 className="font-display text-sm font-bold text-cs-charcoal">{title}</h3>
          <p className="mt-0.5 text-xs text-cs-graphite">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-full border border-cs-charcoal/20 bg-cs-paper px-4 py-1.5 text-xs font-semibold text-cs-charcoal transition hover:bg-cs-lime"
        >
          Retry
        </button>
      )}
    </div>
  )
}
