import * as T from 'three'

// A curved escutcheon with concentric machined bevels. Each entry in a
// profile is a radius, a relief height, and the finish of the following strip.
type Section = [number, number, number?]
const segments = 240
const outline = new T.Shape()
outline.moveTo(0, 1.57)
outline.bezierCurveTo(.38, 1.4, .87, 1.26, 1.28, 1.19)
outline.bezierCurveTo(1.37, 1.17, 1.4, 1.12, 1.4, 1.02)
outline.bezierCurveTo(1.41, -.29, 1.27, -1.02, .09, -1.69)
outline.quadraticCurveTo(0, -1.74, -.09, -1.69)
outline.bezierCurveTo(-1.27, -1.02, -1.41, -.29, -1.4, 1.02)
outline.bezierCurveTo(-1.4, 1.12, -1.37, 1.17, -1.28, 1.19)
outline.bezierCurveTo(-.87, 1.26, -.38, 1.4, 0, 1.57)
outline.arcLengthDivisions = 1200
const rim = outline.getSpacedPoints(segments)

function lathe(profile: Section[]) {
  const geo = new T.BufferGeometry()
  const positions: number[] = []
  const indices: number[] = []
  let start = 0
  for (let row = 0; row < profile.length; row++) {
    const [scale, height, material = 0] = profile[row]
    for (let j = 0; j < segments; j++) {
      const { x, y } = rim[j]
      const u = x * scale, v = y * scale
      positions.push(u, v, height - .155 * u * u - .045 * v * v)
      if (row === profile.length - 1) continue
      const a = row * segments + j, b = row * segments + (j + 1) % segments
      indices.push(a, a + segments, b, b, a + segments, b + segments)
    }
    if (row < profile.length - 1 && material !== (profile[row + 1][2] ?? 0)) {
      geo.addGroup(start, indices.length - start, material)
      start = indices.length
    }
  }
  if (start < indices.length) geo.addGroup(start, indices.length - start, profile[profile.length - 2][2] ?? 0)
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  // Batch disjoint strips with the same finish instead of drawing every groove separately.
  const grouped = new Map<number, number[]>()
  for (const group of geo.groups) {
    const finish = group.materialIndex ?? 0
    if (!grouped.has(finish)) grouped.set(finish, [])
    const bucket = grouped.get(finish)!
    for (let k = group.start; k < group.start + group.count; k++) bucket.push(indices[k])
  }
  geo.clearGroups()
  const sorted: number[] = []
  for (const [finish, bucket] of grouped) {
    geo.addGroup(sorted.length, bucket.length, finish)
    for (const vertex of bucket) sorted.push(vertex)
  }
  geo.setIndex(sorted)
  geo.computeVertexNormals()
  return geo
}

// Analytic studio lights keep the metal reflections local and independent of HDR files.
function enamel(color: string, gloss: number, metal = false) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { tint: { value: new T.Color(color) }, sweep: { value: 0 }, gloss: { value: gloss }, metal: { value: Number(metal) } },
    vertexShader: `
      varying vec3 N, P;
      void main(){
        N=normalMatrix * normal; P=position;
        #ifdef USE_INSTANCING
        N = normalMatrix * mat3(instanceMatrix) * normal;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        #else
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        #endif
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float gloss,metal,sweep;
      varying vec3 N,P;
      float strip(float a, float w){return exp(-a*a/(w*w));}
      void main(){
        vec3 n=normalize(N);
        if(n.z<0.) n=-n;
        vec3 r=reflect(vec3(0.,0.,-1.),n);
        float f=pow(1.-abs(n.z),3.);
        float light=.5+.5*dot(n, normalize(vec3(-.6,.8,.42)));
        float g=.48*r.x+.83*r.y+.16*P.y;
        float q=r.x-.24*r.y+.035*P.x;
        float streak=strip(g-.62,.24)*.65+strip(g-.77,.034)*.48+
          strip(q+.87,.065)*1.15+strip(q-.54,.18)*.55+strip(g+.77,.043)*.8;
        float rim=strip(q+.40,.012)*.24+strip(g-.26,.009)*.22;
        float secondary=strip(g+.5,.36)*.58;
        vec3 warm=vec3(1.,.85,.67);
        vec3 rgb=tint*(.13+1.3*pow(light,2.)+secondary+1.32*streak);
        rgb+=mix(vec3(.97,.76,.71),warm,metal)*gloss*(min(.85,pow(streak,3.))+rim*.64+f*.52);
        rgb+=metal*warm*(streak*.29+.035);
        rgb+=warm*(.038+.18*metal)*strip(P.x-.38*P.y-sweep,.16);
        rgb*=1.+.018*(fract(sin(dot(floor(P.xy*660.),vec2(12.9898,78.233)))*43758.545)-.5);
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`,
  })
}

export function makeShield() {
  const body = new T.Group()
  const materials = [
    enamel('#6B1D2F', .32), enamel('#B89552', .54, true), enamel('#4B1120', .22),
    enamel('#912A42', .28), enamel('#4B1120', .09), enamel('#17171D', .15),
  ]
  const layers: T.Mesh[] = []
  const faces: Section[] = [
    [.001, -.09, 2], [.93, -.09, 2], [.97, -.085, 2], [.994, -.064, 2],
    [1, -.043, 0], [1, .013, 1], [1, .024, 0], [.996, .045], [.983, .067],
    [.968, .077, 2], [.958, .074, 2], [.95, .069, 1], [.941, .075, 1],
    [.935, .077, 1], [.928, .068, 2], [.922, .059, 2], [.911, .056],
  ]

  const front: Section[] = [...faces, [.895, .078, 3], [.875, .094, 3], [.859, .091, 2], [.85, .075, 2]]
  for (let i = 0; i < 18; i++) {
    const s = .845 - i * .02167
    const h = .078 + (.845 - s) * .37
    front.push([s, h], [s - .010, h + .009], [s - .017, h + .008, 2])
  }
  front.push([.455,.223,2],[.446,.221,1],[.438,.235,1],[.43,.236,1],[.422,.226,2],[.414,.224,2],[.401,.238])
  for (let k = 40; k >= 0; k--) front.push([k * .01, .29 - .32 * (k * .01) ** 2, 4])
  const plate = lathe(front)
  for (let i = 0; i < 5; i++) {
    const layer = new T.Mesh(plate, materials)
    layer.scale.setScalar(.936 + i * .016)
    layers.push(layer)
    body.add(layer)
  }

  // A turned brass bezel surrounds a hand-cut, two-tone compass rose.
  const bezel = new T.TorusGeometry(.388, .019, 10, 80)
  const inner = new T.TorusGeometry(.35, .0055, 8, 80)
  const facets: number[] = []
  for (let i = 0; i < 8; i++) {
    const theta = Math.PI * i / 4
    const tip = i % 2 ? .238 : .327
    for (const side of [-1,1]) {
      const a = theta + side * Math.PI / 8
      facets.push(0,0,.122, Math.sin(theta)*tip, Math.cos(theta)*tip, .014,
        Math.sin(a)*.126, Math.cos(a)*.126, .01)
    }
  }
  const rose = new T.BufferGeometry()
  rose.setAttribute('position', new T.Float32BufferAttribute(facets,3))
  rose.computeVertexNormals()
  const ruby = new T.OctahedronGeometry(.079)
  const ticks = new T.BoxGeometry(.008, .031, .009)
  const dummy = new T.Object3D()
  for (const layer of layers) {
    const dial = new T.Group()
    dial.position.z = .3
    dial.add(new T.Mesh(bezel, materials[1]), new T.Mesh(inner, materials[1]), new T.Mesh(rose, materials[1]))
    const jewel = new T.Mesh(ruby, materials[3])
    jewel.position.z = .119
    jewel.rotation.z = Math.PI / 4
    dial.add(jewel)
    const scale = new T.InstancedMesh(ticks, materials[1], 56)
    for (let j = 0; j < 56; j++) {
      const a = j * Math.PI / 28
      dummy.position.set(.358*Math.sin(a),.358*Math.cos(a),.003)
      dummy.rotation.z = -a
      dummy.scale.y = j%7 ? .4 : 1.1
      dummy.updateMatrix()
      scale.setMatrixAt(j,dummy.matrix)
    }
    dial.add(scale)
    layer.add(dial)
  }
  return { body, layers, materials }
}
