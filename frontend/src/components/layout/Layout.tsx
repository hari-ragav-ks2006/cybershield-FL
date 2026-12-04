import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Layers,
  Menu,
  Network,
  Radar,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react'
import { API_BASE_URL, getDatabaseHealth, getHealth } from '../../services/api'
import type { DatabaseHealthResponse, HealthResponse } from '../../types/api'
import { StatusTag, type ServiceState } from '../common/SwissUI'

const navItems = [
  { to: '/', folio: '01', label: 'Overview', icon: Shield, end: true },
  { to: '/experiments', folio: '02', label: 'Experiments', icon: BarChart3 },
  { to: '/clients', folio: '03', label: 'Client Analysis', icon: Network },
  { to: '/models', folio: '04', label: 'Model Registry', icon: Layers },
  { to: '/predict', folio: '05', label: 'Prediction', icon: Radar },
]

export interface SystemOutletContext {
  apiState: ServiceState
  dbState: ServiceState
  apiHealth: HealthResponse | null
  dbHealth: DatabaseHealthResponse | null
  lastCheckedAt: string | null
  refreshTelemetry: () => Promise<void>
}

export function Layout() {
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

  const SidebarBody = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center bg-[#171717] text-white">
              <Activity className="h-4 w-4 text-[#FF4F00]" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#171717]">CyberShield FL</div>
              <div className="text-[11px] text-[#737373]">Edge-IIoTset IDS</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="p-1 text-[#737373] hover:text-[#171717] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="divide-y divide-[#E5E5E5] border-b border-[#E5E5E5]">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between px-5 py-3.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-l-4 border-[#FF4F00] bg-[#F7F7F8] font-semibold text-[#171717]'
                      : 'border-l-4 border-transparent text-[#737373] hover:bg-[#F7F7F8] hover:text-[#171717]'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                <span className="tabular text-xs text-[#737373]">{item.folio}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#E5E5E5] p-5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#171717]">Runtime Status</span>
          <button
            type="button"
            onClick={refreshTelemetry}
            className="inline-flex items-center gap-1 text-[#737373] hover:text-[#171717]"
            title="Refresh health checks"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#737373]">API</span>
            <StatusTag state={apiState} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#737373]">
              Database {dbHealth?.dialect ? `(${dbHealth.dialect})` : ''}
            </span>
            <StatusTag state={dbState} />
          </div>
        </div>

        <div className="border-t border-[#E5E5E5] pt-2 text-[11px] text-[#737373]">
          <div className="truncate">{API_BASE_URL}</div>
          <div className="tabular mt-0.5">
            {lastCheckedAt ? `Checked ${lastCheckedAt}` : 'No successful check yet'}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#F7F7F8] text-[#171717]">
      <aside className="hidden w-64 shrink-0 border-r border-[#E5E5E5] lg:block">{SidebarBody}</aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/30" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 w-64 border-r border-[#E5E5E5] bg-white">
            {SidebarBody}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[#E5E5E5] bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#FF4F00]" />
            <span className="text-sm font-bold text-[#171717]">CyberShield FL</span>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="border border-[#E5E5E5] p-1.5 text-[#171717]"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-8 lg:py-8">
          <Outlet
            context={
              {
                apiState,
                dbState,
                apiHealth,
                dbHealth,
                lastCheckedAt,
                refreshTelemetry,
              } satisfies SystemOutletContext
            }
          />
        </main>
      </div>
    </div>
  )
}
