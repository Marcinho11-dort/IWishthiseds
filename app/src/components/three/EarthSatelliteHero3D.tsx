import { useLandsat } from './useLandsat'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { usePrefs } from '../../lib/prefs'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { Scene3DBoundary } from './Scene3DBoundary'
import { asset } from '../../lib/asset'
import { StudioRig3D } from './StudioRig3D'


function latLonToVec3(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const phi = ((90 - latDeg) * Math.PI) / 180
  const theta = ((lonDeg + 180) * Math.PI) / 180
  const x = -radius * Math.sin(phi) * Math.cos(theta)
  const y = radius * Math.cos(phi)
  const z = radius * Math.sin(phi) * Math.sin(theta)
  return new THREE.Vector3(x, y, z)
}

function LandsatSpacecraft() {
  const gltf = useLandsat()
  const orbitRef = useRef<THREE.Group>(null)

  const normalizedModel = useMemo(() => {
    const clone = gltf.scene.clone(true)
    const box = new THREE.Box3().setFromObject(clone)
    const size = new THREE.Vector3()
    const center = new THREE.Vector3()
    box.getSize(size)
    box.getCenter(center)
    const maxDim = Math.max(size.x, size.y, size.z, 0.001)
    const scale = 0.72 / maxDim
    clone.position.set(-center.x * scale, -center.y * scale, -center.z * scale)
    clone.scale.setScalar(scale)
    return clone
  }, [gltf.scene])

  useFrame((state) => {
    const g = orbitRef.current
    if (!g) return
    const t = state.clock.getElapsedTime() * 0.45
    const r = 2.08
    g.position.set(Math.cos(t) * r, Math.sin(t * 0.85) * 0.72 + 0.55, Math.sin(t) * r)
    g.lookAt(0, 0, 0)
  })

  return (
    <group ref={orbitRef}>
      <primitive object={normalizedModel} />
      {/* Nadir Telemetry Scan Cone toward Earth */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.42]}>
        <coneGeometry args={[0.22, 0.85, 20, 1, true]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  )
}

function EarthAndUzbekistan() {
  const earthGroupRef = useRef<THREE.Group>(null)
  const cloudsRef = useRef<THREE.Mesh>(null)
  const pulseRef = useRef<THREE.Mesh>(null)

  const [albedo, normalMap, specMap, cloudMap] = useTexture([
    '/textures/earth_albedo_2k.jpg',
    '/textures/earth_normal_2k.jpg',
    '/textures/earth_specular_2k.png',
    '/textures/earth_clouds_1k.png',
  ].map(asset))

  const uzPos = useMemo(() => latLonToVec3(41.38, 64.58, 1.48), [])
  const uzQuat = useMemo(() => {
    const q = new THREE.Quaternion()
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), uzPos.clone().normalize())
    return q
  }, [uzPos])

  useFrame((state, delta) => {
    if (earthGroupRef.current) {
      earthGroupRef.current.rotation.y += delta * 0.045
    }
    if (cloudsRef.current) {
      cloudsRef.current.rotation.y += delta * 0.06
    }
    if (pulseRef.current) {
      const s = 1 + Math.sin(state.clock.getElapsedTime() * 3.2) * 0.28
      pulseRef.current.scale.set(s, s, 1)
    }
  })

  return (
    <>
      {/* Orient Earth so 64.58°E (Uzbekistan) faces the camera initially */}
      <group ref={earthGroupRef} rotation={[0.42, -2.65, 0]}>
        <mesh>
          <sphereGeometry args={[1.46, 64, 64]} />
          <meshPhongMaterial
            map={albedo}
            normalMap={normalMap}
            normalScale={new THREE.Vector2(1.4, 1.4)}
            specularMap={specMap}
            specular={new THREE.Color('#38bdf8')}
            shininess={18}
          />
        </mesh>

        {/* Uzbekistan Lock Beacon on Globe */}
        <group position={uzPos} quaternion={uzQuat}>
          <mesh>
            <sphereGeometry args={[0.038, 12, 12]} />
            <meshBasicMaterial color="#34d399" />
          </mesh>
          <mesh ref={pulseRef} position={[0, 0, 0.01]}>
            <ringGeometry args={[0.06, 0.09, 24]} />
            <meshBasicMaterial color="#6ee7b7" side={THREE.DoubleSide} transparent opacity={0.85} />
          </mesh>
        </group>
      </group>

      {/* Atmospheric Cloud Shell */}
      <mesh ref={cloudsRef}>
        <sphereGeometry args={[1.495, 48, 48]} />
        <meshStandardMaterial map={cloudMap} transparent opacity={0.34} depthWrite={false} />
      </mesh>

      {/* Atmospheric Rim Halo */}
      <mesh>
        <sphereGeometry args={[1.55, 48, 48]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.07} side={THREE.BackSide} />
      </mesh>

      {/* Inclined Sun-Synchronous Orbit Ring */}
      <mesh rotation={[0.62, 0.25, 0]}>
        <torusGeometry args={[2.08, 0.008, 8, 96]} />
        <meshBasicMaterial color="#6ee7b7" transparent opacity={0.28} />
      </mesh>
    </>
  )
}

export function EarthSatelliteHero3D() {
  const host = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  const [inView, setInView] = useState(false)
  const { prefs } = usePrefs()
  const systemReduced = useReducedMotion()
  useEffect(() => {
    if (!host.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setMounted(true)
      setInView(entry.isIntersecting)
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={host} style={{ position: 'absolute', inset: 0 }}>
    {mounted && (
    <Scene3DBoundary height="100%">
      <Canvas frameloop={inView && !prefs.reduceMotion && !systemReduced ? 'always' : 'demand'} camera={{ position: [0, 0.35, 4.75], fov: 40 }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: true }}>
        <StudioRig3D mode="orbit" envIntensity={0.85} />
        <Stars radius={45} depth={30} count={1400} factor={2.2} fade speed={0.4} />
        <Suspense fallback={null}>
          <EarthAndUzbekistan />
          <LandsatSpacecraft />
        </Suspense>
        <OrbitControls enableZoom={false} enablePan={false} autoRotate={false} />
      </Canvas>
    </Scene3DBoundary>)}
    </div>
  )
}
