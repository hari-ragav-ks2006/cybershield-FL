import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Clock, WifiOff } from 'lucide-react'

export type ServiceState = 'Connected' | 'Disconnected' | 'Checking' | 'Unavailable'
export type SurfaceTone = 'dark' | 'burgundy' | 'light'

export function AnimatedCounter({
  value,
  decimals = 2,
  suffix = '',
  prefix = '',
}: {
  value: number
  decimals?: number
  suffix?: string
  prefix?: string
}) {
  const [display, setDisplay] = useState(0)
  const ref = useRef<HTMLSpanElement>(null)
  const hasAnimated = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const runAnimation = () => {
      if (hasAnimated.current) return
      hasAnimated.current = true
      if (reduced || typeof requestAnimationFrame === 'undefined') {
        setDisplay(value)
        return
      }
      const start = performance.now()
      const duration = 950
      const step = (now: number) => {
        const elapsed = Math.min(1, (now - start) / duration)
        const eased = 1 - Math.pow(1 - elapsed, 3)
        setDisplay(value * eased)
        if (elapsed < 1) {
          requestAnimationFrame(step)
        } else {
          setDisplay(value)
        }
      }
      requestAnimationFrame(step)
    }

    if (typeof IntersectionObserver === 'undefined') {
      runAnimation()
      return
    }

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          runAnimation()
          obs.disconnect()
        }
      },
      { threshold: 0.25 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [value])

  useEffect(() => {
    if (hasAnimated.current) setDisplay(value)
  }, [value])

  return (
    <span ref={ref} className="tabular font-mono">
      {prefix}
      {display.toFixed(decimals)}
      {suffix}
    </span>
  )
}

export function SurfacePanel({
  children,
  tone = 'light',
  className = '',
}: {
  children: ReactNode
  tone?: SurfaceTone
  className?: string
}) {
  const toneClasses: Record<SurfaceTone, string> = {
    dark: 'border-ed-darkBorder bg-ed-panelDark text-ed-alabaster shadow-editorial',
    burgundy: 'border-ed-claret/50 bg-ed-burgundy text-ed-alabaster shadow-glowBurgundy',
    light: 'border-ed-hairline bg-ed-paper text-ed-charcoal shadow-plate',
  }

  return (
    <section className={`rounded-2xl border ${toneClasses[tone]} ${className}`}>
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
  tone = 'dark',
}: {
  eyebrow: string
  title: string
  serifAccent?: string
  subtitle: string
  action?: ReactNode
  tone?: 'dark' | 'burgundy' | 'light'
}) {
  const wrapperClass =
    tone === 'dark'
      ? 'border-ed-darkBorder bg-ed-graphite text-ed-alabaster'
      : tone === 'burgundy'
        ? 'border-ed-claret/50 bg-ed-burgundyDeep text-ed-alabaster'
        : 'border-ed-hairline bg-ed-paper text-ed-charcoal'

  const eyebrowClass =
    tone === 'light' ? 'text-ed-burgundy' : 'text-ed-amber'

  const serifClass =
    tone === 'light' ? 'text-ed-burgundy' : 'text-ed-amber'

  const subClass =
    tone === 'dark'
      ? 'text-ed-silverDim'
      : tone === 'burgundy'
        ? 'text-ed-rosewash/85'
        : 'text-ed-ash'

  return (
    <header
      className={`flex flex-col gap-5 rounded-3xl border px-6 py-7 shadow-editorial sm:px-8 sm:py-8 md:flex-row md:items-end md:justify-between ${wrapperClass}`}
    >
      <div className="space-y-2.5">
        <div
          className={`inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${eyebrowClass}`}
        >
          <span className="h-2 w-2 rounded-full bg-ed-orange" />
          <span>{eyebrow}</span>
        </div>
        <h1 className="font-display text-3xl font-bold leading-[1.04] tracking-tight sm:text-4xl lg:text-[44px]">
          {title}
          {serifAccent && (
            <>
              {' '}
              <span className={`font-serif text-[1.12em] font-normal italic ${serifClass}`}>
                {serifAccent}
              </span>
            </>
          )}
        </h1>
        <p className={`max-w-3xl text-sm leading-relaxed sm:text-base ${subClass}`}>{subtitle}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

export function StatusPill({
  state,
  dark = true,
}: {
  state: ServiceState
  dark?: boolean
}) {
  const styles: Record<ServiceState, string> = dark
    ? {
        Connected: 'border-ed-sage/60 bg-ed-sage/20 text-emerald-300',
        Disconnected: 'border-ed-orange/60 bg-ed-burgundy/60 text-ed-amber',
        Checking: 'border-ed-darkBorder bg-ed-panelDark text-ed-silverDim',
        Unavailable: 'border-ed-orange/50 bg-ed-orange/20 text-ed-amber',
      }
    : {
        Connected: 'border-ed-sage/35 bg-ed-sage/10 text-ed-sage',
        Disconnected: 'border-ed-burgundy/40 bg-ed-rosewash text-ed-burgundy',
        Checking: 'border-ed-hairline bg-ed-parchment text-ed-ash',
        Unavailable: 'border-ed-orange/45 bg-ed-orange/15 text-ed-charcoal',
      }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold ${styles[state]}`}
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
    ? 'border-ed-silver/40 bg-ed-charcoal text-ed-alabaster'
    : isIid
      ? 'border-ed-lavender/50 bg-ed-lavender/20 text-ed-lavender'
      : 'border-ed-orange/60 bg-ed-orange/20 text-ed-amber'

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
  dark = false,
}: {
  split: 'Test Split' | 'Validation Split' | 'Train Client Split' | 'Conceptual Flow'
  dark?: boolean
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
        dark
          ? 'border-ed-darkBorder bg-ed-obsidian text-ed-silverDim'
          : 'border-ed-hairline bg-ed-parchment text-ed-ash'
      }`}
    >
      {split}
    </span>
  )
}

export function MetricTile({
  label,
  value,
  sublabel,
  tone = 'default',
  surface = 'light',
}: {
  label: string
  value: string
  sublabel?: string
  tone?: 'default' | 'cyan' | 'benign' | 'warning' | 'malicious'
  surface?: SurfaceTone
}) {
  const isDark = surface !== 'light'
  const wrapper =
    surface === 'dark'
      ? 'border-ed-darkBorder bg-ed-panelDark text-ed-alabaster'
      : surface === 'burgundy'
        ? 'border-ed-claret/50 bg-ed-burgundyDeep text-ed-alabaster'
        : 'border-ed-hairline bg-ed-paper text-ed-charcoal shadow-plate'

  const valueColor = isDark
    ? {
        default: 'text-ed-alabaster',
        cyan: 'text-ed-amber',
        benign: 'text-emerald-300',
        warning: 'text-ed-orange',
        malicious: 'text-ed-lavender',
      }[tone]
    : {
        default: 'text-ed-charcoal',
        cyan: 'text-ed-burgundy',
        benign: 'text-ed-sage',
        warning: 'text-ed-orange',
        malicious: 'text-ed-burgundy',
      }[tone]

  const dotColor = {
    default: isDark ? 'bg-ed-silver' : 'bg-ed-charcoal',
    cyan: 'bg-ed-amber',
    benign: isDark ? 'bg-emerald-400' : 'bg-ed-sage',
    warning: 'bg-ed-orange',
    malicious: 'bg-ed-burgundy',
  }[tone]

  return (
    <div className={`rounded-2xl border p-5 transition hover:-translate-y-0.5 ${wrapper}`}>
      <div className="flex items-center justify-between gap-2">
        <span
          className={`font-mono text-[10px] font-bold uppercase tracking-widest ${
            isDark ? 'text-ed-silverDim' : 'text-ed-ash'
          }`}
        >
          {label}
        </span>
        <span className={`h-2 w-2 rounded-full ${dotColor}`} />
      </div>
      <div className={`tabular mt-2.5 font-mono text-2xl font-bold tracking-tight ${valueColor}`}>
        {value}
      </div>
      {sublabel && (
        <div className={`mt-1.5 text-xs ${isDark ? 'text-ed-silverDim' : 'text-ed-ash'}`}>
          {sublabel}
        </div>
      )}
    </div>
  )
}

export function LoadingSkeleton({ label = 'Loading telemetry from FastAPI...' }: { label?: string }) {
  return (
    <div className="space-y-4 rounded-2xl border border-ed-darkBorder bg-ed-graphite p-6 text-ed-alabaster">
      <div className="flex items-center gap-3 text-xs font-medium text-ed-silver">
        <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-ed-orange" />
        <span className="font-mono">{label}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-xl border border-ed-darkBorder bg-ed-panelDark"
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
      className="flex flex-col gap-3 rounded-2xl border border-ed-orange/50 bg-ed-burgundyDeep p-5 text-ed-alabaster sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ed-amber" />
        <div>
          <h3 className="font-display text-sm font-bold text-ed-alabaster">{title}</h3>
          <p className="mt-0.5 text-xs text-ed-rosewash/90">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-full border border-ed-amber/60 bg-ed-burgundy px-4 py-1.5 font-mono text-xs font-bold text-ed-paper transition hover:bg-ed-orange hover:text-ed-obsidian"
        >
          Retry
        </button>
      )}
    </div>
  )
}
