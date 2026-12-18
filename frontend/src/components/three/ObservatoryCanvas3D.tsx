import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ClientNodeTelemetry, FlowPhaseId, ObservatorySceneProps } from './observatoryTypes'

const RING_RADIUS = 3.25
const PACKETS_PER_CLIENT = 7
const TOTAL_PACKETS = 5 * PACKETS_PER_CLIENT

function clientPosition(index: number, total: number): [number, number, number] {
  const angle = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5
  return [Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS]
}

function ArchitecturalPlinthShader() {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uInk: { value: new THREE.Color('#294B3A') },
        uRing: { value: new THREE.Color('#B8ACD8') },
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
        uniform vec3 uInk;
        uniform vec3 uRing;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float outer = smoothstep(0.012, 0.0, abs(r - 0.72));
          float mid = smoothstep(0.01, 0.0, abs(r - 0.48));
          float inner = smoothstep(0.01, 0.0, abs(r - 0.22));
          float pulse = smoothstep(0.035, 0.0, abs(r - fract(uTime * 0.16) * 0.8)) * 0.25;
          float fade = clamp(1.0 - r * 1.08, 0.0, 1.0);
          vec3 col = mix(uInk, uRing, smoothstep(0.25, 0.55, r));
          float alpha = (outer * 0.22 + mid * 0.18 + inner * 0.25 + pulse) * fade;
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
    <group position={[0, -0.42, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[5.4, 64]} />
        <meshStandardMaterial color="#F4F1E9" roughness={0.92} metalness={0.04} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={material}>
        <planeGeometry args={[11, 11]} />
      </mesh>
    </group>
  )
}

function CoordinatorSculpture({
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
  const monolithRef = useRef<THREE.Group>(null)
  const brassRingRef = useRef<THREE.Mesh>(null)
  const lavenderRingRef = useRef<THREE.Mesh>(null)

  useFrame(({ clock }, delta) => {
    if (reducedMotion || !isPlaying) return
    const dt = Math.min(delta, 0.05)
    const speedMult = flowPhase === 'aggregation' ? 1.85 : 0.75
    if (monolithRef.current) {
      monolithRef.current.rotation.y += dt * 0.35 * speedMult
      monolithRef.current.position.y =
        0.58 + Math.sin(clock.elapsedTime * 1.3) * 0.045 + scrollProgress * 0.15
    }
    if (brassRingRef.current) {
      brassRingRef.current.rotation.z += dt * 0.45 * speedMult
    }
    if (lavenderRingRef.current) {
      lavenderRingRef.current.rotation.x -= dt * 0.32 * speedMult
    }
  })

  const crownColor =
    flowPhase === 'broadcast'
      ? '#C5ED70'
      : flowPhase === 'aggregation'
        ? '#B8ACD8'
        : '#C9A962'

  return (
    <group>
      {/* Plinth pedestal */}
      <mesh position={[0, -0.25, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.92, 1.05, 0.3, 32]} />
        <meshStandardMaterial color="#202522" roughness={0.65} metalness={0.18} />
      </mesh>

      {/* Main Sculptural Coordinator Monolith */}
      <group ref={monolithRef} position={[0, 0.58, 0]}>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.48, 0.58, 1.35, 8]} />
          <meshStandardMaterial color="#294B3A" roughness={0.44} metalness={0.22} />
        </mesh>

        {/* Electric Lime Precision Cap */}
        <mesh position={[0, 0.74, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.48, 0.14, 8]} />
          <meshStandardMaterial
            color={crownColor}
            emissive="#C5ED70"
            emissiveIntensity={flowPhase === 'aggregation' ? 0.28 : 0.12}
            roughness={0.32}
            metalness={0.35}
          />
        </mesh>

        {/* Outer Brushed Brass Gimbal Ring */}
        <mesh ref={brassRingRef} rotation={[Math.PI / 2.6, 0.35, 0]}>
          <torusGeometry args={[0.92, 0.025, 16, 72]} />
          <meshStandardMaterial color="#C9A962" roughness={0.28} metalness={0.78} />
        </mesh>

        {/* Muted Lavender Equatorial Ring */}
        <mesh ref={lavenderRingRef} rotation={[Math.PI / 3.4, -0.45, 0.5]}>
          <torusGeometry args={[1.12, 0.018, 14, 72]} />
          <meshStandardMaterial color="#B8ACD8" roughness={0.42} metalness={0.45} />
        </mesh>
      </group>
    </group>
  )
}

function ClientMonolith({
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
  const pillarRef = useRef<THREE.Group>(null)
  const heightScale = Math.max(0.75, Math.min(1.55, 0.68 + node.aggregationWeight * 2.2))

  const malRatio =
    node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
  const isSkewed = malRatio > 0.35

  const capColor = isSelected ? '#C5ED70' : isSkewed ? '#E98262' : '#B8ACD8'
  const pillarBodyColor = isSelected ? '#294B3A' : isHovered ? '#202522' : '#303632'

  useFrame(({ clock }) => {
    if (!pillarRef.current) return
    if (reducedMotion || !isPlaying) {
      pillarRef.current.position.y = isHovered || isSelected ? 0.12 : 0
      return
    }
    const offset = node.clientId.charCodeAt(node.clientId.length - 1) * 0.9
    const activePulse = flowPhase === 'local_training' ? 0.055 : 0.025
    pillarRef.current.position.y =
      (isHovered || isSelected ? 0.12 : 0) +
      Math.sin(clock.elapsedTime * 1.9 + offset) * activePulse
  })

  return (
    <group position={position}>
      {/* Floor Shadowed Footing Pad */}
      <mesh position={[0, -0.36, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[0.42, 0.54, 32]} />
        <meshBasicMaterial
          color={isSelected ? '#294B3A' : '#D7D3C9'}
          transparent
          opacity={isSelected ? 0.9 : 0.65}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group
        ref={pillarRef}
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
        {/* Stepped Architectural Ceramic/Charcoal Block */}
        <mesh position={[0, (0.68 * heightScale) / 2 - 0.34, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.32, 0.38, 0.68 * heightScale, 6]} />
          <meshStandardMaterial color={pillarBodyColor} roughness={0.5} metalness={0.18} />
        </mesh>

        {/* Top Indicator Crown */}
        <mesh position={[0, 0.68 * heightScale - 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.32, 0.09, 6]} />
          <meshStandardMaterial
            color={capColor}
            emissive={isSelected ? '#C5ED70' : '#000000'}
            emissiveIntensity={isSelected ? 0.25 : 0}
            roughness={0.35}
            metalness={0.28}
          />
        </mesh>

        {(isHovered || isSelected) && (
          <Html
            position={[0, 0.68 * heightScale + 0.14, 0]}
            center
            distanceFactor={9}
            style={{ pointerEvents: 'none' }}
          >
            <div className="whitespace-nowrap rounded-full border border-cs-border bg-cs-paper/95 px-2.5 py-1 font-mono text-[10px] font-semibold text-cs-charcoal shadow-soft">
              <span>{node.clientId}</span>
              <span className="ml-1.5 text-cs-forest">
                {(node.aggregationWeight * 100).toFixed(1)}%
              </span>
            </div>
          </Html>
        )}
      </group>
    </group>
  )
}

function ConduitNetwork({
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
      const start = new THREE.Vector3(px, py + 0.15, pz)
      const mid = new THREE.Vector3(px * 0.5, 1.1, pz * 0.5)
      const end = new THREE.Vector3(0, 0.62, 0)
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
    const active = isPlaying && !reducedMotion && (flowPhase === 'upload' || flowPhase === 'broadcast')
    const direction = flowPhase === 'broadcast' ? -1 : 1
    const speed = flowPhase === 'broadcast' ? 0.42 : 0.34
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
        const s = active ? 0.068 : 0.04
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
        const pts = curve.getPoints(28).map((v) => [v.x, v.y, v.z] as [number, number, number])
        return (
          <Line
            key={node?.clientId ?? idx}
            points={pts}
            color={
              isSelected
                ? '#294B3A'
                : flowPhase === 'broadcast'
                  ? '#C5ED70'
                  : '#B8ACD8'
            }
            lineWidth={isSelected ? 2.4 : 1.3}
            transparent
            opacity={isSelected ? 0.95 : 0.6}
          />
        )
      })}

      <instancedMesh ref={meshRef} args={[undefined, undefined, TOTAL_PACKETS]}>
        <sphereGeometry args={[1, 10, 10]} />
        <meshStandardMaterial
          color={flowPhase === 'broadcast' ? '#C5ED70' : '#E98262'}
          roughness={0.28}
          metalness={0.45}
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
      variant === 'hero' ? [0, 3.8, 7.6] : [0, 4.1, 7.2]
    camera.position.set(...basePos)
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0.25, 0)
      controlsRef.current.update()
    }
  }, [resetSignal, camera, variant])

  useFrame(() => {
    if (variant === 'hero' && !reducedMotion) {
      camera.position.y = 3.8 - scrollProgress * 0.85
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
      enablePan={false}
      enableZoom={variant === 'observatory'}
      minDistance={4.2}
      maxDistance={11.5}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2 - 0.12}
      autoRotate={variant === 'hero' && !reducedMotion}
      autoRotateSpeed={0.55}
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
      camera={{ position: variant === 'hero' ? [0, 3.8, 7.6] : [0, 4.1, 7.2], fov: 40 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      aria-label="3D Architectural Federated Learning Observatory"
    >
      <color attach="background" args={['#E8E4DA']} />
      <fog attach="fog" args={['#E8E4DA', 11, 22]} />

      {/* Warm Studio Daylight Lighting Rig */}
      <ambientLight intensity={0.72} color="#FAF8F3" />
      <hemisphereLight args={['#FAF8F3', '#D7D3C9', 0.55]} />
      <directionalLight
        position={[6, 9, 5]}
        intensity={1.25}
        color="#FFFDF8"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-5, 4, -5]} intensity={0.42} color="#B8ACD8" />

      <ArchitecturalPlinthShader />

      <CoordinatorSculpture
        flowPhase={flowPhase}
        reducedMotion={reducedMotion}
        isPlaying={isPlaying}
        scrollProgress={scrollProgress}
      />

      {nodes.slice(0, 5).map((node, idx) => (
        <ClientMonolith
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

      <ConduitNetwork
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
