import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowRight, ArrowUpRight, Crosshair, Database, Layers3, Network, Pause, Play, Rotate3D, RotateCcw } from 'lucide-react'
import { usePrefersReducedMotion } from '../../utils/webgl'
import { anchors, contributions, totalSamples } from '../../pages/landingData'

const beats = [0, .32, .62, .965]
const names = ['Start', 'Local training', 'FedAvg', 'Global model']
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const percentage = (n: number) => (100 * n).toFixed(2) + '%'
const count = (n: number) => n.toLocaleString('en-US')

export function ShieldStory() {
  const scroll = useRef<HTMLElement>(null)
  const pin = useRef<HTMLDivElement>(null)
  const [shot, setShot] = useState(0)
  const [selected, select] = useState(0)
  const [iid, setIid] = useState(false)
  const [interactive, setInteractive] = useState(false)
  const clients = contributions[Number(iid)]
  const client = clients[selected]
  const travel = useRef(1)
  const origin = useRef(0)
  const stage = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const [paused, setPaused] = useState(reduced)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const state = useRef({ yaw: 0, pitch: 0, paused, progress: 0, selected, iid, reduced })
  useEffect(() => { setPaused(reduced) }, [reduced])
  useEffect(() => {
    Object.assign(state.current, { selected, iid, paused, reduced })
  }, [selected, iid, paused, reduced])
  useEffect(() => {
    const node = stage.current
    if (!node) return
    let mounted = true
    let cleanup: (() => void) | undefined
    import('./shieldRenderer').then(({ mountShield }) => {
      if (mounted) cleanup = mountShield(node, state.current, () => setReady(true), () => setFailed(true))
    }).catch(() => { if (mounted) setFailed(true) })
    return () => { mounted = false; cleanup?.() }
  }, [])

  // The browser owns scrolling. One damped playhead synchronizes the camera,
  // captions and timeline in both directions, including navigation jumps.
  useEffect(() => {
    const container = scroll.current!, panel = pin.current!
    const nav = document.querySelector<HTMLElement>('.cs-header')!
    let showing: boolean | undefined
    let goal = 0, progress = 0, frame = 0, stamp = 0, previous = -1
    function paint(now: number) {
      const dt = Math.min(.06, (now - stamp) / 1000)
      stamp = now
      progress += (goal - progress) * (1 - Math.exp(-dt * 12))
      if (Math.abs(progress - goal) < .0004 || reduced) progress = goal
      const current = progress < .105 ? 0 : progress < .435 ? 1 : progress < .79 ? 2 : 3
      const position = reduced ? beats[current] : progress
      state.current.progress = position
      if (previous !== current) {
        state.current.yaw = state.current.pitch = 0
        setShot(current)
        previous = current
      }
      const next = position > .276 && position < .756
      if (next !== showing) { showing = next; setInteractive(next) }
      panel.style.setProperty('--progress', position * 100 + '%')
      frame = progress === goal ? 0 : requestAnimationFrame(paint)
    }
    function update() {
      const target = clamp((window.scrollY - origin.current) / travel.current)
      if (target === goal && previous !== -1) return
      goal = target
      if (!frame) frame = requestAnimationFrame(paint)
    }
    function measure() {
      const top = Math.min(nav.offsetHeight, innerHeight - panel.offsetHeight)
      panel.style.top = top + 'px'
      origin.current = container.getBoundingClientRect().top + window.scrollY - top
      travel.current = Math.max(1, container.offsetHeight - panel.offsetHeight)
      container.style.setProperty('--anchor', (travel.current * beats[1] - top + nav.offsetHeight) + 'px')
      update()
    }
    const resize = new ResizeObserver(measure)
    resize.observe(panel)
    resize.observe(container)
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', measure)
      resize.disconnect()
    }
  }, [reduced])

  function jump(index: number) {
    window.scrollTo({ top: index ? origin.current + beats[index] * travel.current : 0, behavior: reduced ? 'instant' : 'smooth' })
  }
  const reset = () => { state.current.yaw = state.current.pitch = 0 }
  return <section ref={scroll} className="cs-journey" aria-label="How five networks train one model">
    <div id="method" className="cs-marker"/>
    <div className="cs-pin" ref={pin} data-shot={shot}>
      <div className="cs-hero">
        <div className="cs-wrap cs-grid">
          <div className="cs-narrative">
            <div className="cs-copy" aria-hidden={shot !== 0}>
            <span className="cs-kicker">Federated intrusion detection</span>
            <h1>Shared defense.<br/><em>Private data.</em></h1>
            <p>Five simulated IoT networks train a shared model to detect attacks. They exchange model updates while keeping raw traffic local.</p>
            <div className="cs-actions">
              <Link to="/predict" tabIndex={shot ? -1 : 0} className="cs-primary">Try prediction <ArrowUpRight size={19}/></Link>
              <button tabIndex={shot ? -1 : 0} onClick={() => jump(1)}>Scroll to explore <ArrowDown size={17}/></button>
            </div>
          </div>

            {shot > 0 && <div key={shot} className="cs-shot">
              <span className="cs-kicker">0{shot} / 03 &nbsp; {names[shot]}</span>
              {shot === 1 && <>
                <h2>Five networks.<br/><em>Five local models.</em></h2>
                <p>Each client trains its own copy of the model. Traffic stays on the client, even as the five models learn together.</p>
                <div className="cs-inspect" aria-live="polite">
                  <b>Client 0{selected + 1}</b><span>{count(client.samples)} training records</span>
                </div>
              </>}
              {shot === 2 && <>
                <h2>Every update<br/><em>has a weight.</em></h2>
                <p>FedAvg weights each update by its share of the training records. Switch the data split to see the weights change.</p>
                <div className="cs-switch" role="group" aria-label="Training data split">
                  <button onClick={() => setIid(false)} aria-pressed={!iid}>Non-IID</button>
                  <button onClick={() => setIid(true)} aria-pressed={iid}>IID</button>
                </div>
                <div className="cs-equation" aria-live="polite">
                  Client 0{selected+1} &nbsp; {count(client.samples)} / {count(totalSamples)} <strong>= {percentage(client.weight)}</strong>
                </div>
              </>}
              {shot === 3 && <>
                <h2>One shared<br/><em>defense.</em></h2>
                <p>The coordinator combines the five updates into a global model and sends it back to every client for the next round.</p>
                <div className="cs-inspect"><b>{iid ? '87.87%' : '90.09%'}</b><span>{iid ? 'IID' : 'Non-IID'} test accuracy after training</span></div>
                <a className="cs-inline" href="#results">Compare results <ArrowDown size={16}/></a>
              </>}
            </div>}
          </div>
          <div className="cs-art">
            <div className="cs-shadow" />
            <div ref={stage} className="cs-stage" role="group"
              tabIndex={failed || interactive ? -1 : 0} aria-label={failed || interactive ? "Five client layers" : "Five layers of the CyberShield model. Drag or use arrow keys to rotate. Press Home to reset."}
              onKeyDown={e => {
                if (interactive || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
                e.preventDefault()
                if (e.key === 'Home') reset()
                if (e.key === 'ArrowLeft') state.current.yaw -= .2
                if (e.key === 'ArrowRight') state.current.yaw += .2
                if (e.key === 'ArrowUp') state.current.pitch -= .15
                if (e.key === 'ArrowDown') state.current.pitch += .15
              }}>
              {(!ready || failed) && !interactive && <img src="/shield.png" alt="A burgundy shield made of five layers with brass edges" />}
            </div>

            <div className="cs-hotspots" data-visible={interactive} data-flat={failed || !ready}>
              {clients.map(({ samples, weight }, i) => <button key={i} style={{left: anchors[i][0]*100 + '%', top: anchors[i][1]*100 + '%'}} tabIndex={interactive ? 0 : -1}
                aria-pressed={selected === i} onClick={() => select(i)}
                aria-label={'Client 0' + (i + 1) + ', ' + count(samples) + ' records, ' + percentage(weight) + ' weight'}>
                <span>Client 0{i + 1}</span><b>{shot === 2 ? percentage(weight) : count(samples)}</b>
              </button>)}
              <span className="cs-center">{shot === 2 ? 'FedAvg' : 'Server'}</span>
            </div>
            {ready && !failed && <div className="cs-tools">
              {interactive ? <span>Select a shield</span> : <span><Rotate3D size={17} /> Drag to rotate</span>}
              <button onClick={() => jump(shot === 3 ? 0 : shot + 1)}>
                {shot === 0 ? <Layers3 size={16}/> : <ArrowRight size={16}/>}
                {['Separate layers','Combine updates','Merge layers','Back to start'][shot]}
              </button>
              <button aria-label={paused ? 'Play motion' : 'Pause motion'} title={paused ? 'Play motion' : 'Pause motion'} onClick={() => setPaused(!paused)}>
                {paused ? <Play size={15}/> : <Pause size={15}/>}
              </button>
              {!interactive && <button aria-label="Reset view" title="Reset view" onClick={reset}><RotateCcw size={15}/></button>}
            </div>}
          </div>
        </div>
      </div>
      <div className="cs-base">
      <div className="cs-facts"><dl className="cs-wrap">
        <div><Database/><dt>Traffic records</dt><dd>2.22M</dd></div>
        <div><Network/><dt>Simulated clients</dt><dd>5</dd></div>
        <div><Layers3/><dt>Input features</dt><dd>48</dd></div>
        <div><Crosshair/><dt>Non-IID accuracy</dt><dd>90.09%</dd></div>
      </dl></div>

        {shot > 0 && <div className="cs-timeline cs-wrap">
          {names.map((name, index) => <button key={name} aria-current={shot === index ? 'step' : undefined}
            onClick={() => jump(index)}>{name}</button>)}
          <a href="#results">Results <ArrowDown size={14}/></a>
        </div>}
      </div>
    </div>
  </section>
}
