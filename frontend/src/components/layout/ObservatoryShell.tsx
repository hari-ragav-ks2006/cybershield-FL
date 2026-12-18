import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  Layers,
  Menu,
  Network,
  Radar,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { API_BASE_URL, getDatabaseHealth, getHealth } from '../../services/api'
import type { DatabaseHealthResponse, HealthResponse } from '../../types/api'
import { StatusPill, type ServiceState } from '../common/ObservatoryUI'

const navItems = [
  { to: '/', label: 'Home', icon: ShieldCheck, end: true },
  { to: '/overview', label: 'Observatory', icon: Activity, end: true },
  { to: '/experiments', label: 'Comparison', icon: BarChart3, end: false },
  { to: '/clients', label: 'Clients', icon: Network, end: false },
  { to: '/models', label: 'Registry', icon: Layers, end: false },
  { to: '/predict', label: 'Predict', icon: Radar, end: false },
]

export interface ObservatoryOutletContext {
  apiState: ServiceState
  dbState: ServiceState
  apiHealth: HealthResponse | null
  dbHealth: DatabaseHealthResponse | null
  lastCheckedAt: string | null
  refreshTelemetry: () => Promise<void>
}

function resolveRouteTitle(pathname: string): string {
  if (pathname === '/') return 'Security Without Sharing'
  if (pathname === '/overview') return 'Observatory Overview'
  if (pathname === '/experiments') return 'Experiment Comparison'
  if (pathname.startsWith('/experiments/')) return 'Experiment Details'
  if (pathname.startsWith('/clients')) return 'Federated Client Analysis'
  if (pathname.startsWith('/models')) return 'Model Registry'
  if (pathname.startsWith('/predict')) return 'Intrusion Prediction'
  return 'Observatory'
}

export function ObservatoryShell() {
  const location = useLocation()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [apiState, setApiState] = useState<ServiceState>('Checking')
  const [dbState, setDbState] = useState<ServiceState>('Checking')
  const [apiHealth, setApiHealth] = useState<HealthResponse | null>(null)
  const [dbHealth, setDbHealth] = useState<DatabaseHealthResponse | null>(null)
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)

  const refreshTelemetry = useCallback(async () => {
    setApiState((prev) => (prev === 'Connected' ? 'Connected' : 'Checking'))
    try {
      const h = await getHealth()
      setApiHealth(h)
      setApiState(h.status === 'ok' ? 'Connected' : 'Unavailable')
      setLastCheckedAt(new Date().toLocaleTimeString())
      try {
        const db = await getDatabaseHealth()
        setDbHealth(db)
        setDbState(db.connected ? 'Connected' : 'Unavailable')
      } catch {
        setDbHealth(null)
        setDbState('Unavailable')
      }
    } catch {
      setApiHealth(null)
      setDbHealth(null)
      setApiState('Disconnected')
      setDbState('Unavailable')
    }
  }, [])

  useEffect(() => {
    refreshTelemetry()
    const timer = window.setInterval(refreshTelemetry, 30000)
    return () => window.clearInterval(timer)
  }, [refreshTelemetry])

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-clip bg-cs-ivory text-cs-charcoal">
        {/* Sticky Editorial Top Pill Header */}
        <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 rounded-full border border-cs-border bg-cs-paper/90 px-4 py-2.5 shadow-soft backdrop-blur-md sm:px-6">
            {/* Brand Signature */}
            <NavLink to="/" className="flex items-center gap-3 focus-visible:rounded-full">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cs-forest text-cs-lime shadow-sm">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div className="leading-tight">
                <div className="font-display text-sm font-bold tracking-tight text-cs-charcoal sm:text-base">
                  CyberShield FL
                </div>
                <div className="hidden font-mono text-[10px] uppercase tracking-wider text-cs-graphite sm:block">
                  Edge-IIoT · Flower FedAvg
                </div>
              </div>
            </NavLink>

            {/* Primary Navigation Links */}
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-cs-charcoal text-cs-paper'
                        : 'text-cs-graphite hover:bg-cs-stone hover:text-cs-charcoal'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            {/* Live Health Status & Action CTA */}
            <div className="flex items-center gap-2.5">
              <div className="hidden items-center gap-2 xl:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cs-border bg-cs-ivory px-2.5 py-1 font-mono text-[10px] text-cs-graphite">
                  <Database className="h-3 w-3 text-cs-forest" />
                  {dbHealth?.dialect ? dbHealth.dialect : 'Store'}
                </span>
                <StatusPill state={apiState} />
              </div>

              <button
                type="button"
                onClick={refreshTelemetry}
                aria-label="Refresh backend status"
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-cs-border bg-cs-ivory text-cs-charcoal transition hover:bg-cs-lime sm:inline-flex"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              <NavLink
                to="/predict"
                className="hidden rounded-full bg-cs-lime px-4 py-1.5 text-xs font-semibold text-cs-charcoal transition hover:brightness-95 md:inline-flex"
              >
                Score Traffic
              </NavLink>

              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-cs-border bg-cs-ivory text-cs-charcoal lg:hidden"
              >
                {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {drawerOpen && (
            <div className="mx-auto mt-2 max-w-[1380px] rounded-3xl border border-cs-border bg-cs-paper p-4 shadow-editorial lg:hidden">
              <nav aria-label="Mobile navigation" className="grid gap-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-cs-charcoal text-cs-paper'
                            : 'text-cs-charcoal hover:bg-cs-stone'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  )
                })}
              </nav>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-cs-border pt-3 text-xs">
                <div className="flex items-center gap-2">
                  <Cpu className="h-3.5 w-3.5 text-cs-forest" />
                  <span className="font-mono text-cs-graphite">API</span>
                  <StatusPill state={apiState} />
                </div>
                <div className="flex items-center gap-2">
                  <Database className="h-3.5 w-3.5 text-cs-forest" />
                  <span className="font-mono text-cs-graphite">
                    DB ({dbHealth?.dialect ?? 'n/a'})
                  </span>
                  <StatusPill state={dbState} />
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Sub-bar context breadcrumb on interior routes */}
        {location.pathname !== '/' && (
          <div className="mx-auto flex max-w-[1380px] items-center justify-between px-4 pt-4 text-[11px] sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 font-mono text-cs-graphite">
              <span className="h-1.5 w-1.5 rounded-full bg-cs-forest" />
              <span className="uppercase tracking-wider">{resolveRouteTitle(location.pathname)}</span>
            </div>
            <div className="hidden font-mono text-cs-graphite sm:block">
              FastAPI endpoint: {API_BASE_URL} · Checked {lastCheckedAt ?? 'just now'}
            </div>
          </div>
        )}

        {/* Main View Outlet */}
        <main className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <Outlet
            context={{
              apiState,
              dbState,
              apiHealth,
              dbHealth,
              lastCheckedAt,
              refreshTelemetry,
            }}
          />
        </main>

        {/* Architectural Footer */}
        <footer className="mt-10 border-t border-cs-border bg-cs-stone/50 px-4 py-8 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1380px] flex-col gap-4 text-xs text-cs-graphite sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-display font-bold text-cs-charcoal">CyberShield FL</span> ·
              Privacy-preserving Edge-IIoT intrusion detection (PyTorch MLP 48→256→128→64→1 · Flower
              FedAvg).
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <span>Backend: {apiHealth ? `${apiHealth.service} v${apiHealth.version}` : apiState}</span>
              <span>DB: {dbHealth?.dialect ?? dbState}</span>
              <span>No raw edge traffic leaves local partitions</span>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  )
}
