import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  Layers,
  Menu,
  Network,
  Radar,
  ShieldCheck,
  X,
} from 'lucide-react'
import { API_BASE_URL, getDatabaseHealth, getHealth } from '../services/api'
import type { DatabaseHealthResponse, HealthResponse } from '../types/api'

const navItems = [
  { to: '/', label: 'Overview', icon: ShieldCheck, end: true },
  { to: '/compare', label: 'Comparison', icon: BarChart3 },
  { to: '/experiments', label: 'Experiment Details', icon: Activity },
  { to: '/clients', label: 'Federated Clients', icon: Network },
  { to: '/models', label: 'Model Registry', icon: Layers },
  { to: '/predict', label: 'Intrusion Detection', icon: Radar },
]

export function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [apiHealth, setApiHealth] = useState<HealthResponse | null>(null)
  const [dbHealth, setDbHealth] = useState<DatabaseHealthResponse | null>(null)
  const [healthError, setHealthError] = useState(false)

  useEffect(() => {
    let active = true
    async function poll() {
      try {
        const [apiRes, dbRes] = await Promise.all([getHealth(), getDatabaseHealth()])
        if (!active) return
        setApiHealth(apiRes)
        setDbHealth(dbRes)
        setHealthError(false)
      } catch {
        if (!active) return
        setHealthError(true)
      }
    }
    poll()
    const timer = window.setInterval(poll, 30000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-panel px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-white">CyberShield FL</div>
              <div className="text-[11px] font-medium text-cyan-400/90">Federated IDS Console</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-surface hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 shadow-sm'
                      : 'border border-transparent text-slate-400 hover:bg-surface/80 hover:text-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="space-y-2.5 rounded-xl border border-edge bg-obsidian/70 p-3 text-xs">
        <div className="font-semibold uppercase tracking-wider text-slate-400">System Telemetry</div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Cpu className="h-3.5 w-3.5 text-cyan-400" />
            API Status
          </span>
          <span
            className={`font-mono font-semibold ${
              healthError || !apiHealth ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {healthError || !apiHealth ? 'OFFLINE' : `OK v${apiHealth.version}`}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Database className="h-3.5 w-3.5 text-cyan-400" />
            DB Dialect
          </span>
          <span
            className={`font-mono font-semibold ${
              dbHealth?.connected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {dbHealth ? `${dbHealth.dialect}` : '—'}
          </span>
        </div>
        <div className="truncate border-t border-edge/60 pt-2 font-mono text-[10px] text-slate-500">
          {API_BASE_URL}
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-obsidian text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-edge lg:block">{SidebarContent}</aside>

      {/* Mobile overlay drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-edge">{SidebarContent}</aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-edge bg-panel/80 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <span className="font-bold text-white">CyberShield FL</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg border border-edge bg-surface p-2 text-slate-200 hover:border-cyan-500/50"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
