import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ClientNodeTelemetry, FlowPhaseId, ObservatorySceneProps } from './observatoryTypes'

const RING_RADIUS = 3.6
const PACKETS_PER_CLIENT = 10
const TOTAL_PACKETS = 5 * PACKETS_PER_CLIENT
const STAR_COUNT = 72

function clientPosition(index: number, total: number): [number, number, number] {
  const angle = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5
  return [Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS]
}

function AstrolabeHorizonShader({ flowPhase }: { flowPhase: FlowPhaseId }) {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uBurgundy: { value: new THREE.Color('#912A42') },
        uSilver: { value: new THREE.Color('#B8ACD8') },
        uOrange: { value: new THREE.Color('#D96B38') },
        uPhaseBoost: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uBurgundy;
        uniform vec3 uSilver;
        uniform vec3 uOrange;
        uniform float uPhaseBoost;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float angle = atan(p.y, p.x);

          // Concentric astrolabe calibration rings
          float rOuter = smoothstep(0.011, 0.0, abs(r - 0.84));
          float rOrbit = smoothstep(0.009, 0.0, abs(r - 0.61));
          float rInner = smoothstep(0.010, 0.0, abs(r - 0.31));

          // Rotating celestial ticks (24 divisions)
          float ticks = smoothstep(0.018, 0.0, abs(sin((angle + uTime * 0.04) * 12.0))) *
                        step(0.58, r) * step(r, 0.86);

          // Travelling phase shockwave
          float wavePos = fract(uTime * (0.16 * uPhaseBoost)) * 0.90;
          float wave = smoothstep(0.045, 0.0, abs(r - wavePos)) * 0.38;

          float fade = clamp(1.0 - r * 1.02, 0.0, 1.0);
          vec3 col = mix(uSilver, uBurgundy, smoothstep(0.25, 0.65, r));
          col = mix(col, uOrange, wave * 0.85);
          float alpha = (rOuter * 0.35 + rOrbit * 0.25 + rInner * 0.42 + ticks * 0.22 + wave) * fade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  }, [])

  useEffect(() => {
    return () => {
      material.dispose()
    }
  }, [material])

  useFrame((_, delta) => {
    material.uniforms.uTime.value += Math.min(delta, 0.05)
    material.uniforms.uPhaseBoost.value = flowPhase === 'aggregation' ? 1.85 : 1.0
  })

  return (
    <group position={[0, -0.58, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[6.4, 64]} />
        <meshStandardMaterial color="#121217" roughness={0.78} metalness={0.28} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} material={material}>
        <planeGeometry args={[12.8, 12.8]} />
      </mesh>
    </group>
  )
}

function ObservatoryStarField({
  isPlaying,
  reducedMotion,
}: {
  isPlaying: boolean
  reducedMotion: boolean
}) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(() => {
    return Array.from({ length: STAR_COUNT }, (_, i) => {
      const theta = ((i * 137.5) % 360) * (Math.PI / 180)
      const rad = 4.2 + ((i * 19) % 40) * 0.14
      const y = -0.3 + ((i * 23) % 35) * 0.11
      const scale = 0.018 + (i % 4) * 0.008
      return { theta, rad, y, scale }
    })
  }, [])

  useFrame(({ clock }) => {
    const inst = ref.current
    if (!inst) return
    const t = reducedMotion || !isPlaying ? 0 : clock.elapsedTime * 0.04
    for (let i = 0; i < STAR_COUNT; i++) {
      const s = seeds[i]
      dummy.position.set(
        Math.cos(s.theta + t) * s.rad,
        s.y + Math.sin(t * 2 + i) * 0.06,
        Math.sin(s.theta + t) * s.rad
      )
      dummy.scale.setScalar(s.scale)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    }
    inst.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, STAR_COUNT]}>
      <sphereGeometry args={[1, 6, 6]} />
      <meshBasicMaterial color="#B8ACD8" transparent opacity={0.55} />
    </instancedMesh>
  )
}

function AstrolabeCoordinatorCore({
  flowPhase,
  reducedMotion,
  isPlaying,
  scrollProgress = 0,
}: {
  flowPhase: FlowPhaseId
  reducedMotion: boolean
  isPlaying: boolean
  scrollProgress?: number
}) {
  const coreGroupRef = useRef<THREE.Group>(null)
  const ring1Ref = useRef<THREE.Mesh>(null)
  const ring2Ref = useRef<THREE.Mesh>(null)
  const ring3Ref = useRef<THREE.Mesh>(null)
  const ring4Ref = useRef<THREE.Mesh>(null)
  const crystalRef = useRef<THREE.Mesh>(null)

  useFrame(({ clock }, delta) => {
    if (reducedMotion || !isPlaying) return
    const dt = Math.min(delta, 0.05)
    const speedMult =
      flowPhase === 'aggregation' ? 2.4 : flowPhase === 'broadcast' ? 1.5 : 0.78

    if (coreGroupRef.current) {
      coreGroupRef.current.position.y =
        0.85 + Math.sin(clock.elapsedTime * 1.25) * 0.055 - scrollProgress * 0.28
    }
    if (ring1Ref.current) ring1Ref.current.rotation.y += dt * 0.32 * speedMult
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z += dt * 0.48 * speedMult
      ring2Ref.current.rotation.x += dt * 0.16 * speedMult
    }
    if (ring3Ref.current) ring3Ref.current.rotation.y -= dt * 0.62 * speedMult
    if (ring4Ref.current) ring4Ref.current.rotation.x -= dt * 0.4 * speedMult
    if (crystalRef.current) {
      crystalRef.current.rotation.y += dt * 0.75 * speedMult
      crystalRef.current.rotation.z += dt * 0.22 * speedMult
    }
  })

  const activeEmissive =
    flowPhase === 'aggregation'
      ? '#D96B38'
      : flowPhase === 'broadcast'
        ? '#B8ACD8'
        : '#912A42'

  return (
    <group>
      {/* Heavy Obsidian + Brushed Brass Instrument Pedestal */}
      <mesh position={[0, -0.36, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.96, 1.24, 0.4, 32]} />
        <meshStandardMaterial color="#1B1B22" roughness={0.45} metalness={0.55} />
      </mesh>
      <mesh position={[0, -0.14, 0]} castShadow>
        <cylinderGeometry args={[0.72, 0.84, 0.08, 32]} />
        <meshStandardMaterial color="#B89552" roughness={0.24} metalness={0.86} />
      </mesh>

      {/* Suspended 4-Gimbal Scientific Astrolabe Assembly */}
      <group ref={coreGroupRef} position={[0, 0.85, 0]}>
        {/* 1. Outer Brushed Silver Celestial Equator Ring */}
        <mesh ref={ring1Ref} rotation={[Math.PI / 2 - 0.14, 0.2, 0]} castShadow>
          <torusGeometry args={[1.46, 0.036, 18, 96]} />
          <meshStandardMaterial color="#CBD0D8" roughness={0.2} metalness={0.88} />
        </mesh>

        {/* 2. Tilted Aged Brass Ecliptic Ring */}
        <mesh ref={ring2Ref} rotation={[Math.PI / 3.0, 0.48, 0.28]} castShadow>
          <torusGeometry args={[1.22, 0.028, 16, 80]} />
          <meshStandardMaterial color="#B89552" roughness={0.24} metalness={0.85} />
        </mesh>

        {/* 3. Luminous Burgundy Meridian Gimbal Ring */}
        <mesh ref={ring3Ref} rotation={[Math.PI / 2.1, -0.5, 0.72]} castShadow>
          <torusGeometry args={[0.98, 0.026, 16, 72]} />
          <meshStandardMaterial
            color="#912A42"
            emissive="#912A42"
            emissiveIntensity={flowPhase === 'aggregation' ? 0.85 : 0.42}
            roughness={0.28}
            metalness={0.55}
          />
        </mesh>

        {/* 4. Lavender Inner Calibration Halo */}
        <mesh ref={ring4Ref} rotation={[Math.PI / 4, 0.7, 0.4]}>
          <torusGeometry args={[0.76, 0.016, 12, 64]} />
          <meshStandardMaterial
            color="#B8ACD8"
            emissive="#B8ACD8"
            emissiveIntensity={flowPhase === 'broadcast' ? 0.75 : 0.3}
            roughness={0.3}
            metalness={0.5}
          />
        </mesh>

        {/* Central Faceted FedAvg Geodesic Core */}
        <mesh ref={crystalRef} castShadow>
          <octahedronGeometry args={[0.5, 0]} />
          <meshStandardMaterial
            color="#6B1D2F"
            emissive={activeEmissive}
            emissiveIntensity={flowPhase === 'aggregation' ? 1.1 : 0.48}
            roughness={0.22}
            metalness={0.62}
          />
        </mesh>

        {/* Crisp Precision Wire Cage */}
        <mesh rotation={[0.35, 0.55, 0]}>
          <icosahedronGeometry args={[0.62, 1]} />
          <meshBasicMaterial color="#CBD0D8" wireframe transparent opacity={0.38} />
        </mesh>

        <pointLight
          position={[0, 0, 0]}
          color={activeEmissive}
          intensity={flowPhase === 'aggregation' ? 3.2 : 1.6}
          distance={6.5}
        />
      </group>
    </group>
  )
}

function ClientAstrolabeSpire({
  node,
  position,
  isSelected,
  isHovered,
  flowPhase,
  reducedMotion,
  isPlaying,
  onSelect,
  onHover,
}: {
  node: ClientNodeTelemetry
  position: [number, number, number]
  isSelected: boolean
  isHovered: boolean
  flowPhase: FlowPhaseId
  reducedMotion: boolean
  isPlaying: boolean
  onSelect: () => void
  onHover: (hovered: boolean) => void
}) {
  const spireRef = useRef<THREE.Group>(null)
  const beaconRef = useRef<THREE.Mesh>(null)
  const heightScale = Math.max(0.8, Math.min(1.65, 0.72 + node.aggregationWeight * 2.25))

  const malRatio =
    node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
  const isHighSkew = malRatio > 0.35

  const crownColor = isSelected ? '#EA9465' : isHighSkew ? '#D96B38' : '#B8ACD8'

  useFrame(({ clock }, delta) => {
    if (!spireRef.current) return
    if (reducedMotion || !isPlaying) {
      spireRef.current.position.y = isHovered || isSelected ? 0.16 : 0
      return
    }
    const offset = node.clientId.charCodeAt(node.clientId.length - 1) * 1.15
    const amp = flowPhase === 'local_training' ? 0.08 : 0.03
    spireRef.current.position.y =
      (isHovered || isSelected ? 0.16 : 0) +
      Math.sin(clock.elapsedTime * 2.1 + offset) * amp
    if (beaconRef.current) {
      beaconRef.current.rotation.y += Math.min(delta, 0.05) * (flowPhase === 'local_training' ? 1.8 : 0.65)
    }
  })

  return (
    <group position={position}>
      {/* Illuminated Azimuth Node Ring */}
      <mesh position={[0, -0.52, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, 0.62, 32]} />
        <meshBasicMaterial
          color={isSelected ? '#D96B38' : '#B89552'}
          transparent
          opacity={isSelected ? 0.95 : 0.52}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group
        ref={spireRef}
        onClick={(e) => {
          e.stopPropagation()
          onSelect()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
          onHover(true)
        }}
        onPointerOut={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'auto'
          onHover(false)
        }}
      >
        {/* Lower Titanium Charcoal Pedestal */}
        <mesh position={[0, (0.78 * heightScale) / 2 - 0.45, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.26, 0.36, 0.78 * heightScale, 8]} />
          <meshStandardMaterial
            color={isSelected ? '#3B1822' : '#24242E'}
            roughness={0.38}
            metalness={0.55}
          />
        </mesh>

        {/* Brushed Silver Instrument Collar */}
        <mesh position={[0, 0.78 * heightScale - 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.31, 0.31, 0.06, 16]} />
          <meshStandardMaterial color="#CBD0D8" roughness={0.22} metalness={0.86} />
        </mesh>

        {/* Suspended Polyhedral Energy Crystal Beacon */}
        <mesh ref={beaconRef} position={[0, 0.78 * heightScale - 0.14, 0]} castShadow>
          <octahedronGeometry args={[0.22, 0]} />
          <meshStandardMaterial
            color={crownColor}
            emissive={crownColor}
            emissiveIntensity={isSelected ? 1.15 : flowPhase === 'local_training' ? 0.85 : 0.48}
            roughness={0.2}
            metalness={0.45}
          />
        </mesh>

        {(isHovered || isSelected) && (
          <Html
            position={[0, 0.78 * heightScale + 0.25, 0]}
            center
            distanceFactor={9.5}
            style={{ pointerEvents: 'none' }}
          >
            <div className="whitespace-nowrap rounded-full border border-ed-silver/25 bg-ed-obsidian/95 px-3 py-1 font-mono text-[10px] font-bold text-ed-alabaster shadow-editorial backdrop-blur-md">
              <span className="text-ed-amber">{node.clientId}</span>
              <span className="ml-2 text-ed-silver">
                {(node.aggregationWeight * 100).toFixed(1)}% weight
              </span>
            </div>
          </Html>
        )}
      </group>
    </group>
  )
}

function MeridianConduits({
  nodes,
  selectedClientId,
  flowPhase,
  isPlaying,
  reducedMotion,
}: {
  nodes: ClientNodeTelemetry[]
  selectedClientId: string | null
  flowPhase: FlowPhaseId
  isPlaying: boolean
  reducedMotion: boolean
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const progressRef = useRef<Float32Array>(new Float32Array(TOTAL_PACKETS))

  const curves = useMemo(() => {
    return nodes.map((_, idx) => {
      const [px, py, pz] = clientPosition(idx, nodes.length)
      const start = new THREE.Vector3(px, py + 0.3, pz)
      const mid = new THREE.Vector3(px * 0.46, 1.75, pz * 0.46)
      const end = new THREE.Vector3(0, 0.85, 0)
      return new THREE.QuadraticBezierCurve3(start, mid, end)
    })
  }, [nodes])

  useEffect(() => {
    for (let i = 0; i < TOTAL_PACKETS; i++) {
      progressRef.current[i] = (i % PACKETS_PER_CLIENT) / PACKETS_PER_CLIENT
    }
  }, [])

  useFrame((_, delta) => {
    const inst = meshRef.current
    if (!inst) return
    const transmitting = flowPhase === 'upload' || flowPhase === 'broadcast'
    const active = isPlaying && !reducedMotion && transmitting
    const direction = flowPhase === 'broadcast' ? -1 : 1
    const speed = flowPhase === 'broadcast' ? 0.52 : 0.42
    const dt = Math.min(delta, 0.05)

    for (let c = 0; c < Math.min(curves.length, 5); c++) {
      const curve = curves[c]
      for (let p = 0; p < PACKETS_PER_CLIENT; p++) {
        const idx = c * PACKETS_PER_CLIENT + p
        if (active) {
          let next = progressRef.current[idx] + dt * speed * direction
          if (next > 1) next -= 1
          if (next < 0) next += 1
          progressRef.current[idx] = next
        }
        const pt = curve.getPointAt(progressRef.current[idx])
        dummy.position.copy(pt)
        const s = transmitting ? (active ? 0.072 : 0.045) : 0.001
        dummy.scale.setScalar(s)
        dummy.updateMatrix()
        inst.setMatrixAt(idx, dummy.matrix)
      }
    }
    inst.instanceMatrix.needsUpdate = true
  })

  return (
    <group>
      {curves.map((curve, idx) => {
        const node = nodes[idx]
        const isSelected = node?.clientId === selectedClientId
        const pts = curve.getPoints(36).map((v) => [v.x, v.y, v.z] as [number, number, number])
        return (
          <Line
            key={node?.clientId ?? idx}
            points={pts}
            color={
              isSelected
                ? '#EA9465'
                : flowPhase === 'broadcast'
                  ? '#B8ACD8'
                  : flowPhase === 'aggregation'
                    ? '#912A42'
                    : '#B89552'
            }
            lineWidth={isSelected ? 2.6 : 1.4}
            transparent
            opacity={isSelected ? 0.98 : 0.62}
          />
        )
      })}

      <instancedMesh ref={meshRef} args={[undefined, undefined, TOTAL_PACKETS]}>
        <sphereGeometry args={[1, 10, 10]} />
        <meshStandardMaterial
          color={flowPhase === 'broadcast' ? '#B8ACD8' : '#EA9465'}
          emissive={flowPhase === 'broadcast' ? '#B8ACD8' : '#D96B38'}
          emissiveIntensity={1.1}
          roughness={0.18}
          metalness={0.5}
        />
      </instancedMesh>
    </group>
  )
}

function InteractiveCameraRig({
  resetSignal,
  reducedMotion,
  variant,
  scrollProgress = 0,
}: {
  resetSignal: number
  reducedMotion: boolean
  variant: 'observatory' | 'hero'
  scrollProgress?: number
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { camera, pointer } = useThree()

  useEffect(() => {
    const basePos: [number, number, number] =
      variant === 'hero' ? [1.6, 3.6, 8.4] : [0, 4.1, 7.8]
    camera.position.set(...basePos)
    if (controlsRef.current) {
      controlsRef.current.target.set(variant === 'hero' ? -0.9 : 0, 0.35, 0)
      controlsRef.current.update()
    }
  }, [resetSignal, camera, variant])

  useFrame((_, delta) => {
    if (reducedMotion || variant !== 'hero') return
    const dt = Math.min(delta, 0.05)
    const targetY = 3.6 - scrollProgress * 1.15 + pointer.y * 0.45
    const targetX = 1.6 + pointer.x * 0.85
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, dt * 2.5)
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, dt * 2.2)
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping={!reducedMotion}
      dampingFactor={0.07}
      enablePan={false}
      enableZoom={variant === 'observatory'}
      minDistance={4.8}
      maxDistance={12.0}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2 - 0.1}
      autoRotate={variant === 'hero' && !reducedMotion}
      autoRotateSpeed={0.45}
    />
  )
}

export default function ObservatoryCanvas3D({
  nodes,
  selectedClientId,
  onSelectClient,
  flowPhase,
  isPlaying,
  isVisible,
  reducedMotion,
  cameraResetSignal,
  variant = 'observatory',
  scrollProgress = 0,
}: ObservatorySceneProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      frameloop={isVisible ? 'always' : 'demand'}
      camera={{ position: variant === 'hero' ? [1.6, 3.6, 8.4] : [0, 4.1, 7.8], fov: 42 }}
      gl={{
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      }}
      aria-label="3D Architectural Astrolabe Federated Learning Observatory"
    >
      <color attach="background" args={['#0D0D11']} />
      <fog attach="fog" args={['#0D0D11', 10.5, 22]} />

      {/* Dramatic Observatory Studio Rim Lighting */}
      <ambientLight intensity={0.48} color="#CBD0D8" />
      <hemisphereLight args={['#B8ACD8', '#17171D', 0.55]} />
      <directionalLight
        position={[6, 9, 5]}
        intensity={1.75}
        color="#FFF5EA"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-6, 4, -6]} intensity={0.95} color="#912A42" />
      <directionalLight position={[0, 3, -7]} intensity={0.65} color="#D96B38" />

      <AstrolabeHorizonShader flowPhase={flowPhase} />
      <ObservatoryStarField isPlaying={isPlaying} reducedMotion={reducedMotion} />

      <AstrolabeCoordinatorCore
        flowPhase={flowPhase}
        reducedMotion={reducedMotion}
        isPlaying={isPlaying}
        scrollProgress={scrollProgress}
      />

      {nodes.slice(0, 5).map((node, idx) => (
        <ClientAstrolabeSpire
          key={node.clientId}
          node={node}
          position={clientPosition(idx, Math.min(nodes.length, 5))}
          isSelected={selectedClientId === node.clientId}
          isHovered={hoveredId === node.clientId}
          flowPhase={flowPhase}
          reducedMotion={reducedMotion}
          isPlaying={isPlaying}
          onSelect={() => onSelectClient(node.clientId)}
          onHover={(hover) => setHoveredId(hover ? node.clientId : null)}
        />
      ))}

      <MeridianConduits
        nodes={nodes.slice(0, 5)}
        selectedClientId={selectedClientId}
        flowPhase={flowPhase}
        isPlaying={isPlaying}
        reducedMotion={reducedMotion}
      />

      <InteractiveCameraRig
        resetSignal={cameraResetSignal}
        reducedMotion={reducedMotion}
        variant={variant}
        scrollProgress={scrollProgress}
      />
    </Canvas>
  )
}
