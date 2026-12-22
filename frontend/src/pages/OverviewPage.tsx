import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, Download, ShieldCheck } from 'lucide-react'
import type { ObservatoryOutletContext } from '../components/layout/ObservatoryShell'
import { ClientGlobe } from '../components/three/ClientGlobe'
import { RoundChart, type ChartMetric } from '../components/common/RoundChart'
import { ErrorNotice, LoadingSkeleton } from '../components/common/ObservatoryUI'
import { formatDuration, formatNum, formatPct, formatTypeLabel } from '../constants/features'
import { useReportQuery, useResearch } from '../services/useResearch'
import { extractErrorMessage } from '../services/api'
import type { ExperimentClientsResponse, ExperimentSummary, RoundMetric } from '../types/api'

const indicators = [
  ['test_accuracy','Accuracy','accuracy'],
  ['test_precision','Precision','precision'],
  ['test_recall','Recall','recall'],
  ['test_f1','F1 score','f1_score'],
] as const

function Dial({value}:{value:number}) {
  return <svg className="db-dial" viewBox="0 0 70 60" aria-hidden="true">
    {Array.from({length:41},(_,i)=><path key={i} transform={'rotate('+(-130+i*6.5)+' 35 35)'}
      stroke={i/41<value ? 'currentColor' : '#d8d1c5'} strokeWidth={i%5===0?2.3:1.75} d={i%5===0?'M35 2V13':'M35 3V10'}/>)}
    <circle cx="35" cy="35" r="3" fill="currentColor"/>
    <path d="M33 35L35 16L37 35Z" fill="currentColor" style={{transformOrigin:'35px 35px', transform:'rotate('+(-130+value*260)+'deg)',transition:'transform .6s ease'}}/>
  </svg>
}

function downloadReport(experiments:ExperimentSummary[], recorded:boolean) {
  const fields=['experiment_type','total_clients','total_rounds','best_round','test_accuracy','test_precision','test_recall','test_f1','test_roc_auc','test_pr_auc','test_loss','training_duration_seconds'] as const
  const csv=[fields.join(','),...experiments.map(e=>fields.map(k=>String(e[k]??'').replace(/[^a-zA-Z0-9_.-]/g,'')).join(','))].join('\r\n')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  link.download='CyberShield-'+(recorded?'recorded':'connected')+'-experiments.csv'
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

const typeOf=(e:ExperimentSummary)=>e.experiment_type.replace(/^federated_/,'')
type History={id:number; clients:ExperimentClientsResponse; rounds:RoundMetric[]}

export function OverviewPage() {
  const source=useResearch()
  const query=useReportQuery()
  const {recorded}=useOutletContext<ObservatoryOutletContext>()
  const [runs,setRuns]=useState<ExperimentSummary[]|null>(null)
  const [split,changeSplit]=useState('non_iid')
  const [history,setHistory]=useState<History|null>(null)
  const [chart,changeChart]=useState<ChartMetric>('accuracy')
  const [index,select]=useState(0)
  const [error,fail]=useState('')
  const [version,retry]=useState(0)
  const selected=runs?.find(e=>typeOf(e)===split)
  const baseline=runs?.find(e=>typeOf(e)==='centralized')
  useEffect(()=>{
    let active=true
    fail('')
    source.getExperiments({limit:50}).then(({items})=>{
      if(!active) return
      setRuns(items)
      const first = items.find(e=>e.total_clients>1)
      if (first) changeSplit(s=>items.some(e=>typeOf(e)===s)?s:typeOf(first))
    }).catch(err=>{if(active) fail(extractErrorMessage(err))})
    return ()=>{active=false}
  },[source,version])
  useEffect(()=>{
    if(!selected) return
    let active=true
    fail('')
    Promise.all([source.getExperimentClients(selected.id,{limit:200}),source.getExperimentRounds(selected.id,{limit:200})])
      .then(([clients,{items}])=>{
        if(!active) return
        const rounds=items.filter(r=>r.round_number>0).sort((a,b)=>a.round_number-b.round_number)
        select(Math.max(0,rounds.length-1))
        setHistory({id:selected.id,clients,rounds})
      }).catch(err=>{if(active) fail(extractErrorMessage(err))})
    return ()=>{ active=false }
  },[selected,source,version])
  const loaded=history && selected?.id===history.id ? history : null
  return <div className="db-overview">
    <div className="db-title">
      <div>
        <span className="db-kicker">Edge-IIoTset &nbsp; / &nbsp; Federated learning</span>
        <h1>Model <em>overview</em></h1>
      </div>
      <div className="db-toolbar">
        <div className="db-segment" role="group" aria-label="Client distribution">
          {['non_iid','iid'].map(key=><button key={key} disabled={!runs?.some(e=>typeOf(e)===key)}
            aria-pressed={key===split} onClick={()=>changeSplit(key)}>{key==='iid'?'IID':'Non-IID'}</button>)}
        </div>
        <button className="db-download" disabled={!runs?.length} onClick={()=>runs && downloadReport(runs,recorded)}><Download size={16}/> Export CSV</button>
      </div>
    </div>
    {error && <ErrorNotice message={error} onRetry={()=>retry(v=>v+1)}/>}
    {!runs && !error && <LoadingSkeleton/>}
    {runs && !selected && <div className="db-panel db-empty">No federated experiments are available. Choose recorded results from the connection menu to explore the published runs.</div>}
    {selected && <>
      <section className="db-indicators" aria-label="Test scores compared with the centralized baseline">
        {indicators.map(([key,label,metric])=>{
          const value=selected[key], comparison=baseline?.[key]
          const diff=comparison!=null && value!=null ? (value-comparison)*100 : null
          return <button key={key} onClick={()=>changeChart(metric)} aria-pressed={chart===metric}
            title={'Show validation '+label.toLowerCase()+' by round. Differences are in percentage points against centralized training.'}>
            <span className="db-tilelabel">{label}<span>Test</span></span>
            <strong>{formatPct(value)}</strong>
            {value!=null && <Dial value={value}/>}
            <small>{diff!=null ? <><b data-up={diff>=0}>{diff>=0?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>}{Math.abs(diff).toFixed(2)} pp</b> vs centralized</>:'Test split'}</small>
          </button>
        })}
      </section>
      {loaded?<div className="db-focus">
        <ClientGlobe data={loaded.clients} split={split} round={loaded.rounds[index]?.round_number ?? selected.total_rounds}/>
        <RoundChart key={selected.id} rounds={loaded.rounds} metric={chart} changeMetric={changeChart} selected={index} select={select}/>
      </div>:!error && <LoadingSkeleton/>}
    </>}
    {runs && runs.length>0 && <section className="db-ledger db-panel">
      <div className="db-panelhead"><h2>Experiment results</h2>
        <Link to="/experiments">Compare runs <ArrowRight size={16}/></Link>
      </div>
      <div className="db-scroll">
        <table>
          <thead><tr><th>Experiment</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1 score</th><th>ROC-AUC</th><th>PR-AUC</th><th>Loss</th><th>Duration</th><th aria-label="Details"/></tr></thead>
          <tbody>{runs.map(run=><tr key={run.id} data-active={run.id===selected?.id}>
            <th scope="row"><Link to={'/experiments/'+run.id+query} title={run.experiment_name}>
              <i data-split={typeOf(run)}/>{formatTypeLabel(run.experiment_type)}{runs.filter(e=>e.experiment_type===run.experiment_type).length>1?' #'+run.id:''}
            </Link></th>
            <td>{formatPct(run.test_accuracy)}</td><td>{formatPct(run.test_precision)}</td>
            <td>{formatPct(run.test_recall)}</td><td>{formatNum(run.test_f1)}</td>
            <td>{formatNum(run.test_roc_auc)}</td><td>{formatNum(run.test_pr_auc)}</td>
            <td>{formatNum(run.test_loss)}</td><td>{formatDuration(run.training_duration_seconds)}</td>
            <td><Link to={'/experiments/'+run.id+query} aria-label={'Open '+run.experiment_name}><ChevronRight size={16}/></Link></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>}
    <p className="db-note"><ShieldCheck size={19}/> Training records stayed on each simulated client. These runs used FedAvg without secure aggregation or differential privacy.</p>
  </div>
}
