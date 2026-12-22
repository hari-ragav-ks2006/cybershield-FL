import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUp, ArrowUpRight, Menu, X } from 'lucide-react'
import { ShieldStory } from '../components/three/ShieldScene'
import { getExperimentComparison } from '../services/api'
import { benchmark, partitions } from './landingData'
import './landing.css'
import '../components/three/shieldStory.css'

const links = [['home', 'Home'], ['method', 'How it works'], ['results', 'Results'], ['clients', 'Clients']]
const measures = ['Accuracy', 'Precision', 'Recall', 'F1 score', 'ROC-AUC']
const descriptions = [
  'The share of test records the model classified correctly.',
  'Of the records flagged as malicious, the share that were attacks.',
  'The share of actual attacks the model detected.',
  'A single score that balances precision and recall.',
  'How well the model separates attacks from benign traffic across thresholds.',
]

function Brand() {
  return <a href="#home" className="cs-brand" aria-label="CyberShield FL home">
    <svg width="36" height="40" viewBox="0 0 36 40" aria-hidden="true" fill="currentColor">
      <path d="M18 1 35 7v8q0 15-17 24Q1 30 1 15V7Zm0 4L5 9.6V15q0 12.2 13 19.6Q31 27.2 31 15V9.6Z" fillRule="evenodd"/>
      <path d="M18 8 28 11.5v4q0 9.5-10 16-10-6.5-10-16v-4Zm0 4-6.4 2.3q0 8 6.4 12.6Z" fillRule="evenodd"/>
    </svg>
    <span>CyberShield <i>FL</i></span>
  </a>
}

function Masthead() {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('home')
  useEffect(() => {
    function sync() {
      const hit = links.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < innerHeight * .45)
      const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2
      setCurrent(atEnd ? 'clients' : hit[hit.length - 1]?.[0] ?? 'home')
    }
    sync()
    window.addEventListener('scroll', sync, { passive: true })
    return () => window.removeEventListener('scroll', sync)
  }, [])
  return <header className="cs-header" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
    <div className="cs-wrap cs-nav">
      <Brand />
      <nav id="cs-links" aria-label="Main navigation" data-open={open}>
        {links.map(([id, name]) => <a key={id} href={'#' + id} aria-current={current === id ? 'location' : undefined}
          onClick={() => setOpen(false)}>{name}</a>)}
      </nav>
      <Link className="cs-open" to="/overview">Open dashboard <ArrowUpRight size={17}/></Link>
      <button className="cs-menu" aria-controls="cs-links" aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
    </div>
  </header>
}

function Results() {
  const [metric, setMetric] = useState(0)
  const [live, setLive] = useState<typeof benchmark | null>(null)
  useEffect(() => {
    let current = true
    getExperimentComparison().then(({ experiments }) => {
      if (!current) return
      const rows = benchmark.map(row => {
        const result = experiments.find(e => e.experiment_type.replace(/^federated_/, '') === row.type)
        if (!result) return null
        const scores = [result.test_accuracy, result.test_precision, result.test_recall, result.test_f1, result.test_roc_auc]
        return scores.every((v): v is number => v != null && Number.isFinite(v)) ? {...row, scores} : null
      })
      if (rows.every((row): row is typeof benchmark[number] => row !== null)) setLive(rows)
    }).catch(() => { /* The published report is available offline. */ })
    return () => { current = false }
  }, [])
  return <section className="cs-dark" id="results"><div className="cs-wrap cs-section cs-split">
    <div><span className="cs-kicker">Results</span><h2>How the models <em>compare.</em></h2>
      <p>{live ? 'Test scores from the experiment registry.' : 'Recorded results on 340,231 held-out Edge-IIoTset samples.'} The IID split gives clients similar traffic profiles. The non-IID split gives each one a different mix.</p>
      <Link className="cs-inline" to="/experiments">Compare experiments <ArrowUpRight size={18}/></Link>
    </div>
    <div className="cs-results">
      <div className="cs-choices">{measures.map((m,i) => <button key={m} aria-pressed={metric === i} onClick={() => setMetric(i)}>{m}</button>)}</div>
      <div aria-live="polite">
        {(live ?? benchmark).map(row => <div className="cs-result" key={row.type}>
          <span>{row.label}</span><strong>{metric < 3 ? (row.scores[metric]*100).toFixed(2)+'%' : row.scores[metric].toFixed(4)}</strong>
          <div><i style={{width: row.scores[metric]*100+'%'}} /></div>
        </div>)}
        <p>{descriptions[metric]}</p>
      </div>
    </div>
  </div></section>
}

function Clients() {
  const [client, setClient] = useState(0)
  const selected = partitions[client]
  return <section className="cs-wrap cs-section cs-split" id="clients">
    <div><span className="cs-kicker">Client profiles</span><h2>Five different <em>networks.</em></h2>
      <p>Each simulated client sees a different mix of normal traffic and attacks. Select a client to explore its share of the non-IID training data.</p>
      <Link className="cs-inline" to="/clients">Explore clients <ArrowUpRight size={18}/></Link>
    </div>
    <div className="cs-partitions">
      {partitions.map(({samples},i) => <button key={i} onClick={() => setClient(i)} aria-pressed={i === client}>
        <span>Client 0{i+1}</span><span><i style={{width:samples/824662*100+'%'}}/></span><b>{samples.toLocaleString('en-US')}</b>
      </button>)}
      <p aria-live="polite">Client 0{client+1} · {selected.benign.toFixed(2)}% benign · {(100-selected.benign).toFixed(2)}% malicious</p>
    </div>
  </section>
}

export function LandingPage() {
  return <div className="cs-site" id="home">
    <Masthead/>
    <main>
      <ShieldStory/>
      <Results/><Clients/>
    </main>
    <footer><div className="cs-wrap"><Brand/><Link to="/models">Model registry <ArrowUpRight size={16}/></Link>
      <a href="#home">Back to top <ArrowUp size={16}/></a></div></footer>
  </div>
}
