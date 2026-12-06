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
      className={`rounded-lg border border-obs-border bg-obs-panel/95 ${className}`}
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
    <header className="flex flex-col gap-4 border-b border-obs-border pb-6 md:flex-row md:items-end md:justify-between">
      <div className="space-y-2">
        <div className="font-mono text-xs font-medium uppercase tracking-widest text-obs-cyan">
          {eyebrow}
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {title}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-obs-muted">{subtitle}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

export function StatusPill({ state }: { state: ServiceState }) {
  const styles: Record<ServiceState, string> = {
    Connected: 'border-obs-benign/40 bg-obs-benign/10 text-obs-benign',
    Disconnected: 'border-obs-malicious/40 bg-obs-malicious/10 text-obs-malicious',
    Checking: 'border-obs-border bg-obs-elevated text-obs-muted',
    Unavailable: 'border-obs-warning/40 bg-obs-warning/10 text-obs-warning',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 font-mono text-[11px] font-medium ${styles[state]}`}
    >
      {state === 'Connected' && <CheckCircle2 className="h-3 w-3" />}
      {state === 'Disconnected' && <WifiOff className="h-3 w-3" />}
      {state === 'Checking' && <Clock className="h-3 w-3" />}
      {state === 'Unavailable' && <AlertTriangle className="h-3 w-3" />}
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
    ? 'border-obs-ice/40 bg-obs-ice/10 text-obs-ice'
    : isIid
      ? 'border-obs-cyan/40 bg-obs-cyan/10 text-obs-cyan'
      : 'border-obs-warning/40 bg-obs-warning/10 text-obs-warning'

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${style}`}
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
    <span className="inline-flex items-center rounded border border-obs-border bg-obs-elevated px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-obs-muted">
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
    default: 'text-white',
    cyan: 'text-obs-cyan',
    benign: 'text-obs-benign',
    warning: 'text-obs-warning',
    malicious: 'text-obs-malicious',
  }[tone]

  return (
    <div className="rounded-lg border border-obs-border bg-obs-base/80 p-4">
      <div className="text-xs font-medium text-obs-muted">{label}</div>
      <div className={`tabular mt-1.5 font-mono text-2xl font-semibold ${toneClass}`}>{value}</div>
      {sublabel && <div className="mt-1 text-[11px] text-obs-dim">{sublabel}</div>}
    </div>
  )
}

export function LoadingSkeleton({ label = 'Loading telemetry from FastAPI...' }: { label?: string }) {
  return (
    <div className="space-y-4 rounded-lg border border-obs-border bg-obs-panel/70 p-6">
      <div className="flex items-center gap-3 text-xs font-medium text-obs-muted">
        <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-obs-cyan" />
        <span>{label}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-24 animate-pulse rounded border border-obs-border bg-obs-elevated/60"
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
      className="flex flex-col gap-3 rounded-lg border border-obs-malicious/40 bg-obs-malicious/10 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-obs-malicious" />
        <div className="space-y-1">
          <div className="text-sm font-semibold text-white">{title}</div>
          <p className="text-xs text-obs-muted">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="self-start rounded border border-obs-malicious/50 bg-obs-panel px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-obs-malicious/20 sm:self-center"
        >
          Retry Request
        </button>
      )}
    </div>
  )
}
