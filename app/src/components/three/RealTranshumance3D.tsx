import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { Scene3DBoundary } from './Scene3DBoundary'
import { StudioContactShadow, StudioRig3D } from './StudioRig3D'
import { SEASONAL_TRANSHUMANCE, type TranshumanceStop } from './sceneHelpers'
import {
  buildFallbackBundle,
  buildGeologicalSkirtGeometry,
  buildTerrainSurfaceGeometry,
  loadRealPastureTerrain,
  type RealTerrainBundle,
} from './terrainTileMesh'

function buildTranshumanceTexture(bundle: RealTerrainBundle, stop: TranshumanceStop): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.drawImage(bundle.satCanvas, 0, 0, 512, 512)
  const img = ctx.getImageData(0, 0, 512, 512)
  const d = img.data

  const snowThresh = Math.max(0.25, Math.min(0.95, (stop.snowlineM - 900) / 2400))
  const targetNorm = Math.max(0, Math.min(1, (stop.elevationM - 200) / 2050))
  const maxY = Math.max(0.5, ...bundle.heights)

  for (let py = 0; py < 512; py++) {
    const row = Math.min(bundle.gridSize, Math.round((py / 511) * bundle.gridSize))
    for (let px = 0; px < 512; px++) {
      const col = Math.min(bundle.gridSize, Math.round((px / 511) * bundle.gridSize))
      const hNorm = bundle.heights[row * (bundle.gridSize + 1) + col] / maxY
      const off = (py * 512 + px) * 4

      if (hNorm >= snowThresh) {
        const sMix = Math.min(0.82, (hNorm - snowThresh) * 3.0)
        d[off] = Math.round(d[off] * (1 - sMix) + 235 * sMix)
        d[off + 1] = Math.round(d[off + 1] * (1 - sMix) + 245 * sMix)
        d[off + 2] = Math.round(d[off + 2] * (1 - sMix) + 255 * sMix)
      } else if (Math.abs(hNorm - targetNorm) < 0.18) {
        // Highlight active optimal grazing elevation contour belt
        d[off] = Math.round(d[off] * 0.72 + 16 * 0.28)
        d[off + 1] = Math.min(255, Math.round(d[off + 1] * 0.72 + 210 * 0.28))
        d[off + 2] = Math.round(d[off + 2] * 0.72 + 135 * 0.28)
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function RealAlpineCorridor({ bundle, monthIndex }: { bundle: RealTerrainBundle; monthIndex: number }) {
  const stop = SEASONAL_TRANSHUMANCE[monthIndex % 12]
  const beaconRef = useRef<THREE.Group>(null)
  const size = 4.8

  const surfaceGeo = useMemo(() => buildTerrainSurfaceGeometry(bundle, size), [bundle])
  const skirtGeo = useMemo(() => buildGeologicalSkirtGeometry(bundle, size, -0.55), [bundle])
  const tex = useMemo(() => buildTranshumanceTexture(bundle, stop), [bundle, stop])

  useEffect(() => () => { surfaceGeo.dispose(); skirtGeo.dispose() }, [surfaceGeo, skirtGeo])
  useEffect(() => () => { tex.dispose() }, [tex])

  // Find actual min -> max elevation trail vertices sorted across the DEM ridge
  const pathPoints = useMemo(() => {
    const samples: { x: number; y: number; z: number }[] = []
    const n = bundle.gridSize
    for (let i = 0; i <= 20; i++) {
      const frac = i / 20
      const row = Math.min(n, Math.max(0, Math.round(frac * n * 0.75 + 10)))
      let bestCol = Math.round(frac * n)
      let bestH = bundle.heights[row * (n + 1) + bestCol]
      for (let c = 4; c < n - 4; c += 4) {
        const h = bundle.heights[row * (n + 1) + c]
        if (Math.abs(h / 1.5 - frac) < Math.abs(bestH / 1.5 - frac)) {
          bestH = h
          bestCol = c
        }
      }
      samples.push({
        x: -size / 2 + (bestCol / n) * size,
        y: bestH + 0.08,
        z: -size / 2 + (row / n) * size,
      })
    }
    return samples
  }, [bundle])

  const lineCoords: [number, number, number][] = useMemo(
    () => pathPoints.map((p) => [p.x, p.y, p.z]),
    [pathPoints],
  )

  const targetFrac = Math.max(0, Math.min(1, (stop.elevationM - 240) / 1950))
  const targetSample = pathPoints[Math.min(pathPoints.length - 1, Math.round(targetFrac * (pathPoints.length - 1)))]

  useFrame((state) => {
    if (!beaconRef.current || !targetSample) return
    const t = state.clock.getElapsedTime()
    beaconRef.current.position.x = THREE.MathUtils.lerp(beaconRef.current.position.x, targetSample.x, 0.12)
    beaconRef.current.position.y = THREE.MathUtils.lerp(beaconRef.current.position.y, targetSample.y + 0.16 + Math.sin(t * 3) * 0.04, 0.12)
    beaconRef.current.position.z = THREE.MathUtils.lerp(beaconRef.current.position.z, targetSample.z, 0.12)
  })

  return (
    <group position={[0, -0.35, 0]}>
      <mesh geometry={surfaceGeo}>
        <meshStandardMaterial map={tex} roughness={0.82} />
      </mesh>
      <mesh geometry={skirtGeo}>
        <meshStandardMaterial color="#1f2a22" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.55, 0]}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color="#0b1014" side={THREE.DoubleSide} />
      </mesh>

      <Line points={lineCoords} color="#fbbf24" lineWidth={3} dashed dashSize={0.18} gapSize={0.08} />

      {targetSample && (
        <group ref={beaconRef} position={[targetSample.x, targetSample.y + 0.16, targetSample.z]}>
          <mesh>
            <sphereGeometry args={[0.16, 16, 16]} />
            <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.85} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.1, 0]}>
            <ringGeometry args={[0.24, 0.34, 24]} />
            <meshBasicMaterial color="#34d399" side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
    </group>
  )
}

export function RealTranshumance3D({ monthIndex }: { monthIndex: number }) {
  const [bundle, setBundle] = useState<RealTerrainBundle>(() =>
    buildFallbackBundle('zaamin_corridor', 1940),
  )

  useEffect(() => {
    let alive = true
    // Load Zaamin alpine-to-steppe corridor DEM at zoom 10 for wide 75km relief
    void loadRealPastureTerrain('zaamin_corridor', 68.39, 39.74, 1940, 10).then((b) => {
      if (alive) setBundle(b)
    })
    return () => { alive = false }
  }, [])

  return (
    <Scene3DBoundary height="100%">
      <Canvas shadows camera={{ position: [4.8, 3.4, 5.4], fov: 40 }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: true }}>
        <StudioRig3D mode="terrain" envIntensity={0.54} />
        <StudioContactShadow y={-0.88} size={6.8} opacity={0.52} />
        {bundle && <RealAlpineCorridor bundle={bundle} monthIndex={monthIndex} />}
        <OrbitControls enablePan={false} autoRotate autoRotateSpeed={0.28} minDistance={4.8} maxDistance={11} maxPolarAngle={1.5} />
      </Canvas>
    </Scene3DBoundary>
  )
}
