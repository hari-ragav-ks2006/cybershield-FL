import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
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
  { to: '/', label: 'Astrolabe', icon: ShieldCheck, end: true },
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
  if (pathname === '/') return 'Federated Astrolabe'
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
  const isLanding = location.pathname === '/'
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
      <div className="min-h-screen overflow-x-clip bg-ed-obsidian text-ed-alabaster">
        {/* Obsidian & Burgundy Masthead Bar */}
        <header className="sticky top-0 z-50 border-b border-ed-darkBorder bg-ed-obsidian/90 backdrop-blur-lg">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-10">
            <NavLink to="/" className="flex items-center gap-3 focus-visible:rounded-lg">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-ed-claret/60 bg-ed-burgundy text-ed-paper shadow-glowBurgundy">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div className="leading-tight">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-sm font-bold tracking-tight text-ed-alabaster sm:text-base">
                    CyberShield
                  </span>
                  <span className="font-serif text-lg italic text-ed-amber">FL</span>
                </div>
                <div className="hidden font-mono text-[9px] uppercase tracking-[0.18em] text-ed-silverDim sm:block">
                  Astrolabe Research Platform
                </div>
              </div>
            </NavLink>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `relative rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors ${
                      isActive
                        ? 'text-ed-paper'
                        : 'text-ed-silverDim hover:bg-ed-panelDark hover:text-ed-alabaster'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="primary-nav-active-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 z-0 rounded-full bg-ed-burgundy shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2.5">
              <div className="hidden items-center gap-2 xl:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ed-darkBorder bg-ed-graphite px-2.5 py-1 font-mono text-[10px] text-ed-silver">
                  <Database className="h-3 w-3 text-ed-amber" />
                  {dbHealth?.dialect ?? 'Store'}
                </span>
                <StatusPill state={apiState} dark />
              </div>

              <button
                type="button"
                onClick={refreshTelemetry}
                aria-label="Refresh backend status"
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-ed-darkBorder bg-ed-graphite text-ed-silver transition hover:border-ed-amber hover:text-ed-amber sm:inline-flex"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              <NavLink
                to="/predict"
                className="hidden rounded-full bg-ed-orange px-4 py-1.5 font-sans text-xs font-bold text-ed-obsidian transition hover:bg-ed-amber md:inline-flex"
              >
                Score Payload
              </NavLink>

              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ed-darkBorder bg-ed-graphite text-ed-alabaster lg:hidden"
              >
                {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {drawerOpen && (
            <div className="border-t border-ed-darkBorder bg-ed-graphite px-4 py-4 shadow-editorial lg:hidden">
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
                        `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
                          isActive
                            ? 'bg-ed-burgundy text-ed-paper'
                            : 'text-ed-silver hover:bg-ed-panelDark hover:text-ed-alabaster'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  )
                })}
              </nav>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ed-darkBorder pt-3 text-xs">
                <div className="flex items-center gap-2">
                  <Cpu className="h-3.5 w-3.5 text-ed-amber" />
                  <span className="font-mono text-ed-silverDim">API</span>
                  <StatusPill state={apiState} dark />
                </div>
                <div className="flex items-center gap-2">
                  <Database className="h-3.5 w-3.5 text-ed-amber" />
                  <span className="font-mono text-ed-silverDim">
                    DB ({dbHealth?.dialect ?? 'n/a'})
                  </span>
                  <StatusPill state={dbState} dark />
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Sub-bar context breadcrumb on interior routes */}
        {!isLanding && (
          <div className="border-b border-ed-darkBorder/60 bg-ed-graphite/60">
            <div className="mx-auto flex max-w-[1400px] items-center justify-between px-4 py-2.5 text-[11px] sm:px-6 lg:px-10">
              <div className="flex items-center gap-2 font-mono text-ed-silver">
                <span className="h-1.5 w-1.5 rounded-full bg-ed-orange" />
                <span className="uppercase tracking-widest">
                  {resolveRouteTitle(location.pathname)}
                </span>
              </div>
              <div className="hidden font-mono text-ed-silverDim sm:block">
                API: {API_BASE_URL} · Synced {lastCheckedAt ?? 'just now'}
              </div>
            </div>
          </div>
        )}

        {/* Active Route Surface */}
        <AnimatePresence mode="wait">
          <motion.main
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className={
              isLanding
                ? 'w-full'
                : 'mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10'
            }
          >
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
          </motion.main>
        </AnimatePresence>

        {/* Contrasting Deep Charcoal Technical Footer */}
        <footer className="border-t border-ed-darkBorder bg-ed-obsidian px-4 py-10 sm:px-6 lg:px-10">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-4 text-xs text-ed-silverDim sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-display font-bold text-ed-alabaster">CyberShield</span>{' '}
              <span className="font-serif italic text-ed-amber">FL</span> · Privacy-preserving
              Edge-IIoT intrusion detection (PyTorch MLP 48→256→128→64→1 · Flower FedAvg).
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <span>Backend: {apiHealth ? `${apiHealth.service} v${apiHealth.version}` : apiState}</span>
              <span>DB: {dbHealth?.dialect ?? dbState}</span>
              <span>Raw telemetry isolated per edge client</span>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  )
}
