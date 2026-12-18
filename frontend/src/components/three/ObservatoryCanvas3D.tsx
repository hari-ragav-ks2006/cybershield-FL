import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ClientNodeTelemetry, FlowPhaseId, ObservatorySceneProps } from './observatoryTypes'

const RING_RADIUS = 3.35
const PACKETS_PER_CLIENT = 8
const TOTAL_PACKETS = 5 * PACKETS_PER_CLIENT

function clientPosition(index: number, total: number): [number, number, number] {
  const angle = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5
  return [Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS]
}

function AstrolabeHorizonShader() {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uBurgundy: { value: new THREE.Color('#6B1D2F') },
        uBrass: { value: new THREE.Color('#A68446') },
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
        uniform vec3 uBrass;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float angle = atan(p.y, p.x);

          // Concentric astrolabe calibration circles
          float cOuter = smoothstep(0.01, 0.0, abs(r - 0.78));
          float cMid = smoothstep(0.008, 0.0, abs(r - 0.55));
          float cInner = smoothstep(0.009, 0.0, abs(r - 0.28));

          // Azimuth degree ticks (every 30 deg = 12 radials)
          float ticks = smoothstep(0.018, 0.0, abs(sin(angle * 6.0))) * step(0.52, r) * step(r, 0.80);

          // Slow calibrated telemetry radar sweep wave
          float wave = smoothstep(0.04, 0.0, abs(r - fract(uTime * 0.14) * 0.82)) * 0.22;
          float fade = clamp(1.0 - r * 1.06, 0.0, 1.0);

          vec3 col = mix(uBrass, uBurgundy, smoothstep(0.28, 0.75, r));
          float alpha = (cOuter * 0.28 + cMid * 0.20 + cInner * 0.30 + ticks * 0.18 + wave) * fade;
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
  })

  return (
    <group position={[0, -0.45, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[5.6, 64]} />
        <meshStandardMaterial color="#F6F3EC" roughness={0.9} metalness={0.05} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} material={material}>
        <planeGeometry args={[11.2, 11.2]} />
      </mesh>
    </group>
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
  const outerRingRef = useRef<THREE.Mesh>(null)
  const eclipticRingRef = useRef<THREE.Mesh>(null)
  const meridianRingRef = useRef<THREE.Mesh>(null)
  const innerOctaRef = useRef<THREE.Mesh>(null)

  useFrame(({ clock }, delta) => {
    if (reducedMotion || !isPlaying) return
    const dt = Math.min(delta, 0.05)
    const speedMult =
      flowPhase === 'aggregation' ? 2.25 : flowPhase === 'broadcast' ? 1.35 : 0.7

    if (coreGroupRef.current) {
      coreGroupRef.current.position.y =
        0.72 + Math.sin(clock.elapsedTime * 1.15) * 0.04 + scrollProgress * 0.16
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.y += dt * 0.32 * speedMult
    }
    if (eclipticRingRef.current) {
      eclipticRingRef.current.rotation.z += dt * 0.48 * speedMult
      eclipticRingRef.current.rotation.x += dt * 0.18 * speedMult
    }
    if (meridianRingRef.current) {
      meridianRingRef.current.rotation.y -= dt * 0.56 * speedMult
    }
    if (innerOctaRef.current) {
      innerOctaRef.current.rotation.y += dt * 0.65 * speedMult
      innerOctaRef.current.rotation.z += dt * 0.25 * speedMult
    }
  })

  const coreEmissive =
    flowPhase === 'aggregation'
      ? '#D96B38'
      : flowPhase === 'broadcast'
        ? '#A68446'
        : '#6B1D2F'

  return (
    <group>
      {/* Heavy Astrolabe Base Pedestal */}
      <mesh position={[0, -0.26, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.88, 1.08, 0.34, 32]} />
        <meshStandardMaterial color="#1C1C1E" roughness={0.55} metalness={0.32} />
      </mesh>
      <mesh position={[0, -0.07, 0]} castShadow>
        <cylinderGeometry args={[0.62, 0.72, 0.06, 32]} />
        <meshStandardMaterial color="#A68446" roughness={0.3} metalness={0.82} />
      </mesh>

      {/* Suspended 3-Gimbal Architectural Astrolabe Assembly */}
      <group ref={coreGroupRef} position={[0, 0.72, 0]}>
        {/* 1. Outer Celestial Equator Brass Ring */}
        <mesh ref={outerRingRef} rotation={[Math.PI / 2 - 0.18, 0.2, 0]} castShadow>
          <torusGeometry args={[1.28, 0.032, 16, 80]} />
          <meshStandardMaterial color="#A68446" roughness={0.25} metalness={0.84} />
        </mesh>

        {/* 2. Tilted Charcoal Ecliptic Ring */}
        <mesh ref={eclipticRingRef} rotation={[Math.PI / 3.1, 0.45, 0.3]} castShadow>
          <torusGeometry args={[1.05, 0.026, 16, 72]} />
          <meshStandardMaterial color="#1C1C1E" roughness={0.42} metalness={0.62} />
        </mesh>

        {/* 3. Inner Burgundy Meridian Ring */}
        <mesh ref={meridianRingRef} rotation={[Math.PI / 2.2, -0.5, 0.75]} castShadow>
          <torusGeometry args={[0.82, 0.024, 16, 64]} />
          <meshStandardMaterial
            color="#6B1D2F"
            emissive="#6B1D2F"
            emissiveIntensity={flowPhase === 'aggregation' ? 0.35 : 0.12}
            roughness={0.36}
            metalness={0.45}
          />
        </mesh>

        {/* 4. Central Polyhedral FedAvg Core */}
        <mesh ref={innerOctaRef} castShadow>
          <octahedronGeometry args={[0.46, 0]} />
          <meshStandardMaterial
            color="#6B1D2F"
            emissive={coreEmissive}
            emissiveIntensity={flowPhase === 'aggregation' ? 0.58 : 0.22}
            roughness={0.32}
            metalness={0.5}
          />
        </mesh>

        {/* Precision Meridian Wire Shell */}
        <mesh rotation={[0.4, 0.6, 0]}>
          <icosahedronGeometry args={[0.56, 1]} />
          <meshBasicMaterial color="#A68446" wireframe transparent opacity={0.35} />
        </mesh>
      </group>
    </group>
  )
}

function ClientAzimuthStation({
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
  const rotorRef = useRef<THREE.Group>(null)
  const heightScale = Math.max(0.75, Math.min(1.55, 0.68 + node.aggregationWeight * 2.2))

  const malRatio =
    node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
  const isHighSkew = malRatio > 0.35

  const capColor = isSelected ? '#6B1D2F' : isHighSkew ? '#D96B38' : '#A68446'
  const columnColor = isSelected ? '#1C1C1E' : isHovered ? '#2E2D2A' : '#3A3834'

  useFrame(({ clock }, delta) => {
    if (!rotorRef.current) return
    if (reducedMotion || !isPlaying) {
      rotorRef.current.position.y = isHovered || isSelected ? 0.12 : 0
      return
    }
    const offset = node.clientId.charCodeAt(node.clientId.length - 1) * 1.1
    const amplitude = flowPhase === 'local_training' ? 0.065 : 0.025
    rotorRef.current.position.y =
      (isHovered || isSelected ? 0.12 : 0) +
      Math.sin(clock.elapsedTime * 2.0 + offset) * amplitude
    if (flowPhase === 'local_training') {
      rotorRef.current.rotation.y += Math.min(delta, 0.05) * 0.6
    }
  })

  return (
    <group position={position}>
      {/* Brass Floor Azimuth Marker */}
      <mesh position={[0, -0.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.56, 32]} />
        <meshBasicMaterial
          color={isSelected ? '#6B1D2F' : '#A68446'}
          transparent
          opacity={isSelected ? 0.92 : 0.55}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group
        ref={rotorRef}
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
        {/* Architectural Charcoal Sextant Pillar */}
        <mesh position={[0, (0.68 * heightScale) / 2 - 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.28, 0.36, 0.68 * heightScale, 8]} />
          <meshStandardMaterial color={columnColor} roughness={0.48} metalness={0.28} />
        </mesh>

        {/* Brass Collar */}
        <mesh position={[0, 0.68 * heightScale - 0.34, 0]} castShadow>
          <cylinderGeometry args={[0.31, 0.31, 0.05, 16]} />
          <meshStandardMaterial color="#A68446" roughness={0.28} metalness={0.82} />
        </mesh>

        {/* Burgundy / Muted Orange Telemetry Beacon Cap */}
        <mesh position={[0, 0.68 * heightScale - 0.25, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.26, 0.1, 8]} />
          <meshStandardMaterial
            color={capColor}
            emissive={isSelected ? '#6B1D2F' : isHighSkew ? '#D96B38' : '#000000'}
            emissiveIntensity={isSelected ? 0.35 : isHighSkew ? 0.22 : 0}
            roughness={0.35}
            metalness={0.32}
          />
        </mesh>

        {(isHovered || isSelected) && (
          <Html
            position={[0, 0.68 * heightScale + 0.14, 0]}
            center
            distanceFactor={9}
            style={{ pointerEvents: 'none' }}
          >
            <div className="whitespace-nowrap rounded-full border border-ed-hairline bg-ed-paper/95 px-2.5 py-1 font-mono text-[10px] font-bold text-ed-charcoal shadow-plate">
              <span>{node.clientId}</span>
              <span className="ml-1.5 text-ed-burgundy">
                {(node.aggregationWeight * 100).toFixed(1)}%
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
      const start = new THREE.Vector3(px, py + 0.16, pz)
      const mid = new THREE.Vector3(px * 0.48, 1.38, pz * 0.48)
      const end = new THREE.Vector3(0, 0.72, 0)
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
    const speed = flowPhase === 'broadcast' ? 0.44 : 0.36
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
        const s = transmitting ? (active ? 0.068 : 0.045) : 0.001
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
        const pts = curve.getPoints(32).map((v) => [v.x, v.y, v.z] as [number, number, number])
        return (
          <Line
            key={node?.clientId ?? idx}
            points={pts}
            color={
              isSelected
                ? '#6B1D2F'
                : flowPhase === 'broadcast'
                  ? '#A68446'
                  : '#D96B38'
            }
            lineWidth={isSelected ? 2.5 : 1.35}
            transparent
            opacity={isSelected ? 0.95 : 0.58}
          />
        )
      })}

      <instancedMesh ref={meshRef} args={[undefined, undefined, TOTAL_PACKETS]}>
        <sphereGeometry args={[1, 10, 10]} />
        <meshStandardMaterial
          color={flowPhase === 'broadcast' ? '#6B1D2F' : '#D96B38'}
          emissive={flowPhase === 'broadcast' ? '#6B1D2F' : '#D96B38'}
          emissiveIntensity={0.28}
          roughness={0.25}
          metalness={0.62}
        />
      </instancedMesh>
    </group>
  )
}

function CameraController({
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
  const { camera } = useThree()

  useEffect(() => {
    const basePos: [number, number, number] =
      variant === 'hero' ? [0, 3.9, 7.9] : [0, 4.2, 7.4]
    camera.position.set(...basePos)
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0.3, 0)
      controlsRef.current.update()
    }
  }, [resetSignal, camera, variant])

  useFrame(() => {
    if (variant === 'hero' && !reducedMotion) {
      camera.position.y = 3.9 - scrollProgress * 0.9
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
      enablePan={false}
      enableZoom={variant === 'observatory'}
      minDistance={4.4}
      maxDistance={11.5}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2 - 0.12}
      autoRotate={variant === 'hero' && !reducedMotion}
      autoRotateSpeed={0.5}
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
      camera={{ position: variant === 'hero' ? [0, 3.9, 7.9] : [0, 4.2, 7.4], fov: 40 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      aria-label="3D Architectural Astrolabe Federated Learning Observatory"
    >
      <color attach="background" args={['#EDE7DC']} />
      <fog attach="fog" args={['#EDE7DC', 11.5, 22]} />

      {/* Warm Observatory Studio Lighting */}
      <ambientLight intensity={0.75} color="#FCFBF8" />
      <hemisphereLight args={['#FCFBF8', '#D8D1C5', 0.6]} />
      <directionalLight
        position={[6, 9, 5]}
        intensity={1.3}
        color="#FFFDF8"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-5, 4, -5]} intensity={0.45} color="#D96B38" />

      <AstrolabeHorizonShader />

      <AstrolabeCoordinatorCore
        flowPhase={flowPhase}
        reducedMotion={reducedMotion}
        isPlaying={isPlaying}
        scrollProgress={scrollProgress}
      />

      {nodes.slice(0, 5).map((node, idx) => (
        <ClientAzimuthStation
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

      <CameraController
        resetSignal={cameraResetSignal}
        reducedMotion={reducedMotion}
        variant={variant}
        scrollProgress={scrollProgress}
      />
    </Canvas>
  )
}
