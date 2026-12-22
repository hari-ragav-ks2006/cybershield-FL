import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

export type SculptureMotionMode = 'harmonic' | 'poised'

export interface LandingSculpture3DProps {
  motionMode: SculptureMotionMode
  scrollProgress: number
  isVisible: boolean
  reducedMotion: boolean
  resetSignal: number
}

function StudioAtmosphereDust({
  speedFactor,
  reducedMotion,
}: {
  speedFactor: number
  reducedMotion: boolean
}) {
  const pointsRef = useRef<THREE.Points>(null)

  const geometry = useMemo(() => {
    const count = 90
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      const theta = ((i * 137.5) % 360) * (Math.PI / 180)
      const radius = 3.2 + ((i * 19) % 36) / 6.2
      const y = ((i % 13) - 6) * 0.65
      positions[i * 3] = Math.cos(theta) * radius + 1.4
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = Math.sin(theta) * radius - 1.2
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geo
  }, [])

  useEffect(() => {
    return () => {
      geometry.dispose()
    }
  }, [geometry])

  useFrame((_, delta) => {
    if (reducedMotion || !pointsRef.current) return
    pointsRef.current.rotation.y += Math.min(delta, 0.05) * 0.018 * speedFactor
  })

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        size={0.028}
        color="#CBD0D8"
        transparent
        opacity={0.28}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  )
}

function KineticRibbonSculpture({
  motionMode,
  scrollProgress,
  reducedMotion,
}: {
  motionMode: SculptureMotionMode
  scrollProgress: number
  reducedMotion: boolean
}) {
  const masterRef = useRef<THREE.Group>(null)
  const chromeKnotRef = useRef<THREE.Mesh>(null)
  const glassRibbonRef = useRef<THREE.Mesh>(null)
  const silverHaloRef = useRef<THREE.Mesh>(null)
  const orangeFilamentRef = useRef<THREE.Mesh>(null)
  const liquidCoreRef = useRef<THREE.Mesh>(null)

  const speedFactor = motionMode === 'poised' ? 0.35 : 1.0

  // Smooth procedural organic glass curve (3-lobe spatial harmonic)
  const glassCurveGeometry = useMemo(() => {
    const pts: THREE.Vector3[] = []
    const steps = 160
    for (let i = 0; i < steps; i += 1) {
      const t = (i / steps) * Math.PI * 2
      const x = Math.sin(t) * 1.45 + 0.34 * Math.sin(3 * t)
      const y = 0.68 * Math.cos(2 * t)
      const z = Math.cos(t) * 1.38 - 0.28 * Math.cos(3 * t)
      pts.push(new THREE.Vector3(x, y, z))
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5)
    return new THREE.TubeGeometry(curve, 260, 0.068, 32, true)
  }, [])

  useEffect(() => {
    return () => {
      glassCurveGeometry.dispose()
    }
  }, [glassCurveGeometry])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime
    const { pointer } = state

    if (masterRef.current) {
      // Smooth damped pointer reaction + scroll elevation transform
      const targetRotY = reducedMotion ? -0.35 : pointer.x * 0.44 + elapsed * 0.08 * speedFactor
      const targetRotX = reducedMotion ? 0.14 : -pointer.y * 0.26 + scrollProgress * 0.55
      const targetY = 0.18 + scrollProgress * 0.72
      const targetScale = 1.0 + scrollProgress * 0.08

      masterRef.current.rotation.y = THREE.MathUtils.damp(
        masterRef.current.rotation.y,
        targetRotY,
        3.0,
        dt
      )
      masterRef.current.rotation.x = THREE.MathUtils.damp(
        masterRef.current.rotation.x,
        targetRotX,
        3.0,
        dt
      )
      masterRef.current.position.y = THREE.MathUtils.damp(
        masterRef.current.position.y,
        targetY,
        3.2,
        dt
      )
      const s = THREE.MathUtils.damp(masterRef.current.scale.x, targetScale, 3.2, dt)
      masterRef.current.scale.setScalar(s)
    }

    if (reducedMotion) return

    if (chromeKnotRef.current) {
      chromeKnotRef.current.rotation.x += dt * 0.12 * speedFactor
      chromeKnotRef.current.rotation.z += dt * 0.07 * speedFactor
    }
    if (glassRibbonRef.current) {
      glassRibbonRef.current.rotation.y -= dt * 0.16 * speedFactor
      glassRibbonRef.current.rotation.z += dt * 0.09 * speedFactor
    }
    if (silverHaloRef.current) {
      silverHaloRef.current.rotation.z += dt * 0.11 * speedFactor
      silverHaloRef.current.rotation.x = 0.72 + pointer.y * 0.18
    }
    if (orangeFilamentRef.current) {
      orangeFilamentRef.current.rotation.y += dt * 0.19 * speedFactor
      orangeFilamentRef.current.rotation.x = -0.68 - pointer.x * 0.15
    }
    if (liquidCoreRef.current) {
      const pulse = 1 + Math.sin(elapsed * 1.45 * speedFactor) * 0.045
      liquidCoreRef.current.scale.setScalar(pulse)
    }
  })

  return (
    <group ref={masterRef} position={[1.75, 0.18, 0]}>
      {/* Layer 1: Primary Smoked-Chrome Fluid Trefoil */}
      <mesh ref={chromeKnotRef} castShadow receiveShadow>
        <torusKnotGeometry args={[1.02, 0.22, 260, 48, 2, 3]} />
        <meshPhysicalMaterial
          color="#1E2028"
          metalness={0.96}
          roughness={0.075}
          clearcoat={1.0}
          clearcoatRoughness={0.05}
          iridescence={0.28}
          iridescenceIOR={1.38}
          envMapIntensity={2.35}
        />
      </mesh>

      {/* Layer 2: Translucent Burgundy Optical Glass Harmonic Ribbon */}
      <mesh ref={glassRibbonRef} geometry={glassCurveGeometry}>
        <meshPhysicalMaterial
          color="#912A42"
          transparent
          opacity={0.78}
          metalness={0.22}
          roughness={0.04}
          clearcoat={1.0}
          clearcoatRoughness={0.03}
          iridescence={0.35}
          iridescenceIOR={1.42}
          envMapIntensity={2.8}
        />
      </mesh>

      {/* Layer 3: Polished Mirror Silver Inner Core */}
      <mesh ref={liquidCoreRef}>
        <sphereGeometry args={[0.38, 64, 64]} />
        <meshPhysicalMaterial
          color="#E6E9EF"
          metalness={1.0}
          roughness={0.03}
          clearcoat={1.0}
          envMapIntensity={2.6}
        />
      </mesh>

      {/* Warm internal burgundy glow illuminating interior chrome curves */}
      <pointLight position={[0, 0, 0]} intensity={2.2} distance={3.8} color="#912A42" />

      {/* Layer 4: Outer Balanced Satin Silver & Muted Orange Precision Hairlines */}
      <mesh ref={silverHaloRef} rotation={[0.72, 0.24, 0]}>
        <torusGeometry args={[1.92, 0.011, 24, 180]} />
        <meshStandardMaterial color="#CBD0D8" metalness={0.95} roughness={0.14} envMapIntensity={2.0} />
      </mesh>

      <mesh ref={orangeFilamentRef} rotation={[-0.68, -0.35, 0.4]}>
        <torusGeometry args={[1.64, 0.009, 24, 160]} />
        <meshStandardMaterial
          color="#D96B38"
          emissive="#D96B38"
          emissiveIntensity={0.35}
          metalness={0.9}
          roughness={0.18}
          envMapIntensity={1.9}
        />
      </mesh>
    </group>
  )
}

function SculptureCameraRig({
  resetSignal,
  reducedMotion,
  scrollProgress,
}: {
  resetSignal: number
  reducedMotion: boolean
  scrollProgress: number
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { camera, pointer } = useThree()

  useEffect(() => {
    camera.position.set(0.35, 0.9, 6.6)
    if (controlsRef.current) {
      controlsRef.current.target.set(0.55, 0.12, 0)
      controlsRef.current.update()
    }
  }, [resetSignal, camera])

  useFrame((_, delta) => {
    if (reducedMotion) return
    const dt = Math.min(delta, 0.05)
    const targetX = 0.35 + pointer.x * 0.42
    const targetY = 0.9 - scrollProgress * 0.45 + pointer.y * 0.28
    camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 2.4, dt)
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 2.4, dt)
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping={!reducedMotion}
      dampingFactor={0.055}
      enablePan={false}
      enableZoom={false}
      minPolarAngle={Math.PI / 4}
      maxPolarAngle={(Math.PI * 3) / 4}
    />
  )
}

export default function LandingSculpture3D({
  motionMode,
  scrollProgress,
  isVisible,
  reducedMotion,
  resetSignal,
}: LandingSculpture3DProps) {
  const speedFactor = motionMode === 'poised' ? 0.35 : 1.0

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      frameloop={isVisible ? 'always' : 'demand'}
      camera={{ position: [0.35, 0.9, 6.6], fov: 38 }}
      gl={{
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      aria-label="Abstract kinetic chrome and translucent burgundy glass sculpture"
    >
      <color attach="background" args={['#0D0D11']} />
      <fog attach="fog" args={['#0D0D11', 9.0, 20]} />

      {/* Offline Procedural Studio HDRI Reflection Environment */}
      <Environment resolution={256} frames={1}>
        <group rotation={[-Math.PI / 6, 0, 0]}>
          {/* Top overhead soft ivory gallery key */}
          <Lightformer
            form="rect"
            intensity={2.8}
            color="#F6F3EC"
            scale={[10, 3.5, 1]}
            position={[0, 6, 2]}
            target={[0, 0, 0]}
          />
          {/* Left Deep Burgundy dramatic strip */}
          <Lightformer
            form="rect"
            intensity={3.6}
            color="#912A42"
            scale={[2.6, 9, 1]}
            position={[-6, 1.5, 2]}
            target={[0, 0, 0]}
          />
          {/* Right Muted Orange & Amber specular catchlight */}
          <Lightformer
            form="rect"
            intensity={2.9}
            color="#EA9465"
            scale={[2.2, 7.5, 1]}
            position={[6, 2, -1]}
            target={[0, 0, 0]}
          />
          {/* Rear cool lavender contour ring */}
          <Lightformer
            form="ring"
            intensity={2.2}
            color="#B8ACD8"
            scale={[6, 6, 1]}
            position={[0, 0.8, -6]}
            target={[0, 0, 0]}
          />
          {/* Warm burgundy under-bounce */}
          <Lightformer
            form="rect"
            intensity={1.35}
            color="#4B1120"
            scale={[8, 8, 1]}
            position={[0, -5, 0]}
            target={[0, 0, 0]}
          />
        </group>
      </Environment>

      {/* Balanced Cinematic Studio Rig */}
      <ambientLight intensity={0.22} color="#CBD0D8" />
      <directionalLight
        position={[5, 8, 5]}
        intensity={1.65}
        color="#FCFBF8"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-6, 3, -4]} intensity={1.1} color="#912A42" />
      <directionalLight position={[2, -3, 4]} intensity={0.55} color="#EA9465" />

      <StudioAtmosphereDust speedFactor={speedFactor} reducedMotion={reducedMotion} />

      <KineticRibbonSculpture
        motionMode={motionMode}
        scrollProgress={scrollProgress}
        reducedMotion={reducedMotion}
      />

      <SculptureCameraRig
        resetSignal={resetSignal}
        reducedMotion={reducedMotion}
        scrollProgress={scrollProgress}
      />
    </Canvas>
  )
}
