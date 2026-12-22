import { useEffect, useState } from 'react'
import { ChevronDown, Pause, Play, RotateCcw } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { RoundMetric } from '../../types/api'

const labels = {accuracy:'Accuracy', precision:'Precision', recall:'Recall', f1_score:'F1 score', roc_auc:'ROC-AUC', validation_loss:'Loss'}
export type ChartMetric = keyof typeof labels

interface ChartProps {
  rounds: RoundMetric[]
  metric: ChartMetric
  changeMetric: (metric:ChartMetric)=>void
  selected: number
  select: (index:number)=>void
}

export function RoundChart({ rounds, metric, changeMetric, selected, select }:ChartProps) {
  const [playing, play] = useState(false)
  const [hover, setHover] = useState<number|null>(null)
  const focus = playing ? selected : hover ?? selected
  const row=rounds[focus]
  const showPct = ['accuracy','precision','recall'].includes(metric)
  const format=(v:number|null) => v === null ? '—' : showPct ? (100*v).toFixed(2)+'%' : v.toFixed(4)
  useEffect(()=>{
    if(!playing) return
    const timer=window.setTimeout(()=>{
      if(selected >= rounds.length-1) play(false)
      else select(selected+1)
    },1050)
    return ()=>window.clearTimeout(timer)
  },[playing,select,selected,rounds.length])
  if(!row) return <div className="db-panel db-empty">Round history unavailable.</div>
  const values=rounds.flatMap(r=>r[metric] == null ? [] : [r[metric]])
  const bottom=Math.min(...values), top=Math.max(...values)
  const step=Math.max((top-bottom)/3, .0001)
  const ticks=Array.from({length:5},(_,i)=>Math.max(0,Math.min(bottom-step*.5,metric==='validation_loss'?Infinity:1-step*4))+step*i)
  const setRound=(i:number)=>{ play(false);select(i) }
  return <section className="db-chart db-panel">
    <div className="db-panelhead"><h2>Training curve</h2>
      <label className="db-select">
        <select aria-label="Validation metric" value={metric} onChange={e=>changeMetric(e.target.value as ChartMetric)}>
          {Object.entries(labels).map(([id,name])=><option value={id} key={id}>{name}</option>)}
        </select><ChevronDown size={15}/>
      </label>
    </div>
    <div className="db-reading"><strong>{format(row[metric])}</strong><span>Validation {labels[metric].toLowerCase()} · R{row.round_number}</span></div>
    <div className="db-plot">
      {values.length?<ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rounds} margin={{top:10,right:12,bottom:2,left:0}}
          onMouseMove={event=>setHover(event.activeTooltipIndex ?? null)}
          onMouseLeave={()=>setHover(null)}
          onClick={event=>{if(event?.activeTooltipIndex != null) setRound(event.activeTooltipIndex)}}>
          <defs><linearGradient id="ink-wash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#912a42" stopOpacity=".25"/><stop offset="100%" stopColor="#912a42" stopOpacity=".015"/>
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#d8d1c5" strokeDasharray="3 5"/>
          <XAxis dataKey="round_number" tickFormatter={n=>'R'+n} tickLine={false} axisLine={false} tickMargin={10} minTickGap={7}/>
          <YAxis tickFormatter={n=>showPct?(n*100).toFixed(step<.001?2:1)+'%':n.toFixed(step<.001?4:3)}
            ticks={ticks} domain={[ticks[0],ticks[4]]} width={54} tickLine={false} axisLine={false}/>
          <Tooltip content={()=>null} cursor={false}/>
          <Area key={metric} type="monotone" dataKey={metric} stroke="#6b1d2f" strokeWidth={2.5}
            fill="url(#ink-wash)" dot={{r:3.2,fill:'#fcfbf8',strokeWidth:1.8}} activeDot={false} isAnimationActive={false}/>
          <ReferenceLine x={row.round_number} stroke="#b89552" strokeDasharray="4 3"/>
          {row[metric]!=null && <ReferenceDot x={row.round_number} y={row[metric]} r={5.5} fill="#6b1d2f" stroke="#fcfbf8" strokeWidth={2}/>}
        </AreaChart>
      </ResponsiveContainer>:<p>No {labels[metric].toLowerCase()} recorded for this run.</p>}
    </div>
    <div className="db-play">
      <button aria-label={playing?'Pause rounds':'Play rounds'} title={playing?'Pause':'Play rounds'} onClick={()=>{
        if(selected===rounds.length-1 && !playing) select(0)
        play(!playing)
      }}>{playing?<Pause size={15}/>:<Play size={14} fill="currentColor"/>}</button>
      <input aria-label="Training round" type="range" min={0} max={rounds.length-1} value={selected}
        aria-valuetext={'Round '+rounds[selected].round_number}
        style={{background:'linear-gradient(to right,#6b1d2f '+selected/Math.max(1,rounds.length-1)*100+'%,#e4ddd2 0)'}}
        onChange={e=>setRound(Number(e.target.value))}/>
      <span>Round {rounds[selected].round_number} / {rounds[rounds.length-1].round_number}</span>
      <button aria-label="Reset to first round" title="Reset to first round" onClick={()=>setRound(0)}><RotateCcw size={15}/></button>
    </div>
  </section>
}
