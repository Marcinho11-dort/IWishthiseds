import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { AnimatePresence, motion } from 'motion/react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { Compass, Pause, Play, ZoomIn, ZoomOut } from 'lucide-react'
import { usePrefs } from '../../lib/prefs'

export interface PanoHotspot {
  id: string
  label: string
  metric: string
  detail: string
  yawDeg: number
  pitchDeg: number
  color: string
  action?: 'next_stop' | 'probe' | 'inspect'
}

interface Panorama360ViewerProps {
  imageUrl: string
  initialYawDeg?: number
  hotspots?: PanoHotspot[]
  hideHotspots?: boolean
  externalRotateCmd?: { seq: number; deltaDeg: number }
  onHeadingChange?: (headingDeg: number, pitchDeg: number) => void
  onHotspotClick?: (hotspot: PanoHotspot) => void
}

function sphericalToCartesian(radius: number, yawDeg: number, pitchDeg: number): THREE.Vector3 {
  const yaw = THREE.MathUtils.degToRad(yawDeg)
  const pitch = THREE.MathUtils.degToRad(pitchDeg)
  const cosP = Math.cos(pitch)
  return new THREE.Vector3(
    radius * cosP * Math.sin(yaw),
    radius * Math.sin(pitch),
    -radius * cosP * Math.cos(yaw),
  )
}

function updatePerspectiveFov(cam: THREE.Camera, nextFov: number): void {
  if (cam instanceof THREE.PerspectiveCamera) {
    cam.fov = nextFov
    cam.updateProjectionMatrix()
  }
}

function orientCameraYaw(cam: THREE.Camera, controls: OrbitControlsImpl | null, yawDeg: number): void {
  const yawRad = THREE.MathUtils.degToRad(yawDeg)
  cam.position.set(Math.sin(yawRad) * 0.1, 0, Math.cos(yawRad) * 0.1)
  if (controls) {
    controls.target.set(0, 0, 0)
    controls.update()
  }
}

function rotateCameraYaw(cam: THREE.Camera, controls: OrbitControlsImpl | null, deltaDeg: number): void {
  const deltaRad = THREE.MathUtils.degToRad(deltaDeg)
  const x = cam.position.x
  const z = cam.position.z
  const cos = Math.cos(deltaRad)
  const sin = Math.sin(deltaRad)
  cam.position.set(x * cos - z * sin, cam.position.y, x * sin + z * cos)
  if (controls) controls.update()
}

function PhotoSphereScene({
  imageUrl,
  initialYawDeg,
  fov,
  autoPan,
  externalRotateCmd,
  hotspots,
  onSyncHotspotDom,
  onHeadingChange,
  onLoaded,
}: {
  imageUrl: string
  initialYawDeg: number
  fov: number
  autoPan: boolean
  externalRotateCmd?: { seq: number; deltaDeg: number }
  hotspots: PanoHotspot[]
  onSyncHotspotDom: (id: string, visible: boolean, sx: number, sy: number) => void
  onHeadingChange?: (headingDeg: number, pitchDeg: number) => void
  onLoaded: (url: string) => void
}) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const [texture, setTexture] = useState<THREE.Texture | null>(null)
  const lastSeqRef = useRef<number>(0)
  const lastReportRef = useRef<{ h: number; p: number; t: number }>({ h: -999, p: -999, t: 0 })
  const dirVec = useMemo(() => new THREE.Vector3(), [])
  const projVec = useMemo(() => new THREE.Vector3(), [])

  // Load crisp sRGB equirectangular panorama texture with max anisotropy
  useEffect(() => {
    let cancelled = false
    const loader = new THREE.TextureLoader()
    loader.load(
      imageUrl,
      (loaded) => {
        if (cancelled) {
          loaded.dispose()
          return
        }
        loaded.colorSpace = THREE.SRGBColorSpace
        loaded.wrapS = THREE.RepeatWrapping
        loaded.wrapT = THREE.ClampToEdgeWrapping
        loaded.minFilter = THREE.LinearMipmapLinearFilter
        loaded.magFilter = THREE.LinearFilter
        loaded.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
        loaded.needsUpdate = true
        setTexture((prev) => {
          if (prev && prev !== loaded) prev.dispose()
          return loaded
        })
        onLoaded(imageUrl)
      },
      undefined,
      () => {
        if (!cancelled) onLoaded(imageUrl)
      },
    )
    return () => {
      cancelled = true
    }
  }, [imageUrl, gl, onLoaded])

  useEffect(() => {
    updatePerspectiveFov(camera, fov)
  }, [camera, fov])

  useEffect(() => {
    orientCameraYaw(camera, controlsRef.current, initialYawDeg)
  }, [camera, initialYawDeg, imageUrl])

  useEffect(() => {
    if (!externalRotateCmd || externalRotateCmd.seq === lastSeqRef.current) return
    lastSeqRef.current = externalRotateCmd.seq
    rotateCameraYaw(camera, controlsRef.current, externalRotateCmd.deltaDeg)
  }, [externalRotateCmd, camera])

  const hotspotPositions = useMemo(
    () => hotspots.map((h) => ({ id: h.id, pos: sphericalToCartesian(420, h.yawDeg, h.pitchDeg) })),
    [hotspots],
  )

  useFrame(({ clock }) => {
    const now = clock.getElapsedTime()
    camera.getWorldDirection(dirVec)

    if (onHeadingChange && now - lastReportRef.current.t > 0.08) {
      const azimRad = Math.atan2(dirVec.x, -dirVec.z)
      const h = Math.round(((THREE.MathUtils.radToDeg(azimRad) % 360) + 360) % 360)
      const p = Math.round(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dirVec.y, -1, 1))))
      if (h !== lastReportRef.current.h || p !== lastReportRef.current.p) {
        lastReportRef.current = { h, p, t: now }
        onHeadingChange(h, p)
      }
    }

    for (const item of hotspotPositions) {
      const inFront = dirVec.dot(item.pos) > 0
      if (!inFront) {
        onSyncHotspotDom(item.id, false, 0, 0)
        continue
      }
      projVec.copy(item.pos).project(camera)
      const sx = (projVec.x * 0.5 + 0.5) * size.width
      const sy = (-projVec.y * 0.5 + 0.5) * size.height
      const onScreen = sx > 40 && sx < size.width - 40 && sy > 70 && sy < size.height - 60
      onSyncHotspotDom(item.id, onScreen, sx, sy)
    }
  })

  return (
    <>
      <mesh scale={[-1, 1, 1]}>
        <sphereGeometry args={[500, 64, 40]} />
        {texture ? (
          <meshBasicMaterial
            key={texture.uuid}
            color="#ffffff"
            map={texture}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        ) : (
          <meshBasicMaterial key="placeholder" color="#0b0d10" side={THREE.DoubleSide} />
        )}
      </mesh>

      <OrbitControls
        ref={controlsRef}
        enableZoom={false}
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        rotateSpeed={-0.42}
        minPolarAngle={0.28}
        maxPolarAngle={Math.PI - 0.28}
        autoRotate={autoPan}
        autoRotateSpeed={0.38}
      />
    </>
  )
}

export function Panorama360Viewer({
  imageUrl,
  initialYawDeg = 0,
  hotspots = [],
  hideHotspots = false,
  externalRotateCmd,
  onHeadingChange,
  onHotspotClick,
}: Panorama360ViewerProps) {
  const { prefs, t } = usePrefs()
  const [fov, setFov] = useState(74)
  const [panOverride, setPanOverride] = useState<boolean | null>(null)
  const autoPan = panOverride ?? prefs.defaultAutoPan
  const [loadedUrl, setLoadedUrl] = useState<string>('')
  const [activeHotspot, setActiveHotspot] = useState<PanoHotspot | null>(null)
  const hotspotRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const isLoading = loadedUrl !== imageUrl

  const handleSyncHotspotDom = useCallback((id: string, visible: boolean, sx: number, sy: number) => {
    const el = hotspotRefs.current[id]
    if (!el) return
    if (visible) {
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`
      el.style.opacity = '1'
      el.style.pointerEvents = 'auto'
    } else {
      el.style.opacity = '0'
      el.style.pointerEvents = 'none'
    }
  }, [])

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    setFov((prev) => Math.max(42, Math.min(92, prev + Math.sign(e.deltaY) * 4)))
  }

  return (
    <div
      style={{ position: 'relative', width: '100%', height: '100%', cursor: 'grab', background: '#090b0e' }}
      onWheel={handleWheel}
      data-testid="panorama-360-viewer"
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 0.1], fov: 74, near: 0.1, far: 1200 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <PhotoSphereScene
          imageUrl={imageUrl}
          initialYawDeg={initialYawDeg}
          fov={fov}
          autoPan={autoPan}
          externalRotateCmd={externalRotateCmd}
          hotspots={hideHotspots ? [] : hotspots}
          onSyncHotspotDom={handleSyncHotspotDom}
          onHeadingChange={onHeadingChange}
          onLoaded={setLoadedUrl}
        />
      </Canvas>

      {/* Projected 3D-to-2D Interactive Field Hotspots (Zero React 19 Portal Bugs!) */}
      {!hideHotspots &&
        hotspots.map((h) => (
          <button
            key={h.id}
            ref={(node) => {
              hotspotRefs.current[h.id] = node
            }}
            type="button"
            className="pano-hotspot"
            data-testid={`pano-hotspot-${h.id}`}
            style={{ opacity: 0, pointerEvents: 'none' }}
            onClick={() => {
              setActiveHotspot((cur) => (cur?.id === h.id ? null : h))
              onHotspotClick?.(h)
            }}
          >
            <span className="pano-hotspot-dot" style={{ background: h.color }} />
            <span>{h.label}</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.69rem', color: 'var(--text-secondary)' }}>
              {h.metric}
            </span>
          </button>
        ))}

      {/* Active Hotspot Field Inspection Card */}
      <AnimatePresence>
        {!hideHotspots && activeHotspot && (
          <motion.div
            key={activeHotspot.id}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="glass-surface"
            style={{
              position: 'fixed',
              bottom: 72,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 28,
              padding: '11px 15px',
              maxWidth: 420,
              width: 'calc(100vw - 32px)',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.78rem', fontWeight: 600 }}>
                <span className="pano-hotspot-dot" style={{ background: activeHotspot.color }} />
                <span>{activeHotspot.label}</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: activeHotspot.color }}>
                  {activeHotspot.metric}
                </span>
              </div>
              <p style={{ margin: '5px 0 0', fontSize: '0.77rem', color: 'var(--text-secondary)', lineHeight: 1.48 }}>
                {activeHotspot.detail}
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '4px 8px', fontSize: '0.72rem', flexShrink: 0 }}
              onClick={() => setActiveHotspot(null)}
            >
              {t('common.close')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Center Camera Lens Controls (FOV Zoom + Auto-Orbit Pause/Play) */}
      <div
        className="glass-surface"
        style={{
          position: 'fixed',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 24,
          padding: '5px 8px',
          borderRadius: 10,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: '5px 8px', fontSize: '0.74rem' }}
          title={t('field.zoomIn')}
          onClick={() => setFov((f) => Math.max(42, f - 8))}
        >
          <ZoomIn size={13} />
        </button>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--text-secondary)',
            minWidth: 52,
            textAlign: 'center',
          }}
        >
          {fov}° FOV
        </span>
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: '5px 8px', fontSize: '0.74rem' }}
          title={t('field.zoomOut')}
          onClick={() => setFov((f) => Math.min(92, f + 8))}
        >
          <ZoomOut size={13} />
        </button>
        <div style={{ width: 1, height: 18, background: 'var(--border-subtle)', margin: '0 2px' }} />
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: '5px 10px', fontSize: '0.74rem' }}
          onClick={() => setPanOverride(!autoPan)}
          title={autoPan ? t('field.pausePan') : t('field.autoPan')}
        >
          {autoPan ? <Pause size={12} /> : <Play size={12} />}
          <span>{autoPan ? t('field.pausePan') : t('field.autoPan')}</span>
        </button>
        <span
          className="desktop-only-hud"
          style={{
            fontSize: '0.71rem',
            color: 'var(--text-muted)',
            padding: '0 6px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <Compass size={12} /> {t('field.dragInspect')}
        </span>
      </div>

      {/* Smooth Shutter Loader While Collecting 360° Panorama Texture */}
      <AnimatePresence>
        {isLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, filter: 'blur(4px)' }}
            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 30,
              background: 'rgba(9, 11, 14, 0.88)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              pointerEvents: 'none',
            }}
          >
            <span className="route-loader-spinner" style={{ width: 22, height: 22 }} />
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-primary)' }}>
              {t('field.collectingPano')}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
