import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ClientNodeTelemetry, FlowPhaseId, ObservatorySceneProps } from './observatoryTypes'

const RING_RADIUS = 3.25
const PACKETS_PER_CLIENT = 8
const TOTAL_PACKETS = 5 * PACKETS_PER_CLIENT

function clientPosition(index: number, total: number): [number, number, number] {
  const angle = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5
  return [Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS]
}

function FloorRadarShader() {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#22d3ee') },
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
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float ring1 = smoothstep(0.015, 0.0, abs(r - 0.56));
          float ring2 = smoothstep(0.012, 0.0, abs(r - 0.32));
          float pulse = smoothstep(0.04, 0.0, abs(r - fract(uTime * 0.22) * 0.85)) * 0.35;
          float fade = clamp(1.0 - r * 1.05, 0.0, 1.0);
          float alpha = (ring1 * 0.22 + ring2 * 0.16 + pulse) * fade;
          gl_FragColor = vec4(uColor, alpha);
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
    const dt = Math.min(delta, 0.05)
    material.uniforms.uTime.value += dt
  })

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.38, 0]} material={material}>
      <planeGeometry args={[12, 12]} />
    </mesh>
  )
}

function CoordinatorCore({
  flowPhase,
  reducedMotion,
  isPlaying,
}: {
  flowPhase: FlowPhaseId
  reducedMotion: boolean
  isPlaying: boolean
}) {
  const outerRef = useRef<THREE.Mesh>(null)
  const gimbalARef = useRef<THREE.Mesh>(null)
  const gimbalBRef = useRef<THREE.Mesh>(null)

  useFrame((_, delta) => {
    if (reducedMotion || !isPlaying) return
    const dt = Math.min(delta, 0.05)
    const speedMult = flowPhase === 'aggregation' ? 2.1 : 0.75
    if (outerRef.current) {
      outerRef.current.rotation.y += dt * 0.45 * speedMult
    }
    if (gimbalARef.current) {
      gimbalARef.current.rotation.z += dt * 0.55 * speedMult
    }
    if (gimbalBRef.current) {
      gimbalBRef.current.rotation.x -= dt * 0.4 * speedMult
    }
  })

  const coreAccent =
    flowPhase === 'aggregation'
      ? '#38bdf8'
      : flowPhase === 'broadcast'
        ? '#10b981'
        : '#22d3ee'

  return (
    <group position={[0, 0.45, 0]}>
      {/* Central FedAvg Coordinator Sphere/Icosahedron */}
      <mesh ref={outerRef}>
        <icosahedronGeometry args={[0.62, 1]} />
        <meshStandardMaterial
          color="#0f172a"
          emissive={coreAccent}
          emissiveIntensity={flowPhase === 'aggregation' ? 0.55 : 0.25}
          metalness={0.65}
          roughness={0.28}
        />
      </mesh>
      <mesh>
        <icosahedronGeometry args={[0.66, 1]} />
        <meshBasicMaterial color={coreAccent} wireframe transparent opacity={0.45} />
      </mesh>
      <mesh ref={gimbalARef} rotation={[Math.PI / 3, 0, 0]}>
        <torusGeometry args={[0.92, 0.018, 12, 48]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.55} />
      </mesh>
      <mesh ref={gimbalBRef} rotation={[-Math.PI / 4, Math.PI / 5, 0]}>
        <torusGeometry args={[1.08, 0.014, 12, 48]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.35} />
      </mesh>
      <Html position={[0, 1.38, 0]} center style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded border border-obs-cyan/40 bg-obs-void/90 px-2 py-0.5 font-mono text-[10px] font-medium text-obs-cyan">
          FedAvg Core
        </div>
      </Html>
    </group>
  )
}

function ClientNodeMesh({
  node,
  position,
  isSelected,
  isHovered,
  onHover,
  onSelect,
  flowPhase,
  reducedMotion,
  isPlaying,
}: {
  node: ClientNodeTelemetry
  position: [number, number, number]
  isSelected: boolean
  isHovered: boolean
  onHover: (hovering: boolean) => void
  onSelect: () => void
  flowPhase: FlowPhaseId
  reducedMotion: boolean
  isPlaying: boolean
}) {
  const ringRef = useRef<THREE.Mesh>(null)
  const maliciousRatio =
    node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.27

  // Height & base radius encode real client sample count & aggregation weight
  const pillarHeight = Math.max(0.45, Math.min(1.65, 0.35 + node.aggregationWeight * 2.2))
  const baseRadius = Math.max(0.32, Math.min(0.68, 0.28 + node.aggregationWeight * 0.72))

  // Semantic accent: cool cyan -> signal amber when malicious skew is high
  const accentColor = maliciousRatio > 0.5 ? '#f59e0b' : '#22d3ee'
  const highlight = isSelected || isHovered

  useFrame((state) => {
    if (!ringRef.current || reducedMotion || !isPlaying) return
    const pulse =
      flowPhase === 'local_training'
        ? 1 + Math.sin(state.clock.elapsedTime * 3.5) * 0.08
        : 1
    ringRef.current.scale.set(pulse, pulse, 1)
  })

  return (
    <group position={position}>
      {/* Selection / Status Orbital Base Ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.34, 0]}>
        <ringGeometry args={[baseRadius * 1.15, baseRadius * 1.32, 32]} />
        <meshBasicMaterial
          color={isSelected ? '#ffffff' : accentColor}
          transparent
          opacity={highlight ? 0.95 : 0.4}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Octagonal Client Pedestal */}
      <mesh position={[0, -0.26, 0]}>
        <cylinderGeometry args={[baseRadius, baseRadius * 1.08, 0.16, 8]} />
        <meshStandardMaterial color="#131e34" metalness={0.55} roughness={0.35} />
      </mesh>

      {/* Interactive Volume Pillar representing Training Sample Share */}
      <mesh
        position={[0, -0.18 + pillarHeight / 2, 0]}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
          onHover(true)
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto'
          onHover(false)
        }}
        onClick={(e) => {
          e.stopPropagation()
          onSelect()
        }}
      >
        <cylinderGeometry args={[baseRadius * 0.62, baseRadius * 0.72, pillarHeight, 6]} />
        <meshStandardMaterial
          color={highlight ? '#1e293b' : '#0d1526'}
          emissive={accentColor}
          emissiveIntensity={highlight ? 0.6 : flowPhase === 'local_training' ? 0.35 : 0.18}
          metalness={0.45}
          roughness={0.3}
        />
      </mesh>

      <Html
        position={[0, pillarHeight + 0.16, 0]}
        center
        style={{ pointerEvents: 'none' }}
      >
        <div
          className={`whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] ${
            isSelected
              ? 'border-obs-cyan bg-obs-panel text-white'
              : 'border-obs-border bg-obs-void/90 text-obs-muted'
          }`}
        >
          {node.clientId} · {(node.aggregationWeight * 100).toFixed(1)}%
        </div>
      </Html>
    </group>
  )
}

function InstancedPacketStream({
  positions,
  flowPhase,
  reducedMotion,
  isPlaying,
}: {
  positions: [number, number, number][]
  flowPhase: FlowPhaseId
  reducedMotion: boolean
  isPlaying: boolean
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useFrame((state) => {
    const mesh = meshRef.current
    if (!mesh) return

    const active = (flowPhase === 'upload' || flowPhase === 'broadcast') && !reducedMotion && isPlaying
    const elapsed = state.clock.elapsedTime

    let idx = 0
    for (let c = 0; c < positions.length; c += 1) {
      const [cx, , cz] = positions[c]
      for (let p = 0; p < PACKETS_PER_CLIENT; p += 1) {
        if (!active) {
          dummy.scale.set(0.0001, 0.0001, 0.0001)
          dummy.position.set(0, -10, 0)
        } else {
          const offset = (elapsed * 0.55 + p / PACKETS_PER_CLIENT + c * 0.13) % 1
          const t = flowPhase === 'upload' ? offset : 1 - offset
          const px = THREE.MathUtils.lerp(cx, 0, t)
          const pz = THREE.MathUtils.lerp(cz, 0, t)
          const py = THREE.MathUtils.lerp(-0.05, 0.45, t) + Math.sin(t * Math.PI) * 0.35
          const s = 0.055 + Math.sin(t * Math.PI) * 0.03
          dummy.position.set(px, py, pz)
          dummy.rotation.set(elapsed + idx, elapsed * 0.7, 0)
          dummy.scale.set(s, s, s)
        }
        dummy.updateMatrix()
        mesh.setMatrixAt(idx, dummy.matrix)
        idx += 1
      }
    }
    mesh.instanceMatrix.needsUpdate = true
  })

  const streamColor = flowPhase === 'broadcast' ? '#10b981' : '#22d3ee'

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, TOTAL_PACKETS]}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={streamColor} />
    </instancedMesh>
  )
}

function CameraController({
  resetSignal,
}: {
  resetSignal: number
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { camera } = useThree()

  useEffect(() => {
    if (resetSignal === 0) return
    camera.position.set(0, 4.3, 6.8)
    camera.lookAt(0, 0.2, 0)
    controlsRef.current?.reset()
  }, [resetSignal, camera])

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      enableZoom={true}
      minDistance={4.2}
      maxDistance={10.5}
      maxPolarAngle={Math.PI * 0.47}
      minPolarAngle={0.25}
      dampingFactor={0.08}
      enableDamping={true}
    />
  )
}

function SceneContent({
  nodes,
  selectedClientId,
  onSelectClient,
  flowPhase,
  isPlaying,
  reducedMotion,
  cameraResetSignal,
}: ObservatorySceneProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const nodePositions = useMemo(
    () => nodes.map((_, i) => clientPosition(i, nodes.length)),
    [nodes]
  )

  return (
    <>
      <color attach="background" args={['#05080f']} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[5, 8, 5]} intensity={1.1} color="#e2e8f0" />
      <pointLight position={[0, 2.2, 0]} intensity={1.8} distance={8} color="#22d3ee" />

      <FloorRadarShader />

      <CoordinatorCore
        flowPhase={flowPhase}
        reducedMotion={reducedMotion}
        isPlaying={isPlaying}
      />

      {nodes.map((node, i) => {
        const pos = nodePositions[i]
        const selected = selectedClientId === node.clientId
        const hovered = hoveredId === node.clientId
        return (
          <group key={node.clientId}>
            <Line
              points={[
                [pos[0], 0.05, pos[2]],
                [0, 0.45, 0],
              ]}
              color={selected || hovered ? '#22d3ee' : '#1e2d47'}
              lineWidth={selected || hovered ? 2.2 : 1.1}
              transparent
              opacity={selected || hovered ? 0.95 : 0.65}
            />
            <ClientNodeMesh
              node={node}
              position={pos}
              isSelected={selected}
              isHovered={hovered}
              onHover={(h) => setHoveredId(h ? node.clientId : null)}
              onSelect={() => onSelectClient(node.clientId)}
              flowPhase={flowPhase}
              reducedMotion={reducedMotion}
              isPlaying={isPlaying}
            />
          </group>
        )
      })}

      <InstancedPacketStream
        positions={nodePositions}
        flowPhase={flowPhase}
        reducedMotion={reducedMotion}
        isPlaying={isPlaying}
      />

      <CameraController resetSignal={cameraResetSignal} />
    </>
  )
}

export default function ObservatoryCanvas3D(props: ObservatorySceneProps) {
  const frameloop =
    props.isVisible && props.isPlaying && !props.reducedMotion ? 'always' : 'demand'

  return (
    <Canvas
      frameloop={frameloop}
      dpr={[1, 1.75]}
      camera={{ position: [0, 4.3, 6.8], fov: 45, near: 0.1, far: 50 }}
      gl={{ antialias: true, powerPreference: 'default' }}
      aria-label="Interactive 3D visualization of five federated learning clients connected to the central FedAvg coordinator"
    >
      <SceneContent {...props} />
    </Canvas>
  )
}
