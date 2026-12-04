import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { Scene3DBoundary } from './Scene3DBoundary'
import { StudioContactShadow, StudioRig3D } from './StudioRig3D'
import { computePaddockHealth } from './sceneHelpers'
import {
  buildFallbackBundle,
  buildGeologicalSkirtGeometry,
  buildRotationalOverlayCanvas,
  buildTerrainSurfaceGeometry,
  loadRealPastureTerrain,
  type RealTerrainBundle,
} from './terrainTileMesh'

export type DioramaMode = 'split' | 'rotational' | 'continuous'

const Q_COORDS: [number, number][] = [
  [-0.9, -0.9], // A NW
  [0.9, -0.9],  // B NE
  [0.9, 0.9],   // C SE
  [-0.9, 0.9],  // D SW
]

function sampleHeightAt(bundle: RealTerrainBundle, x: number, z: number, size = 3.6): number {
  const n = bundle.gridSize
  const col = Math.max(0, Math.min(n, Math.round(((x + size / 2) / size) * n)))
  const row = Math.max(0, Math.min(n, Math.round(((z + size / 2) / size) * n)))
  return bundle.heights[row * (n + 1) + col]
}

function RealTerrainRange({
  bundle,
  offsetX,
  mode,
  day,
  baseNdvi,
  headCount,
}: {
  bundle: RealTerrainBundle
  offsetX: number
  mode: 'rotational' | 'continuous'
  day: number
  baseNdvi: number
  headCount: number
}) {
  const beaconRef = useRef<THREE.Group>(null)
  const size = 3.6
  const statuses = useMemo(
    () => computePaddockHealth(day, mode, baseNdvi, headCount),
    [day, mode, baseNdvi, headCount],
  )
  const activeIdx = mode === 'rotational' ? statuses.findIndex((s) => s.grazingNow) : null

  const surfaceGeo = useMemo(() => buildTerrainSurfaceGeometry(bundle, size), [bundle])
  const skirtGeo = useMemo(() => buildGeologicalSkirtGeometry(bundle, size, -0.45), [bundle])

  const overlayTexture = useMemo(() => {
    const c = buildRotationalOverlayCanvas(
      bundle.satCanvas,
      statuses.map((s) => s.health),
      mode === 'rotational',
      activeIdx,
    )
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }, [bundle, statuses, mode, activeIdx])

  useEffect(() => () => { surfaceGeo.dispose(); skirtGeo.dispose() }, [surfaceGeo, skirtGeo])
  useEffect(() => () => { overlayTexture.dispose() }, [overlayTexture])

  // Paddock divider lines hugging real DEM height
  const dividerLines = useMemo(() => {
    if (mode !== 'rotational') return { xLine: [], zLine: [] }
    const xLine: [number, number, number][] = []
    const zLine: [number, number, number][] = []
    for (let k = 0; k <= 24; k++) {
      const p = -size / 2 + (k / 24) * size
      xLine.push([p, sampleHeightAt(bundle, p, 0, size) + 0.04, 0])
      zLine.push([0, sampleHeightAt(bundle, 0, p, size) + 0.04, p])
    }
    return { xLine, zLine }
  }, [bundle, mode])

  const herdTarget = activeIdx !== null ? Q_COORDS[activeIdx] : [0, 0]
  const herdY = sampleHeightAt(bundle, herdTarget[0], herdTarget[1], size) + 0.22

  useFrame((state) => {
    if (!beaconRef.current) return
    const t = state.clock.getElapsedTime()
    beaconRef.current.position.x = THREE.MathUtils.lerp(beaconRef.current.position.x, herdTarget[0], 0.12)
    beaconRef.current.position.z = THREE.MathUtils.lerp(beaconRef.current.position.z, herdTarget[1], 0.12)
    beaconRef.current.position.y = THREE.MathUtils.lerp(beaconRef.current.position.y, herdY + Math.sin(t * 3) * 0.04, 0.12)
  })

  return (
    <group position={[offsetX, -0.25, 0]}>
      <mesh geometry={surfaceGeo}>
        <meshStandardMaterial map={overlayTexture} roughness={0.84} />
      </mesh>
      <mesh geometry={skirtGeo}>
        <meshStandardMaterial color="#1f2a22" roughness={0.92} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.45, 0]}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color="#0b1014" side={THREE.DoubleSide} />
      </mesh>

      {mode === 'rotational' && dividerLines.xLine.length > 0 && (
        <>
          <Line points={dividerLines.xLine} color="#6ee7b7" lineWidth={2} />
          <Line points={dividerLines.zLine} color="#6ee7b7" lineWidth={2} />
        </>
      )}

      {/* GPS Herd Marker / Rotational Beacon */}
      <group ref={beaconRef} position={[herdTarget[0], herdY, herdTarget[1]]}>
        <mesh>
          <sphereGeometry args={[0.13, 14, 14]} />
          <meshStandardMaterial color={mode === 'rotational' ? '#fbbf24' : '#f87171'} emissive={mode === 'rotational' ? '#d97706' : '#dc2626'} emissiveIntensity={0.8} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.1, 0]}>
          <ringGeometry args={[0.2, 0.27, 24]} />
          <meshBasicMaterial color={mode === 'rotational' ? '#34d399' : '#f87171'} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}

export function RealRotation3D({
  pastureId,
  lon,
  lat,
  elevationM,
  day,
  mode,
  baseNdvi,
  headCount,
}: {
  pastureId: string
  lon: number
  lat: number
  elevationM: number
  day: number
  mode: DioramaMode
  baseNdvi: number
  headCount: number
}) {
  const [bundle, setBundle] = useState<RealTerrainBundle>(() =>
    buildFallbackBundle(`rot:${pastureId}`, elevationM),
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
      <Canvas
        shadows
        camera={{ position: mode === 'split' ? [0, 5.2, 8.2] : [0, 3.8, 5.2], fov: 40 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true }}
      >
        <StudioRig3D mode="terrain" envIntensity={0.55} />
        <StudioContactShadow y={-0.78} size={mode === 'split' ? 9.6 : 5.8} opacity={0.48} />
        {bundle &&
          (mode === 'split' ? (
            <>
              <RealTerrainRange bundle={bundle} offsetX={-2.1} mode="continuous" day={day} baseNdvi={baseNdvi} headCount={headCount} />
              <RealTerrainRange bundle={bundle} offsetX={2.1} mode="rotational" day={day} baseNdvi={baseNdvi} headCount={headCount} />
            </>
          ) : (
            <RealTerrainRange bundle={bundle} offsetX={0} mode={mode} day={day} baseNdvi={baseNdvi} headCount={headCount} />
          ))}
        <OrbitControls enablePan={false} minDistance={4.2} maxDistance={12.5} maxPolarAngle={1.48} />
      </Canvas>
    </Scene3DBoundary>
  )
}
