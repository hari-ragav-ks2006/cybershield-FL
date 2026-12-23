import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import type { ExperimentClientsResponse } from '../../types/api'
import { usePrefersReducedMotion } from '../../utils/webgl'

const tau = Math.PI * 2
const latitudes = [-.62, -.25, .58, .45, -.12]
const longitudes = [-.48, .64, .45, -.87, -.13]
const dots = Array.from({length: 2250}, (_,i) => {
  const y = 1-2*(i+.5)/2250
  const r = Math.sqrt(1-y*y)
  return [r*Math.cos(i*2.399963), y, r*Math.sin(i*2.399963)]
})

function useSphere(count: number, active: number, paused: boolean, weights: number[]) {
  const ref = useRef<HTMLDivElement>(null)
  const config = useRef({active, paused, weights})
  useEffect(() => { config.current = {active, paused, weights} }, [active, paused, weights])
  useEffect(() => {
    if (!ref.current) return
    const node = ref.current
    const canvas = node.querySelector('canvas')!
    const pins = Array.from(node.querySelectorAll('button'))
    const context = canvas.getContext('2d')
    if (!context) return
    const ctx = context
    let w=0, h=0, radius=0, frame=0, prev=0, clock=0, last=-1
    let angle=0, tilt=0, goal=0, goalTilt=0, visible=true, dirty=true
    let dragX: number | null=null, spinOffset=0
    const resize = new ResizeObserver(() => {
      w=node.clientWidth
      h=node.clientHeight
      const dpr=Math.min(window.devicePixelRatio,2)
      canvas.width=w*dpr
      canvas.height=h*dpr
      ctx.setTransform(dpr,0,0,dpr,0,0)
      radius=Math.min(.392*w,.386*h)
      dirty=true
    })
    resize.observe(node)
    const observer = new IntersectionObserver(([entry]) => {visible=entry.isIntersecting})
    observer.observe(node)
    function start(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      dragX = e.clientX
    }
    function end() { dragX=null }
    function move(e: PointerEvent) {
      if (dragX !== null) {
        spinOffset += (e.clientX-dragX)*.012
        dragX=e.clientX
        dirty=true
      }
      if (config.current.paused) return
      const rect=node.getBoundingClientRect()
      goal=((e.clientX-rect.left)/w-.5)*.5
      goalTilt=((e.clientY-rect.top)/h-.5)*.38
    }
    function leave() { goal=goalTilt=0 }
    canvas.addEventListener('pointerdown',start)
    canvas.addEventListener('lostpointercapture',end)
    node.addEventListener('pointermove',move)
    node.addEventListener('pointerleave',leave)
    function draw(now: number) {
      frame=requestAnimationFrame(draw)
      if (!visible || !radius || now-prev<30) return
      const {active,paused,weights}=config.current
      if (paused && !dirty && last===active) return
      const dt=Math.min(.06,(now-prev)/1000)
      prev=now
      last=active
      dirty=false
      if (!paused) clock+=dt
      const lerp=1-Math.exp(-dt*6)
      angle+=(goal-angle)*lerp
      tilt+=(goalTilt-tilt)*lerp
      const cx=w*.5, cy=h*.5
      const yaw=clock*.106+angle+spinOffset
      const ca=Math.cos(yaw), sa=Math.sin(yaw), cb=Math.cos(tilt+.25), sb=Math.sin(tilt+.25)
      ctx.clearRect(0,0,w,h)
      ctx.save()
      ctx.translate(cx,cy)
      const haze=ctx.createRadialGradient(0,0,0,0,0,radius*1.36)
      haze.addColorStop(0,'#b8955200')
      haze.addColorStop(.68,'#ea946521')
      haze.addColorStop(1,'#ea946500')
      ctx.fillStyle=haze
      ctx.fillRect(-cx,-cy,w,h)
      const sphere=ctx.createRadialGradient(-radius*.35,-radius*.44,0,0,0,radius)
      sphere.addColorStop(0,'#912a42')
      sphere.addColorStop(.65,'#4b1120')
      sphere.addColorStop(.96,'#2a111c')
      sphere.addColorStop(1,'#b89552')
      ctx.fillStyle=sphere
      ctx.beginPath()
      ctx.arc(0,0,radius,0,tau)
      ctx.fill()
      ctx.lineWidth=.6
      for(let j=0;j<12;j++){
        ctx.beginPath()
        ctx.strokeStyle='rgba(246,211,166,.20)'
        ctx.ellipse(0,0,radius*Math.abs(Math.cos(yaw+j*Math.PI/12)),radius,-.32,0,tau)
        ctx.stroke()
      }
      for(let j=-6;j<=6;j++){
        const a=j/7
        ctx.beginPath()
        ctx.ellipse(radius*a*.315,radius*a*.949,radius*Math.sqrt(1-a*a),radius*.083*Math.sqrt(1-a*a),-.32,0,tau)
        ctx.stroke()
      }
      ctx.fillStyle='#f6d6a2'
      for (const [a,b,c] of dots) {
        const x=a*ca+c*sa, z=c*ca-a*sa
        const depth=b*sb+z*cb
        if (depth<0) continue
        const y=b*cb-z*sb
        const intensity=.5+.5*Math.sin(11*a-8*c+Math.sin(10*b)*2)
        ctx.globalAlpha=.16+intensity*.63
        const size=.72+intensity*.9
        ctx.fillRect(x*radius,y*radius,size,size)
      }
      ctx.globalAlpha=1
      for (let j=0;j<3;j++) {
        const spin=j===0 ? .48 : j===1 ? -.57 : -.19
        const rx=radius*(j===2 ? 1.08 : 1.29), ry=radius*(j===2 ? 1.08 : .51)
        ctx.save()
        ctx.rotate(spin + .1*Math.sin(clock*.3) + spinOffset*.21)
        ctx.strokeStyle=j===2 ? '#f6d6a27d' : '#f6d6a298'
        if(j===2) ctx.setLineDash([1,4])
        ctx.beginPath()
        ctx.ellipse(0,0,rx,ry,0,0,tau)
        ctx.stroke()
        const phase=clock*(.32+j*.05)+j*2
        ctx.fillStyle='#f6d6a2'
        ctx.beginPath()
        ctx.arc(rx*Math.cos(phase),ry*Math.sin(phase),2.4,0,tau)
        ctx.fill()
        ctx.restore()
      }
      const sites=pins.map((pin,i)=>{
        const lon=(count === 5 ? longitudes[i] : .95*Math.cos(i*tau/count))+angle*.64+.095*Math.sin(clock*.4)+.19*Math.sin(spinOffset)
        const lat=(count === 5 ? latitudes[i] : .85*Math.sin(i*tau/count))+tilt*.72
        const x=Math.cos(lat)*Math.sin(lon)*radius, y=Math.sin(lat)*radius
        pin.style.transform='translate3d('+(x+cx)+'px,'+(y+cy)+'px,0) translate(-50%,-50%)'
        return {x,y}
      })
      const from={x:radius*.1,y:radius*.18}
      sites.forEach(({x,y},i)=>{
        const qx=(from.x+x)*.5+(y-from.y)*.28, qy=(from.y+y)*.5-(x-from.x)*.28
        ctx.strokeStyle=i===active?'#fff1cf':'#f3d2a59a'
        ctx.lineWidth=.7+weights[i]*2.6
        ctx.beginPath()
        ctx.moveTo(from.x,from.y)
        ctx.quadraticCurveTo(qx,qy,x,y)
        ctx.stroke()
        const u=(clock*.36+i*.21)%1, t=1-u
        ctx.beginPath()
        ctx.arc(u*u*from.x+2*t*u*qx+t*t*x,u*u*from.y+2*t*u*qy+t*t*y,2,0,tau)
        ctx.fillStyle='#fcfbf8'
        ctx.fill()
      })
      ctx.translate(from.x,from.y)
      ctx.rotate(Math.PI/4)
      ctx.shadowColor='#ea9465'
      ctx.shadowBlur=14
      ctx.fillStyle='#f6d6a2'
      ctx.fillRect(-5,-5,10,10)
      ctx.strokeStyle='#f6d6a2'
      ctx.strokeRect(-8,-8,16,16)
      ctx.restore()
    }
    frame=requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      observer.disconnect()
      canvas.removeEventListener('pointerdown',start)
      canvas.removeEventListener('lostpointercapture',end)
      node.removeEventListener('pointermove',move)
      node.removeEventListener('pointerleave',leave)
    }
  },[count])
  return ref
}

export function ClientGlobe({data, round, split}: {data: ExperimentClientsResponse; round: number; split: string}) {
  const [index, select]=useState(0)
  const reduced=usePrefersReducedMotion()
  const [paused, pause]=useState(reduced)
  useEffect(()=>pause(reduced),[reduced])
  const clients=data.clients
  const active=Math.min(index,clients.length-1)
  const history=new Map(data.round_metrics.filter(m=>m.round_number===round).map(m=>[m.client_id,m]))
  const weights=clients.map(c=>history.get(c.client_id)?.aggregation_weight ?? c.latest_aggregation_weight ?? 0)
  const ref=useSphere(clients.length,active,paused,weights)
  const client=clients[active]
  if(!client) return <div className="db-panel db-empty">No clients in this run.</div>
  const metric=history.get(client.client_id)
  const weight=metric?.aggregation_weight ?? client.latest_aggregation_weight
  const name=(id:string)=>id.replace(/^client_(\d+)$/i,(_,n:string)=>'Client '+n.padStart(2,'0'))
  return <section className="db-globe db-panel">
    <div className="db-panelhead"><h2>Client network</h2>
      <div className="db-globe-actions">
        <button aria-label={paused?'Resume globe rotation':'Pause globe rotation'} onClick={()=>pause(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
        <Link to={'/clients?split='+split} title="Inspect client network" aria-label="Inspect client network"><ArrowUpRight size={19}/></Link>
      </div>
    </div>
    <div className="db-orbit" ref={ref} role="group" aria-label="Simulated clients linked to the central coordinator, shown as a gold diamond">
      <canvas aria-hidden="true"/>
      {clients.map((item,i)=><button key={item.client_id} aria-label={'Select '+name(item.client_id)}
        title={name(item.client_id)} aria-pressed={i===active} onClick={()=>select(i)}>{String(i+1).padStart(2,'0')}</button>)}
    </div>
    <div className="db-site-info">
      <div key={client.client_id} aria-live="polite">
        <span className="db-node-name"><i/>{name(client.client_id)}</span>
        <strong>{weight == null?'—':(weight*100).toFixed(2)+'%'}</strong>
        <span>FedAvg weight</span>
        <dl>
          <div><dt>Records</dt><dd>{client.training_samples.toLocaleString('en-US')}</dd></div>
          <div><dt>Local loss · R{round}</dt><dd>{metric?.training_loss?.toFixed(4) ?? '—'}</dd></div>
        </dl>
      </div>
      <div className="db-steppers">
        <button aria-label="Previous client" onClick={()=>select((active+clients.length-1)%clients.length)}><ChevronLeft size={17}/></button>
        <span>{active+1} / {clients.length}</span>
        <button aria-label="Next client" onClick={()=>select((active+1)%clients.length)}><ChevronRight size={17}/></button>
      </div>
    </div>
  </section>
}
