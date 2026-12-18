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
  if (pathname === '/') return 'Editorial Observatory'
  if (pathname === '/overview') return 'Observatory Command'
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
      <div className="min-h-screen overflow-x-clip bg-ed-alabaster text-ed-charcoal">
        {/* Top Editorial Masthead Navigation */}
        <header className="sticky top-0 z-40 border-b border-ed-hairline bg-ed-alabaster/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            {/* Editorial Emblem */}
            <NavLink to="/" className="flex items-center gap-3 focus-visible:rounded-lg">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ed-burgundy text-ed-paper shadow-sm">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div className="leading-tight">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-sm font-bold tracking-tight text-ed-charcoal sm:text-base">
                    CyberShield
                  </span>
                  <span className="font-serif text-base italic text-ed-burgundy">FL</span>
                </div>
                <div className="hidden font-mono text-[10px] uppercase tracking-widest text-ed-ash sm:block">
                  Astrolabe Research Observatory
                </div>
              </div>
            </NavLink>

            {/* Primary Navigation */}
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-ed-burgundy text-ed-paper'
                        : 'text-ed-ash hover:bg-ed-parchment hover:text-ed-charcoal'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            {/* Status & Quick Predict CTA */}
            <div className="flex items-center gap-2.5">
              <div className="hidden items-center gap-2 xl:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ed-hairline bg-ed-paper px-2.5 py-1 font-mono text-[10px] text-ed-ash">
                  <Database className="h-3 w-3 text-ed-burgundy" />
                  {dbHealth?.dialect ?? 'Store'}
                </span>
                <StatusPill state={apiState} />
              </div>

              <button
                type="button"
                onClick={refreshTelemetry}
                aria-label="Refresh backend status"
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-ed-hairline bg-ed-paper text-ed-charcoal transition hover:border-ed-burgundy hover:text-ed-burgundy sm:inline-flex"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              <NavLink
                to="/predict"
                className="hidden rounded-full bg-ed-charcoal px-4 py-1.5 text-xs font-semibold text-ed-paper transition hover:bg-ed-burgundy md:inline-flex"
              >
                Score Payload
              </NavLink>

              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ed-hairline bg-ed-paper text-ed-charcoal lg:hidden"
              >
                {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {drawerOpen && (
            <div className="border-t border-ed-hairline bg-ed-paper px-4 py-4 shadow-editorial lg:hidden">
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
                        `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-ed-burgundy text-ed-paper'
                            : 'text-ed-charcoal hover:bg-ed-parchment'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  )
                })}
              </nav>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ed-hairline pt-3 text-xs">
                <div className="flex items-center gap-2">
                  <Cpu className="h-3.5 w-3.5 text-ed-burgundy" />
                  <span className="font-mono text-ed-ash">API</span>
                  <StatusPill state={apiState} />
                </div>
                <div className="flex items-center gap-2">
                  <Database className="h-3.5 w-3.5 text-ed-burgundy" />
                  <span className="font-mono text-ed-ash">
                    DB ({dbHealth?.dialect ?? 'n/a'})
                  </span>
                  <StatusPill state={dbState} />
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Sub-bar breadcrumb strip on interior views */}
        {location.pathname !== '/' && (
          <div className="mx-auto flex max-w-[1380px] items-center justify-between px-4 pt-4 text-[11px] sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 font-mono text-ed-ash">
              <span className="h-1.5 w-1.5 rounded-full bg-ed-burgundy" />
              <span className="uppercase tracking-widest">{resolveRouteTitle(location.pathname)}</span>
            </div>
            <div className="hidden font-mono text-ed-ash sm:block">
              FastAPI: {API_BASE_URL} · Checked {lastCheckedAt ?? 'just now'}
            </div>
          </div>
        )}

        {/* Active View Content */}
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

        {/* Editorial Masthead Footer */}
        <footer className="mt-12 border-t border-ed-hairline bg-ed-parchment/70 px-4 py-8 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1380px] flex-col gap-4 text-xs text-ed-ash sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-display font-bold text-ed-charcoal">CyberShield</span>{' '}
              <span className="font-serif italic text-ed-burgundy">FL</span> · Privacy-preserving
              Edge-IIoT intrusion detection (PyTorch MLP 48→256→128→64→1 · Flower FedAvg).
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <span>Backend: {apiHealth ? `${apiHealth.service} v${apiHealth.version}` : apiState}</span>
              <span>DB: {dbHealth?.dialect ?? dbState}</span>
              <span>Raw telemetry isolated per client</span>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  )
}
