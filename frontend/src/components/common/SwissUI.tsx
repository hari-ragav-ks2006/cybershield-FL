import type { ReactNode } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'

export function SwissPanel({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`border border-[#E5E5E5] bg-white ${className}`}>{children}</section>
  )
}

export function PageHeader({
  folio,
  title,
  subtitle,
  action,
}: {
  folio: string
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-[#171717] pb-5 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1.5">
        <div className="tabular text-xs font-semibold tracking-wider text-[#FF4F00]">{folio}</div>
        <h1 className="text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">{title}</h1>
        <p className="max-w-3xl text-sm text-[#737373]">{subtitle}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

export type ServiceState = 'Connected' | 'Disconnected' | 'Checking' | 'Unavailable'

export function StatusTag({ state }: { state: ServiceState }) {
  const styles: Record<ServiceState, string> = {
    Connected: 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]',
    Disconnected: 'border-[#E4002B] bg-[#FEF2F2] text-[#E4002B]',
    Checking: 'border-[#737373] bg-[#F7F7F8] text-[#171717]',
    Unavailable: 'border-[#FF4F00] bg-[#FFF4EE] text-[#FF4F00]',
  }
  return (
    <span
      className={`inline-flex items-center border px-2 py-0.5 text-xs font-semibold ${styles[state]}`}
    >
      {state}
    </span>
  )
}

export function RegimeTag({ experimentType }: { experimentType: string }) {
  const isAccent = experimentType === 'centralized'
  const isIid = experimentType === 'iid' || experimentType === 'federated_iid'
  const label =
    experimentType === 'centralized'
      ? 'Centralized'
      : isIid
        ? 'Federated IID'
        : experimentType === 'non_iid' || experimentType === 'federated_non_iid'
          ? 'Federated Non-IID'
          : experimentType

  const style = isAccent
    ? 'border-[#171717] bg-[#171717] text-white'
    : isIid
      ? 'border-[#171717] bg-white text-[#171717]'
      : 'border-[#FF4F00] bg-[#FFF4EE] text-[#FF4F00]'

  return (
    <span className={`inline-flex items-center border px-2 py-0.5 text-xs font-semibold ${style}`}>
      {label}
    </span>
  )
}

export function SplitTag({ split }: { split: 'Test Split' | 'Validation Split' | 'Train Client Split' }) {
  return (
    <span className="inline-flex items-center border border-[#E5E5E5] bg-[#F7F7F8] px-2 py-0.5 text-[11px] font-medium text-[#737373]">
      {split}
    </span>
  )
}

export function LoadingPanel({ label = 'Loading backend telemetry...' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 border border-[#E5E5E5] bg-white px-5 py-10 text-sm text-[#737373]">
      <Loader2 className="h-4 w-4 animate-spin text-[#FF4F00]" />
      <span>{label}</span>
    </div>
  )
}

export function ErrorPanel({
  title = 'Request failed',
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="flex flex-col gap-3 border border-[#E4002B] bg-[#FEF2F2] p-4 text-[#171717] sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E4002B]" />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs text-[#737373]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="self-start border border-[#171717] bg-white px-3 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[#171717] hover:text-white sm:self-center"
        >
          Retry
        </button>
      )}
    </div>
  )
}
