import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { Scene3DBoundary } from './Scene3DBoundary'
import { StudioContactShadow, StudioRig3D } from './StudioRig3D'
import { seededRand } from './sceneHelpers'
import {
  buildFallbackBundle,
  buildGeologicalSkirtGeometry,
  buildGeologicalStrataCanvas,
  buildTerrainSurfaceGeometry,
  loadRealPastureTerrain,
  type RealTerrainBundle,
} from './terrainTileMesh'

export interface RealTerrainSoilProps {
  pastureId: string
  lon: number
  lat: number
  elevationM: number
  ndvi: number
  soilMoisture07: number
  soilMoisture28: number
  et0: number
  precipMm: number
  grazingStress: number
  onTerrainMeta?: (meta: { minElevM: number; maxElevM: number; reliefM: number; isLiveTiles: boolean }) => void
}

const DUMMY = new THREE.Object3D()

function RealSoilCutaway({
  bundle,
  ndvi,
  soilMoisture07,
  soilMoisture28,
  et0,
  precipMm,
  grazingStress,
}: {
  bundle: RealTerrainBundle
  ndvi: number
  soilMoisture07: number
  soilMoisture28: number
  et0: number
  precipMm: number
  grazingStress: number
}) {
  const rainRef = useRef<THREE.InstancedMesh>(null)
  const rainCount = 85

  const rainSeeds = useMemo(() => {
    const rnd = seededRand(2027)
    return Array.from({ length: rainCount }, () => ({
      x: (rnd() - 0.5) * 4.1,
      z: (rnd() - 0.5) * 4.1,
      speed: 2.0 + rnd() * 1.4,
      offset: rnd() * 3.0,
    }))
  }, [])

  const surfaceGeo = useMemo(() => buildTerrainSurfaceGeometry(bundle, 4.4), [bundle])
  const skirtGeo = useMemo(() => buildGeologicalSkirtGeometry(bundle, 4.4, -0.92), [bundle])

  const satTexture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 512
    const ctx = c.getContext('2d')!
    ctx.drawImage(bundle.satCanvas, 0, 0, 512, 512)
    // Modulate grazing cover tint subtly over real satellite photography
    if (grazingStress > 0.55) {
      ctx.fillStyle = `rgba(168, 74, 42, ${Math.min(0.42, (grazingStress - 0.5) * 0.85)})`
      ctx.fillRect(0, 0, 512, 512)
    } else if (ndvi > 0.45 && grazingStress <= 0.45) {
      ctx.fillStyle = `rgba(16, 185, 129, ${Math.min(0.22, (ndvi - 0.4) * 0.4)})`
      ctx.fillRect(0, 0, 512, 512)
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }, [bundle, ndvi, grazingStress])

  const strataTexture = useMemo(() => {
    const c = buildGeologicalStrataCanvas(soilMoisture07, soilMoisture28, grazingStress)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.needsUpdate = true
    return tex
  }, [soilMoisture07, soilMoisture28, grazingStress])

  useEffect(() => {
    return () => {
      surfaceGeo.dispose()
      skirtGeo.dispose()
    }
  }, [surfaceGeo, skirtGeo])

  useEffect(() => () => satTexture.dispose(), [satTexture])
  useEffect(() => () => strataTexture.dispose(), [strataTexture])

  useFrame((state) => {
    const t = state.clock.getElapsedTime()
    if (rainRef.current) {
      const active = precipMm > 0.25
      for (let i = 0; i < rainCount; i++) {
        const r = rainSeeds[i]
        if (!active) {
          DUMMY.position.set(0, -20, 0)
          DUMMY.scale.set(0.001, 0.001, 0.001)
        } else {
          const y = 2.6 - ((t * r.speed + r.offset) % 2.4)
          DUMMY.position.set(r.x, y, r.z)
          DUMMY.rotation.set(0, 0, 0.08)
          DUMMY.scale.set(1, 1, 1)
        }
        DUMMY.updateMatrix()
        rainRef.current.setMatrixAt(i, DUMMY.matrix)
      }
      rainRef.current.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group position={[0, -0.15, 0]}>
      {/* Real DEM Topography Textured with Real Satellite Imagery */}
      <mesh geometry={surfaceGeo} castShadow receiveShadow>
        <meshStandardMaterial map={satTexture} roughness={0.86} metalness={0.04} />
      </mesh>

      {/* Stratified Soil / Root / Aquifer Geological Cutaway Skirt */}
      <mesh geometry={skirtGeo} castShadow receiveShadow>
        <meshStandardMaterial map={strataTexture} roughness={0.92} side={THREE.DoubleSide} />
      </mesh>

      {/* Solid Dark Basalt Floor Cap */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.92, 0]}>
        <planeGeometry args={[4.4, 4.4]} />
        <meshStandardMaterial color="#0b0d10" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>

      <StudioContactShadow y={-1.08} size={6.5} opacity={0.55} />

      {/* Rainfall / Evapotranspiration Atmospheric Cue */}
      <instancedMesh ref={rainRef} args={[undefined, undefined, rainCount]}>
        <cylinderGeometry args={[0.009, 0.009, 0.2, 4]} />
        <meshBasicMaterial color={et0 > 4.5 && precipMm <= 0.25 ? '#fbbf24' : '#38bdf8'} transparent opacity={0.78} />
      </instancedMesh>
    </group>
  )
}

export function RealTerrainSoil3D(props: RealTerrainSoilProps) {
  const [bundle, setBundle] = useState<RealTerrainBundle>(() =>
    buildFallbackBundle(`init:${props.pastureId}`, props.elevationM),
  )
  const onMetaRef = useRef(props.onTerrainMeta)
  useEffect(() => { onMetaRef.current = props.onTerrainMeta })

  useEffect(() => {
    let alive = true
    void loadRealPastureTerrain(props.pastureId, props.lon, props.lat, props.elevationM, 11).then((b) => {
      if (!alive) return
      setBundle(b)
      onMetaRef.current?.({
        minElevM: b.minElevM,
        maxElevM: b.maxElevM,
        reliefM: b.reliefM,
        isLiveTiles: b.isLiveTiles,
      })
    })
    return () => { alive = false }
  }, [props.pastureId, props.lon, props.lat, props.elevationM])

  return (
    <Scene3DBoundary height="100%">
      <Canvas shadows camera={{ position: [4.8, 3.05, 5.1], fov: 40 }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: true }}>
        <StudioRig3D mode="terrain" envIntensity={0.52} />
        {bundle && (
          <RealSoilCutaway
            bundle={bundle}
            ndvi={props.ndvi}
            soilMoisture07={props.soilMoisture07}
            soilMoisture28={props.soilMoisture28}
            et0={props.et0}
            precipMm={props.precipMm}
            grazingStress={props.grazingStress}
          />
        )}
        <OrbitControls enablePan={false} autoRotate autoRotateSpeed={0.35} minDistance={4.4} maxDistance={10} maxPolarAngle={1.62} />
      </Canvas>
    </Scene3DBoundary>
  )
}
