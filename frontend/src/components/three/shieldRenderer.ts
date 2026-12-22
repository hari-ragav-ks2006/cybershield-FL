import * as T from 'three'
import { makeShield } from './shieldModel'

import { createFlow } from './federatedFlow'
import { anchors } from '../../pages/landingData'

interface Controls {
  yaw: number
  pitch: number
  paused: boolean
  progress: number
  selected: number
  iid: boolean
  reduced: boolean
}

export function mountShield(node: HTMLElement, controls: Controls, ready: () => void, failed: () => void) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
  const canvas = renderer.domElement
  node.appendChild(canvas)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-3, 3, 2.5, -2.5, .1, 60)
  camera.position.z = 10
  const { body, layers, materials } = makeShield()
  const flow = createFlow(scene, materials[1])
  const focus = layers.map(() => 0)
  scene.add(body)
  const orbits = new T.Group()
  scene.add(orbits)
  const orbitMaterial = new T.MeshBasicMaterial({ color: '#B89552', transparent: true, opacity: .77 })
  const gem = new T.SphereGeometry(.065, 36, 24)
  const paths = [
    { radius: 2.53, tilt: 1.14, roll: .39, offsets: [.55, 2.94, 4.96] },
    { radius: 2.21, tilt: 1.01, roll: -.62, offsets: [1.95, 5.91] },
  ].map(({ radius, tilt, roll, offsets }, index) => {
    const hoop = new T.Group()
    hoop.rotation.order = 'ZXY'
    hoop.rotation.set(tilt, 0, roll)
    const ring = new T.Mesh(new T.TorusGeometry(radius, .0038, 6, 256), orbitMaterial)
    hoop.add(ring)
    orbits.add(hoop)
    const beads = offsets.map((offset, i) => {
      const bead = new T.Mesh(gem, (layers[0].material as T.Material[])[i === 0 ? 0 : 1])
      bead.scale.setScalar(i === 0 ? 1.36 : .85)
      hoop.add(bead)
      return { bead, offset }
    })
    return { radius, beads, direction: index === 0 ? 1 : -1 }
  })

  let visible = true, dirty = true, dragging = false, x = 0, y = 0
  let idle = 0, prev = 0, frame = 0, previous = -1, settle = 1, yaw = 0, pitch = 0
  let lastSelected = -1, lastSplit = false
  let hoverX = 0, hoverY = 0, first = true
  const resize = new ResizeObserver(() => {
    const w = node.clientWidth, h = node.clientHeight
    if (!w || !h) return
    const half = Math.max(2.12, 2.72 * h / w)
    camera.left = -half * w / h
    camera.right = -camera.left
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(2, Math.max(1.35, window.devicePixelRatio)))
    renderer.setSize(w, h, false)
    dirty = true
  })
  resize.observe(node)
  const visibility = new IntersectionObserver(entries => { visible = entries[0].isIntersecting })
  visibility.observe(node)
  function start(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || (controls.progress > .2 && controls.progress < .85)) return
    canvas.setPointerCapture(e.pointerId)
    dragging = true
    x = e.clientX
    y = e.clientY
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary) return
    if (dragging) {
      controls.yaw += (e.clientX - x) * .009
      controls.pitch += (e.clientY - y) * .006
      x = e.clientX
      y = e.clientY
    } else if (e.pointerType === 'mouse') {
      hoverX = (e.offsetX / canvas.clientWidth - .5) * .32
      hoverY = (e.offsetY / canvas.clientHeight - .5) * .23
    }
  }
  function release() { dragging = false }
  function leave() { hoverX = hoverY = 0 }
  function contextLost() { visible = false; failed() }
  canvas.addEventListener('pointerdown', start)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('lostpointercapture', release)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('webglcontextlost', contextLost)
  function draw(now: number) {
    frame = requestAnimationFrame(draw)
    if (!visible || now - prev < 1000 / 61) return
    const dt = Math.min(.05, (now - prev) / 1000)
    prev = now
    const { paused, reduced, progress: p, iid, selected } = controls
    const t = reduced ? 1 : 1 - Math.exp(-dt * 9)
    const smooth = T.MathUtils.smoothstep
    controls.pitch = T.MathUtils.clamp(controls.pitch, -1.15, 1.15)
    const ty = controls.yaw + (paused || reduced ? 0 : hoverX)
    const tx = controls.pitch + (paused || reduced ? 0 : hoverY)
    if (p !== previous || selected !== lastSelected || iid !== lastSplit) settle = 1
    previous = p
    lastSelected = selected
    lastSplit = iid
    if (paused && !dirty && settle + Math.abs(yaw - ty) + Math.abs(pitch - tx) < .0001) return
    settle *= 1 - t
    dirty = false
    if (!paused) idle += dt
    yaw += (ty - yaw) * t
    pitch += (tx - pitch) * t

    // First pull the plates apart in depth, then fan them out into the five
    // client positions. They converge in reverse order after aggregation.
    const reveal = smooth(p, .002, .134) - smooth(p, .84, .958)
    const spread = smooth(p, .124, .272) - smooth(p, .761, .875)
    const merge = smooth(p, .805, .98)
    const whole = 1 - spread
    const angle = -.52 - .62 * reveal + .36 * merge
    const bend = .13 + .036 * Math.cos(idle * .65) - .21 * reveal
    body.rotation.set((bend + pitch) * whole, (angle + yaw + .10 * Math.sin(idle * .53)) * whole,
      (-.108 + .028 * Math.sin(idle * .6) + .22 * reveal + .11 * merge) * whole, 'YXZ')
    body.position.y = whole * (.04 + .052 * Math.sin(idle * .84))
    body.scale.setScalar(1 + whole * (.025 - .205 * reveal + .05 * merge))
    layers.forEach((layer, i) => {
      const index = 4 - i
      const [u,v] = anchors[index]
      const lag = index * .007
      const fan = smooth(p, .12 + lag, .265 + lag) - smooth(p, .74 + lag, .857 + lag)
      const accent = focus[index] += (Number(selected === index) - focus[index]) * t
      const arc = Math.sin(Math.PI * fan)
      layer.position.set((u * 2 - 1) * camera.right * fan + arc * (index-2)*.27,
        (1 - v * 2) * camera.top * fan + arc * (i%2 ? -.49 : .49) + fan * (.035 * accent + .018 * Math.sin(idle * 1.4 + i)),
        (i - 2) * (.226 + .59 * reveal) * (1 - fan) + fan * (.07 + .4 * accent))
      layer.rotation.set(fan * (.11 + .06*Math.cos(i+idle)), fan * ((.5-u)*.94 + .16*Math.sin(idle+i) + .47*Math.sin((p-.28)*12 + i*.6)) + arc*.43, arc * .18 * (index - 2), 'YXZ')
      layer.scale.setScalar(T.MathUtils.lerp(.936 + i*.016, .213 + .045*accent, fan))
    })
    const sweep = ((idle*.61 + 10*p) % 6) - 2.6
    for (const item of materials) item.uniforms.sweep.value = sweep
    flow(camera, p, spread, idle, selected, iid, t)
    orbits.visible = spread < .995
    orbitMaterial.opacity = .78 * (1 - spread)
    orbits.rotation.z = -.25 * reveal + .27 * merge
    orbits.scale.setScalar(1 - .72 * spread - .05 * merge)
    for (const { radius, beads, direction } of paths) {
      for (const { bead, offset } of beads) {
        const angle = offset + (idle * .16 + p * 7) * direction
        bead.position.set(radius * Math.cos(angle), radius * Math.sin(angle), 0)
      }
    }
    renderer.render(scene, camera)
    if (first) { first = false; ready() }
  }
  frame = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
    visibility.disconnect()
    canvas.removeEventListener('pointerdown', start)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('lostpointercapture', release)
    canvas.removeEventListener('pointerleave', leave)
    canvas.removeEventListener('webglcontextlost', contextLost)
    const resources = new Set<T.Material | T.BufferGeometry>()
    scene.traverse(object => {
      if (object instanceof T.InstancedMesh) object.dispose()
      if (!(object instanceof T.Mesh || object instanceof T.Points)) return
      resources.add(object.geometry)
      for (const material of [object.material].flat()) resources.add(material)
    })
    resources.forEach(resource => resource.dispose())
    renderer.dispose()
    canvas.remove()
  }
}
