import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

function mountStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  targetScene: THREE.Scene,
  mode: 'terrain' | 'orbit',
  envIntensity: number,
): () => void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = mode === 'orbit' ? 1.06 : 1.04
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const envTarget = pmrem.fromScene(room, 0.04)
  const prevEnv = targetScene.environment
  targetScene.environment = envTarget.texture
  if ('environmentIntensity' in targetScene) {
    ;(targetScene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = envIntensity
  }
  room.dispose()
  pmrem.dispose()

  return () => {
    targetScene.environment = prevEnv
    envTarget.dispose()
  }
}

/**
 * Calibrated studio daylight + PMREM IBL rig implementing threejs-lighting best practices:
 * - ACESFilmicToneMapping with balanced exposure
 * - PCFShadowMap (modern soft shadows, never deprecated PCFSoftShadowMap)
 * - PMREM RoomEnvironment for crisp PBR metallic/rock reflections on Landsat 8 & terrain
 * - Natural Hemisphere sky-to-steppe bounce + grazing warm key sun + cool rim light
 */
export function StudioRig3D({
  mode = 'terrain',
  envIntensity = 0.58,
}: {
  mode?: 'terrain' | 'orbit'
  envIntensity?: number
}) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)

  useEffect(() => mountStudioEnvironment(gl, scene, mode, envIntensity), [gl, scene, mode, envIntensity])

  if (mode === 'orbit') {
    return (
      <>
        <hemisphereLight args={['#a9ccf0', '#0c1018', 0.28]} />
        <directionalLight position={[7, 4.5, 6]} intensity={3.1} color="#fff5e4" />
        <directionalLight position={[-6, -2.5, -5]} intensity={0.62} color="#6bb6ff" />
      </>
    )
  }

  return (
    <>
      <hemisphereLight args={['#bfd9f5', '#3d3024', 0.56]} />
      <directionalLight
        position={[7.5, 11, 5.5]}
        intensity={2.65}
        color="#fff3dc"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-normalBias={0.02}
        shadow-bias={-0.0001}
      />
      <directionalLight position={[-6, 4.5, -6.5]} intensity={0.72} color="#8ac3f5" />
    </>
  )
}

/** Lightweight radial contact shadow quad grounding 3D terrain dioramas (zero extra shadow pass cost). */
export function StudioContactShadow({
  y = -1.16,
  size = 6.4,
  opacity = 0.52,
}: {
  y?: number
  size?: number
  opacity?: number
}) {
  const tex = useMemo(() => {
    const dim = 128
    const canvas = document.createElement('canvas')
    canvas.width = dim
    canvas.height = dim
    const ctx = canvas.getContext('2d')!
    const grad = ctx.createRadialGradient(dim / 2, dim / 2, 4, dim / 2, dim / 2, dim / 2)
    grad.addColorStop(0, `rgba(0, 0, 0, ${opacity})`)
    grad.addColorStop(0.58, `rgba(0, 0, 0, ${(opacity * 0.45).toFixed(2)})`)
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, dim, dim)
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [opacity])

  useEffect(() => () => tex.dispose(), [tex])

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  )
}
