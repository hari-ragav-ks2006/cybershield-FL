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
  { to: '/', label: 'Observatory', icon: ShieldCheck, end: true },
  { to: '/experiments', label: 'Comparison', icon: BarChart3, end: false },
  { to: '/clients', label: 'Client Topology', icon: Network, end: false },
  { to: '/models', label: 'Model Registry', icon: Layers, end: false },
  { to: '/predict', label: 'Threat Analysis', icon: Radar, end: false },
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
  if (pathname === '/') return 'Overview'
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

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-obs-base">
      <div>
        <div className="flex items-center justify-between border-b border-obs-border px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-obs-cyan/40 bg-obs-cyan/10 text-obs-cyan">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold tracking-tight text-white">
                CyberShield FL
              </div>
              <div className="text-[11px] text-obs-muted">Security Observatory</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded p-1.5 text-obs-muted hover:bg-obs-elevated hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-md border px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-obs-cyan/40 bg-obs-cyan/10 text-white'
                      : 'border-transparent text-obs-muted hover:bg-obs-elevated/70 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0 text-obs-cyan" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-obs-border p-4 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-white">Live Service Status</span>
          <button
            type="button"
            onClick={refreshTelemetry}
            className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] text-obs-muted hover:bg-obs-elevated hover:text-white"
            aria-label="Refresh backend status"
          >
            <RefreshCw className="h-3 w-3" />
            Check
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-obs-muted">
              <Cpu className="h-3.5 w-3.5 text-obs-cyan" />
              FastAPI
            </span>
            <StatusPill state={apiState} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-obs-muted">
              <Database className="h-3.5 w-3.5 text-obs-cyan" />
              DB {dbHealth?.dialect ? `(${dbHealth.dialect})` : ''}
            </span>
            <StatusPill state={dbState} />
          </div>
        </div>

        <div className="border-t border-obs-border/80 pt-2 font-mono text-[10px] text-obs-dim">
          <div className="truncate">{API_BASE_URL}</div>
          <div className="tabular mt-0.5">
            {lastCheckedAt ? `Checked ${lastCheckedAt}` : 'Waiting for check'}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen bg-obs-void text-obs-ink">
        {/* Desktop Navigation Rail */}
        <aside className="hidden w-64 shrink-0 border-r border-obs-border lg:block">
          {SidebarContent}
        </aside>

        {/* Mobile / Tablet Slide-over Navigation */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/75"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-64 border-r border-obs-border bg-obs-base">
              {SidebarContent}
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
          {/* Context Header Strip */}
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-obs-border bg-obs-base/95 px-4 py-3 backdrop-blur-sm sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="rounded border border-obs-border bg-obs-panel p-2 text-white hover:border-obs-cyan/50 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-xs">
                <Activity className="h-3.5 w-3.5 text-obs-cyan" />
                <span className="font-mono uppercase tracking-wider text-obs-muted">
                  CyberShield FL
                </span>
                <span className="text-obs-dim">/</span>
                <span className="font-medium text-white">
                  {resolveRouteTitle(location.pathname)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden font-mono text-[11px] text-obs-muted sm:inline">
                API:
              </span>
              <StatusPill state={apiState} />
              <span className="hidden font-mono text-[11px] text-obs-muted md:inline">
                DB{dbHealth?.dialect ? ` (${dbHealth.dialect})` : ''}:
              </span>
              <span className="hidden md:inline-flex">
                <StatusPill state={dbState} />
              </span>
            </div>
          </header>

          <main className="observatory-grid mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet
              context={
                {
                  apiState,
                  dbState,
                  apiHealth,
                  dbHealth,
                  lastCheckedAt,
                  refreshTelemetry,
                } satisfies ObservatoryOutletContext
              }
            />
          </main>

          {/* Deliberate Mobile Bottom Navigation Bar */}
          <nav
            aria-label="Mobile quick navigation"
            className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-obs-border bg-obs-base/95 backdrop-blur-sm lg:hidden"
          >
            {navItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-medium ${
                      isActive ? 'text-obs-cyan' : 'text-obs-muted hover:text-white'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate">{item.label.split(' ')[0]}</span>
                </NavLink>
              )
            })}
          </nav>
        </div>
      </div>
    </MotionConfig>
  )
}
