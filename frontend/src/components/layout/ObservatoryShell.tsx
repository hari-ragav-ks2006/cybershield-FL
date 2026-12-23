import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { MotionConfig, motion } from 'motion/react'
import { ArrowUpRight, ChevronDown, Menu, RefreshCw, X } from 'lucide-react'
import { getDatabaseHealth, getHealth, reportOnly } from '../../services/api'
import type { DatabaseHealthResponse, HealthResponse } from '../../types/api'
import type { ServiceState } from '../common/ObservatoryUI'
import '../../pages/dashboard.css'

const sections = [['/overview', 'Overview'], ['/experiments', 'Experiments'], ['/clients', 'Clients'], ['/models', 'Models']]

export interface ObservatoryOutletContext {
  revision: number
  recorded: boolean
  apiState: ServiceState
  dbState: ServiceState
  apiHealth: HealthResponse | null
  dbHealth: DatabaseHealthResponse | null
  lastCheckedAt: string | null
  refreshTelemetry: () => Promise<void>
}

export function ObservatoryShell() {
  const location = useLocation()
  const isLanding = location.pathname === '/'
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [apiState, setApiState] = useState<ServiceState>(reportOnly ? 'Disconnected' : 'Checking')
  const [dbState, setDbState] = useState<ServiceState>(reportOnly ? 'Unavailable' : 'Checking')
  const [apiHealth, setApiHealth] = useState<HealthResponse | null>(null)
  const [dbHealth, setDbHealth] = useState<DatabaseHealthResponse | null>(null)
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)


  const navigate = useNavigate()
  const [revision, setRevision] = useState(0)
  const [manualReport, setManualReport] = useState(false)
  const [updating, setUpdating] = useState(false)
  const status = useRef<HTMLDetailsElement>(null)
  const isDetail = location.pathname.startsWith('/experiments/')
  const canReplay = !['/models', '/predict'].includes(location.pathname)
  const connected = apiState === 'Connected' && dbState === 'Connected'
  const recorded = canReplay && (isDetail
    ? reportOnly || new URLSearchParams(location.search).get('source') === 'report'
    : manualReport || !connected)

  const refreshTelemetry = useCallback(async () => {
    setApiState((prev) => (prev === 'Connected' ? 'Connected' : 'Checking'))
    try {
      const h = await getHealth()
      setApiHealth(h)
      setApiState(h.status === 'ok' ? 'Connected' : 'Unavailable')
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
    } finally {
      setLastCheckedAt(new Date().toLocaleTimeString())
    }
  }, [])

  useEffect(() => {
    if (isLanding || reportOnly) return
    refreshTelemetry()
    const timer = window.setInterval(refreshTelemetry, 30000)
    return () => window.clearInterval(timer)
  }, [refreshTelemetry, isLanding])

  useEffect(() => {
    setDrawerOpen(false)
    if (status.current) status.current.open = false
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])


  useEffect(() => {
    function outside(e: PointerEvent) {
      if (status.current && !status.current.contains(e.target as Node)) status.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  async function reconnect() {
    setUpdating(true)
    await refreshTelemetry()
    setManualReport(false)
    setRevision(n => n+1)
    setUpdating(false)
  }
  if (isLanding) return <MotionConfig reducedMotion="user"><Outlet /></MotionConfig>
  return <MotionConfig reducedMotion="user">
    <div className="db-root">
      <header className="db-head" onKeyDown={e => {
        if (e.key === 'Escape') {
          setDrawerOpen(false)
          if (status.current) status.current.open = false
        }
      }}>
        <div className="db-width db-nav">
          <Link to="/" className="db-logo" aria-label="CyberShield FL home">
            <svg width="36" height="40" viewBox="0 0 36 40" aria-hidden="true" fill="currentColor">
      <path d="M18 1 35 7v8q0 15-17 24Q1 30 1 15V7Zm0 4L5 9.6V15q0 12.2 13 19.6Q31 27.2 31 15V9.6Z" fillRule="evenodd"/>
      <path d="M18 8 28 11.5v4q0 9.5-10 16-10-6.5-10-16v-4Zm0 4-6.4 2.3q0 8 6.4 12.6Z" fillRule="evenodd"/>
    </svg>
            <span>CyberShield <i>FL</i></span>
          </Link>
          <nav id="dashboard-navigation" aria-label="Dashboard" data-open={drawerOpen}>
            {sections.map(([path,label]) => <NavLink to={path} key={path} onClick={() => setDrawerOpen(false)}>
              {({isActive}) => <>{label}{isActive && <motion.i layoutId="dashboard-tab" />}</>}
            </NavLink>)}
            <Link className="db-mobile-predict" to="/predict">Prediction <ArrowUpRight size={16}/></Link>
          </nav>
          <div className="db-utilities">
            <details ref={status} className="db-status" onToggle={e => {if (e.currentTarget.open) setDrawerOpen(false)}}>
              <summary><i data-live={!recorded && connected}/>{recorded ? 'Recorded results' : connected ? 'Connected' : reportOnly ? 'Report preview' : apiState === 'Checking' ? 'Connecting' : 'Offline'} <ChevronDown size={13}/></summary>
              <div className="db-popover">
                <strong>{recorded ? 'Experiment report' : 'Service status'}</strong>
                {recorded && <p>Showing the recorded Edge-IIoTset runs from 3 December 2026.</p>}
                {reportOnly ? <p>Live predictions require a configured API and trained checkpoints.</p> : <>
                <dl>
                  <div><dt>API</dt><dd>{apiState}</dd></div>
                  <div><dt>Database</dt><dd>{dbHealth?.dialect ?? dbState}</dd></div>
                  <div><dt>Last check</dt><dd>{lastCheckedAt ?? 'Pending'}</dd></div>
                </dl>
                <button disabled={updating} onClick={reconnect}><RefreshCw size={14} className={updating ? 'animate-spin' : ''}/> {updating ? 'Checking…' : 'Refresh connection'}</button>
                </>}
                {canReplay && connected && <button onClick={() => {
                  setManualReport(!recorded)
                  if (isDetail) navigate('/experiments')
                  if (status.current) status.current.open = false
                }}>{recorded ? 'Use connected experiments' : 'View recorded results'}</button>}
                {isDetail && !connected && !recorded && <Link to="/experiments">View recorded experiments</Link>}
              </div>
            </details>
            <NavLink className="db-action" to="/predict">Try prediction <ArrowUpRight size={16}/></NavLink>
            <button className="db-menu" aria-expanded={drawerOpen} aria-label="Toggle navigation" aria-controls="dashboard-navigation" onClick={() => setDrawerOpen(!drawerOpen)}>{drawerOpen ? <X/> : <Menu/>}</button>
          </div>
        </div>
      </header>
      <main className="db-width db-page">
        <Outlet key={location.pathname + String(recorded) + (location.pathname === '/predict' ? 0 : revision)}
          context={{ revision, apiState, dbState, apiHealth, dbHealth, lastCheckedAt, refreshTelemetry, recorded }} />
      </main>
      <footer className="db-width db-footer"><Link to="/">CyberShield FL</Link><span>Edge-IIoTset · Federated intrusion detection</span></footer>
    </div>
  </MotionConfig>
}
