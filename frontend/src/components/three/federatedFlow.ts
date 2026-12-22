import * as T from 'three'
import { anchors, contributions } from '../../pages/landingData'

// Positions are normalized to the orthographic view so HTML hit areas and
// 3D objects stay aligned at every aspect ratio.
const gold = '#B89552'
const light = '#F6F3EC'

export function createFlow(scene: T.Scene, metal: T.Material) {
  const core = new T.Group()
  scene.add(core)
  const hoop = new T.TorusGeometry(.35, .008, 8, 96)
  const ring = new T.MeshBasicMaterial({ color: gold })
  for (let i = 0; i < 3; i++) {
    const orbit = new T.Mesh(hoop, ring)
    orbit.rotation.z = i * Math.PI / 3
    orbit.rotation.order = 'ZXY'
    orbit.rotation.x = i === 0 ? 0 : .86
    core.add(orbit)
  }
  const seed = new T.Mesh(new T.IcosahedronGeometry(.174), metal)
  core.add(seed)

  // Soft additive light follows the FedAvg core and blooms during the merge.
  const glow = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { energy: { value: 0 }, ripple: { value: 0 } },
    vertexShader: `
      varying vec2 coord;
      void main() { coord = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      varying vec2 coord;
      uniform float energy, ripple;
      void main() {
        float r = length(coord);
        float arc = exp(-abs(r-ripple)*75.) * sin(ripple*3.14159);
        float bloom = pow(max(0.,1.-r),3.);
        gl_FragColor = vec4(1.,.55,.22,energy*(bloom+.45*arc));
      }`,
  }))
  glow.position.z = -.88
  scene.add(glow)

  const points = new T.BufferGeometry()
  const coords = new Float32Array(280 * 3)
  for (let i = 0; i < 280; i++) {
    const angle = 2.39996 * i
    const radius = .25 + 2.44 * ((i * 83) % 421) / 421
    coords.set([radius * Math.cos(angle), radius * Math.sin(angle), -.7 + Math.sin(i * 351.1)], i*3)
  }
  points.setAttribute('position', new T.BufferAttribute(coords, 3))
  const dust = new T.Points(points, new T.PointsMaterial({color: gold, transparent: true, size: 1.65, sizeAttenuation: false, depthWrite: false}))
  scene.add(dust)

  const ray = new T.CylinderGeometry(1, 1, 1, 10)
  const pulse = new T.SphereGeometry(1, 12, 8)
  const shine = new T.MeshBasicMaterial({color: light})
  const routes = anchors.map(() => {
    const group = new T.Group()
    const ink = new T.MeshBasicMaterial({color: gold, transparent: true, depthWrite: false})
    const beam = new T.Mesh(ray, ink)
    const sparks = Array.from({length: 8}, () => new T.Mesh(pulse, shine))
    const halo = new T.Mesh(hoop, ink)
    group.add(beam, ...sparks)
    scene.add(group, halo)
    return { group, ink, beam, sparks, halo, weight: 0, focus: 0 }
  })
  return (camera: T.OrthographicCamera, phase: number, spread: number, clock: number, chosen: number, iid: boolean, ease: number) => {
    const active = T.MathUtils.smoothstep(phase, .399, .54)
    const fused = T.MathUtils.smoothstep(phase, .799, .963)
    const flare = Math.sin(fused * Math.PI)
    const radius = 1.12 + 1.44 * fused
    glow.scale.setScalar(radius)
    glow.material.uniforms.energy.value = (.19 + .35 * active) * spread + .7 * flare + .22 * fused
    glow.material.uniforms.ripple.value = fused
    core.visible = spread > .01
    core.rotation.z = clock * .47 + phase * 8
    seed.rotation.set(clock * .7, clock, phase * 4)
    core.scale.setScalar(spread * (.77 + .37 * active + .035 * Math.sin(clock * 4)))
    dust.rotation.z = clock * .019 + phase * .7
    dust.material.opacity = .32 + spread * .19
    dust.scale.setScalar(.91 + .17 * Math.sin(Math.PI * phase))
    routes.forEach((route, i) => {
      const {group, ink, beam, sparks, halo} = route
      const x = (2 * anchors[i][0] - 1) * camera.right
      const y = (1 - 2 * anchors[i][1]) * camera.top
      const distance = Math.hypot(x, y)
      route.weight += (contributions[Number(iid)][i].weight - route.weight) * ease
      route.focus += (Number(i === chosen) - route.focus) * ease
      const influence = route.weight * active
      group.rotation.z = Math.atan2(-x, y)
      group.position.z = -.32
      group.visible = spread > .9
      halo.visible = group.visible
      halo.position.set(x, y + .055 * route.focus, -.25)
      halo.scale.setScalar(1.16 + .18 * route.focus + .042 * Math.sin(clock * 2.1))
      ink.opacity = T.MathUtils.smoothstep(spread,.90,1) * (.15 + .43*route.focus + .36*active)
      const length = distance * (i === 0 ? .47 : .78)
      beam.position.y = length * .5
      beam.scale.set(.004 + influence*.036, length, .004)
      sparks.forEach((spark, j) => {
        spark.visible = active > .02
        const cycle = (clock * .43 + phase * 2.5 + i * .23 + Math.floor(j/4) * .5) % 1
        spark.position.y = length * (1 - cycle) + j%4 * .042
        spark.scale.setScalar((.018 + influence*.082) * (1 - .19 * (j%4)) * active * Math.sin(Math.PI*cycle))
      })
    })
  }
}
