import { useLandsat } from './useLandsat'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { Scene3DBoundary } from './Scene3DBoundary'
import { StudioContactShadow, StudioRig3D } from './StudioRig3D'
import {
  buildFallbackBundle,
  buildNdviSpectralCanvas,
  buildTerrainSurfaceGeometry,
  loadRealPastureTerrain,
  type RealTerrainBundle,
} from './terrainTileMesh'


function LandsatScanner({
  bundle,
  ndvi,
  soilMoisture,
  explode,
}: {
  bundle: RealTerrainBundle
  ndvi: number
  soilMoisture: number
  explode: number
}) {
  const gltf = useLandsat()
  const satRef = useRef<THREE.Group>(null)
  const stackRef = useRef<THREE.Group>(null)
  const beamRef = useRef<THREE.Mesh>(null)

  const landsatObj = useMemo(() => {
    const clone = gltf.scene.clone(true)
    const box = new THREE.Box3().setFromObject(clone)
    const size = new THREE.Vector3()
    const center = new THREE.Vector3()
    box.getSize(size)
    box.getCenter(center)
    const maxDim = Math.max(size.x, size.y, size.z, 0.001)
    const scale = 1.32 / maxDim
    clone.position.set(-center.x * scale, -center.y * scale, -center.z * scale)
    clone.scale.setScalar(scale)
    return clone
  }, [gltf.scene])

  const surfaceGeo = useMemo(() => buildTerrainSurfaceGeometry(bundle, 4.0), [bundle])

  const satTexture = useMemo(() => {
    const tex = new THREE.CanvasTexture(bundle.satCanvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }, [bundle])

  const ndviTexture = useMemo(() => {
    const c = buildNdviSpectralCanvas(bundle.satCanvas, ndvi)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }, [bundle, ndvi])

  useEffect(() => () => { surfaceGeo.dispose() }, [surfaceGeo])
  useEffect(() => () => { satTexture.dispose() }, [satTexture])
  useEffect(() => () => { ndviTexture.dispose() }, [ndviTexture])

  useFrame((state) => {
    const t = state.clock.getElapsedTime()
    const sep = explode * 0.78
    if (satRef.current) {
      satRef.current.position.x = Math.sin(t * 0.72) * 1.1
      satRef.current.position.z = Math.cos(t * 0.48) * 0.45
      satRef.current.position.y = 1.92 + Math.sin(t * 1.4) * 0.05
      satRef.current.rotation.y = Math.sin(t * 0.4) * 0.25 + 0.45
      satRef.current.rotation.z = -satRef.current.position.x * 0.14
    }
    if (beamRef.current && satRef.current) {
      beamRef.current.position.x = satRef.current.position.x * 0.55
      beamRef.current.position.z = satRef.current.position.z * 0.55
      beamRef.current.rotation.z = satRef.current.position.x * 0.14
    }
    if (stackRef.current) {
      const c0 = stackRef.current.children[0]
      const c1 = stackRef.current.children[1]
      const c2 = stackRef.current.children[2]
      if (c0) c0.position.y = 0.2 + sep * 0.65
      if (c1) c1.position.y = -0.25
      if (c2) c2.position.y = -0.7 - sep * 0.65
    }
  })

  const soilColor = soilMoisture > 0.28 ? '#0284c7' : soilMoisture > 0.15 ? '#0369a1' : '#7c4a2d'

  return (
    <group position={[0, -0.5, 0]}>
      {/* Authentic NASA Landsat 8 Spacecraft */}
      <group ref={satRef} position={[0, 1.92, 0]}>
        <primitive object={landsatObj} />
      </group>

      {/* OLI/TIRS Spectral Swath Beam */}
      <mesh ref={beamRef} position={[0, 0.9, 0]}>
        <coneGeometry args={[1.55, 1.9, 28, 1, true]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* 3 Real-DEM Separated Earth Observation Horizons */}
      <group ref={stackRef}>
        <mesh geometry={surfaceGeo} position={[0, 0.25, 0]}>
          <meshStandardMaterial map={satTexture} roughness={0.82} />
        </mesh>

        <mesh geometry={surfaceGeo} position={[0, -0.25, 0]}>
          <meshStandardMaterial map={ndviTexture} transparent opacity={0.9} roughness={0.65} />
        </mesh>

        <mesh geometry={surfaceGeo} position={[0, -0.75, 0]}>
          <meshStandardMaterial
            color={soilColor}
            emissive="#0c4a6e"
            emissiveIntensity={0.45}
            transparent
            opacity={0.72 + Math.min(0.24, soilMoisture)}
            roughness={0.5}
          />
        </mesh>
      </group>
    </group>
  )
}

export function RealSatelliteLab3D({
  pastureId,
  lon,
  lat,
  elevationM,
  ndvi,
  soilMoisture,
  explode,
}: {
  pastureId: string
  lon: number
  lat: number
  elevationM: number
  ndvi: number
  soilMoisture: number
  explode: number
}) {
  const [bundle, setBundle] = useState<RealTerrainBundle>(() =>
    buildFallbackBundle(`sat:${pastureId}`, elevationM),
  )

  useEffect(() => {
    let alive = true
    void loadRealPastureTerrain(pastureId, lon, lat, elevationM, 11).then((b) => {
      if (alive) setBundle(b)
    })
    return () => { alive = false }
  }, [pastureId, lon, lat, elevationM])

  return (
    <Scene3DBoundary height="100%">
      <Canvas shadows camera={{ position: [5.5, 3.25, 5.9], fov: 40 }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: true }}>
        <StudioRig3D mode="terrain" envIntensity={0.74} />
        <StudioContactShadow y={-1.52} size={6.2} opacity={0.48} />
        <Suspense fallback={null}>
          {bundle && (
            <LandsatScanner
              bundle={bundle}
              ndvi={ndvi}
              soilMoisture={soilMoisture}
              explode={explode}
            />
          )}
        </Suspense>
        <OrbitControls target={[0, 0.12, 0]} enablePan={false} autoRotate autoRotateSpeed={0.3} minDistance={4.2} maxDistance={10.5} maxPolarAngle={1.55} />
      </Canvas>
    </Scene3DBoundary>
  )
}
