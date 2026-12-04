import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { asset } from '../../lib/asset'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type NuraEmotion =
  | 'neutral'
  | 'happy'
  | 'talking'
  | 'pointing'
  | 'thinking'
  | 'wink'
  | 'listening'
  | 'reading'

export type NuraGesture =
  | 'idle'
  | 'wave'
  | 'press'
  | 'point'
  | 'fly'
  | 'scroll'
  | 'slide'
  | 'celebrate'
  | 'emphasize'
  | 'listening'
  | 'reading'
  | 'waiting'
  | 'farewell'

export interface NuraRobotProps {
  emotion: NuraEmotion
  gesture: NuraGesture
  speaking: boolean
  /** Normalized flight tilt (-1..1) from current screen flight direction */
  bankX?: number
  bankY?: number
  /** Normalized instantaneous flight velocity (0..1) */
  flightSpeed?: number
  /** Look target bias (-1..1) so NURA turns her head/eyes toward user or target element */
  lookX?: number
  lookY?: number
  /** Optional 0..1 live audio level for voice equalizer & eye pulse modulation */
  audioLevel?: number
  lowPower?: boolean
  reducedMotion?: boolean
  width?: number
  height?: number
}

const NURA_GLB_URL = asset('/models/nura.glb')

// Exact part classification for the 28-part segmented EVE/NURA GLB (`tripo_part_0..27`)
const HEAD_SHELL_PART = 'tripo_part_0'
const VISOR_PART = 'tripo_part_8'
const LEFT_EYE_PART = 'tripo_part_7'
const RIGHT_EYE_PART = 'tripo_part_19'
const NECK_COLLAR_PART = 'tripo_part_2'
const TORSO_BASE_PART = 'tripo_part_6'
const LEFT_SHOULDER_PART = 'tripo_part_5'
const LEFT_TIP_PART = 'tripo_part_17'
const RIGHT_SHOULDER_PART = 'tripo_part_14'
const RIGHT_TIP_PART = 'tripo_part_13'

const LEFT_ARM_PARTS = new Set([5, 11, 17, 20, 21])
const RIGHT_ARM_PARTS = new Set([9, 10, 12, 13, 14, 15, 22, 23, 24, 27])
const HEAD_ALL_PARTS = new Set([0, 7, 8, 19])

THREE.Cache.enabled = true

let cachedTemplatePromise: Promise<THREE.Group> | null = null
let cachedTemplateGroup: THREE.Group | null = null

/**
 * Download and Meshopt-decode `/models/nura.glb` once into a shared module cache.
 * Safe to await inside the pre-tour loader so tour playback mounts NURA at 0 ms delay.
 */
export function preloadNuraModel(): Promise<void> {
  return loadNuraTemplate().then(() => undefined)
}

function loadNuraTemplate(): Promise<THREE.Group> {
  if (cachedTemplateGroup) return Promise.resolve(cachedTemplateGroup)
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = (async () => {
      await MeshoptDecoder.ready
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const gltf = await loader.loadAsync(NURA_GLB_URL)
      cachedTemplateGroup = gltf.scene
      return cachedTemplateGroup
    })().catch((err) => {
      cachedTemplatePromise = null
      throw err
    })
  }
  return cachedTemplatePromise
}

function NuraAvatar2D({
  emotion,
  gesture,
  speaking,
  lookX = 0,
  width = 205,
  height = 235,
}: {
  emotion: NuraEmotion
  gesture: NuraGesture
  speaking: boolean
  lookX?: number
  width?: number
  height?: number
}) {
  const gx = lookX * 7
  const leftRaise = gesture === 'celebrate' ? -24 : gesture === 'listening' ? -10 : 0
  const rightRaise =
    gesture === 'wave' || gesture === 'farewell'
      ? -38
      : gesture === 'point' || gesture === 'press' || gesture === 'emphasize' || gesture === 'slide'
        ? -28
        : gesture === 'scroll'
          ? -18
          : gesture === 'celebrate'
            ? -24
            : 0
  const eyeRy = emotion === 'happy' || emotion === 'listening' ? 9 : emotion === 'thinking' || emotion === 'reading' ? 7 : 11
  const accent =
    emotion === 'listening' ? '#38bdf8' : emotion === 'thinking' || emotion === 'reading' ? '#fbbf24' : '#34d399'
  return (
    <svg
      viewBox="0 0 220 240"
      width={width}
      height={height}
      role="img"
      aria-label="NURA avatar"
      data-testid="nura-2d-fallback"
      style={{ display: 'block' }}
    >
      <defs>
        <radialGradient id="nuraShellGrad" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </radialGradient>
        <radialGradient id="nuraVisorGrad" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="212" rx="46" ry="8" fill={accent} fillOpacity={speaking ? 0.35 : 0.18} />
      <g transform={`translate(56 122) rotate(${leftRaise})`}>
        <ellipse cx="-10" cy="26" rx="11" ry="30" fill="url(#nuraShellGrad)" />
      </g>
      <g transform={`translate(164 122) rotate(${rightRaise})`}>
        <ellipse cx="10" cy="26" rx="11" ry="30" fill="url(#nuraShellGrad)" />
        {(gesture === 'point' || gesture === 'press' || gesture === 'emphasize') && (
          <circle cx="14" cy="54" r="6" fill={accent} fillOpacity="0.85" />
        )}
      </g>
      <path d="M72 108 Q110 100 148 108 L138 182 Q110 202 82 182 Z" fill="url(#nuraShellGrad)" />
      <circle cx="110" cy="144" r="7" fill={accent} fillOpacity={speaking ? 0.95 : 0.65} />
      <ellipse cx="110" cy="70" rx="44" ry="36" fill="url(#nuraShellGrad)" />
      <ellipse cx="110" cy="72" rx="33" ry="23" fill="url(#nuraVisorGrad)" stroke="#1e293b" strokeWidth="2" />
      <ellipse cx={96 + gx} cy="72" rx="7.5" ry={eyeRy} fill="#38bdf8" />
      <ellipse cx={124 + gx} cy="72" rx="7.5" ry={emotion === 'wink' ? 2.5 : eyeRy} fill="#38bdf8" />
    </svg>
  )
}

/**
 * Calibrated Pixar studio HDRI environment (RoomEnvironment + softbox rim & key glint).
 * Properly disposes RoomEnvironment and PMREMGenerator immediately after baking.
 */
function createCinemaStudioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const room = new RoomEnvironment()

  const warmKey = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 11),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.15, 2.05), side: THREE.DoubleSide }),
  )
  warmKey.position.set(-7.5, 2.8, 5.2)
  warmKey.lookAt(0, 0, 0)
  room.add(warmKey)

  const cyanRim = new THREE.Mesh(
    new THREE.PlaneGeometry(4.5, 13),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 2.05, 3.0), side: THREE.DoubleSide }),
  )
  cyanRim.position.set(7.6, 1.4, -3.5)
  cyanRim.lookAt(0, 0, 0)
  room.add(cyanRim)

  const glint = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 5.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 3.0, 3.3), side: THREE.DoubleSide }),
  )
  glint.position.set(4.5, 3.8, 6.2)
  glint.lookAt(0, 0, 0)
  room.add(glint)

  const rt = pmrem.fromScene(room, 0.04)
  warmKey.geometry.dispose()
  ;(warmKey.material as THREE.Material).dispose()
  cyanRim.geometry.dispose()
  ;(cyanRim.material as THREE.Material).dispose()
  glint.geometry.dispose()
  ;(glint.material as THREE.Material).dispose()
  room.dispose()
  pmrem.dispose()
  return rt
}

function getBoxOf(root: THREE.Object3D, name: string): THREE.Box3 | null {
  const obj = root.getObjectByName(name)
  if (!obj) return null
  return new THREE.Box3().setFromObject(obj)
}

/**
 * Photorealistic 28-part segmented GLB 3D Floating Robot Director (NURA).
 * Preserves all sculpted EVE details (`tripo_part_0..27`) with anatomically aligned
 * head/eye/shoulder pivots, Pixar porcelain clearcoat + sapphire glass PBR shading,
 * expressive OLED eye moods, real-time audio voice bars, and aerodynamic poses.
 */
export function NuraRobot3D({
  emotion,
  gesture,
  speaking,
  bankX = 0,
  bankY = 0,
  flightSpeed = 0,
  lookX = 0,
  lookY = 0,
  audioLevel = 0,
  lowPower = false,
  reducedMotion = false,
  width = 205,
  height = 235,
}: NuraRobotProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [webglLost, setWebglLost] = useState(false)
  const propsRef = useRef({
    emotion,
    gesture,
    speaking,
    bankX,
    bankY,
    flightSpeed,
    lookX,
    lookY,
    audioLevel,
    lowPower,
    reducedMotion,
  })

  useEffect(() => {
    propsRef.current = {
      emotion,
      gesture,
      speaking,
      bankX,
      bankY,
      flightSpeed,
      lookX,
      lookY,
      audioLevel,
      lowPower,
      reducedMotion,
    }
  }, [emotion, gesture, speaking, bankX, bankY, flightSpeed, lookX, lookY, audioLevel, lowPower, reducedMotion])

  useEffect(() => {
    const host = hostRef.current
    if (!host || webglLost) return

    let disposed = false
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !lowPower,
        alpha: true,
        powerPreference: lowPower ? 'low-power' : 'high-performance',
      })
    } catch {
      setWebglLost(true)
      return
    }
    const handleContextLost = (e: Event) => {
      e.preventDefault()
      setWebglLost(true)
    }
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false)
    renderer.setPixelRatio(lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.94
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = `${width}px`
    renderer.domElement.style.height = `${height}px`
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 30)
    camera.position.set(0, 0.12, 4.35)
    camera.lookAt(0, 0.04, 0)

    const envRT = createCinemaStudioEnv(renderer)
    scene.environment = envRT.texture
    scene.environmentIntensity = 0.72

    // Sculpted 3-Point Cinema Lights + physical candela anti-gravity underlight
    const hemi = new THREE.HemisphereLight(0xf1f7ff, 0x162235, 0.34)
    const keyLight = new THREE.DirectionalLight(0xfff6eb, 1.85)
    keyLight.position.set(-3.2, 3.2, 3.6)
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.45)
    rimLight.position.set(4.0, 1.6, -2.8)
    const underLight = new THREE.PointLight(0x0ea5e9, 4.5, 4.5, 2)
    underLight.position.set(0, -1.25, 0.5)
    scene.add(hemi, keyLight, rimLight, underLight)

    // Calibrated Pixar PBR Materials
    const porcelainMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f6fc,
      metalness: 0.04,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.14,
      iridescenceIOR: 1.28,
      reflectivity: 0.92,
      envMapIntensity: 0.85,
    })

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.82,
      roughness: 0.3,
      envMapIntensity: 0.9,
    })

    // Deep jet-black obsidian visor so luminous cyan sculpted OLED eyes contrast cleanly
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x010308,
      metalness: 0.08,
      roughness: 0.12,
      clearcoat: 0.72,
      clearcoatRoughness: 0.11,
      reflectivity: 0.35,
      envMapIntensity: 0.11,
    })

    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 2.2,
      roughness: 0.24,
      metalness: 0.04,
    })

    const barMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
    })

    const neckGlowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    })

    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    })

    const outerHaloMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
    })

    const tipGlowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
    })

    const coreDotMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
    })

    // Root Motion Group & Articulated Child Pivots (populated once GLB resolves)
    const root = new THREE.Group()
    scene.add(root)

    const bodyGroup = new THREE.Group()
    const headPivot = new THREE.Group()
    const leftEyePivot = new THREE.Group()
    const rightEyePivot = new THREE.Group()
    const leftArmPivot = new THREE.Group()
    const rightArmPivot = new THREE.Group()
    const mouthGroup = new THREE.Group()
    root.add(bodyGroup, headPivot, leftArmPivot, rightArmPivot)

    // Procedural holographic effects attached relative to calibrated anatomical anchors
    const neckGlowGeo = new THREE.RingGeometry(0.14, 0.22, 36)
    neckGlowGeo.scale(1.0, 0.82, 1.0)
    const neckGlow = new THREE.Mesh(neckGlowGeo, neckGlowMat)
    neckGlow.rotation.x = -Math.PI / 2
    neckGlow.position.y = 0.075
    neckGlow.visible = false
    bodyGroup.add(neckGlow)

    const chestDotGeo = new THREE.CircleGeometry(0.022, 24)
    const chestDot = new THREE.Mesh(chestDotGeo, coreDotMat)
    chestDot.visible = false
    bodyGroup.add(chestDot)

    const hoverRingGeo = new THREE.RingGeometry(0.22, 0.30, 36)
    const hoverRing = new THREE.Mesh(hoverRingGeo, hoverRingMat)
    hoverRing.rotation.x = -Math.PI / 2
    hoverRing.position.y = -0.96
    hoverRing.visible = false
    bodyGroup.add(hoverRing)

    const outerHaloGeo = new THREE.RingGeometry(0.35, 0.40, 36)
    const outerHalo = new THREE.Mesh(outerHaloGeo, outerHaloMat)
    outerHalo.rotation.x = -Math.PI / 2
    outerHalo.position.y = -0.98
    outerHalo.visible = false
    bodyGroup.add(outerHalo)

    const particleCount = 30
    const pPositions = new Float32Array(particleCount * 3)
    const pPhases = new Float32Array(particleCount)
    for (let i = 0; i < particleCount; i++) {
      const ang = (i / particleCount) * Math.PI * 2
      const rad = 0.20 + (i % 4) * 0.06
      pPositions[i * 3] = Math.cos(ang) * rad
      pPositions[i * 3 + 1] = -1.02 + ((i * 0.14) % 0.55)
      pPositions[i * 3 + 2] = Math.sin(ang) * rad * 0.84
      pPhases[i] = i * 0.47
    }
    const pGeo = new THREE.BufferGeometry()
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3))
    const pMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.032,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const plasmaParticles = new THREE.Points(pGeo, pMat)
    plasmaParticles.visible = false
    bodyGroup.add(plasmaParticles)

    const barGeo = new THREE.BoxGeometry(0.013, 0.032, 0.008)
    const voiceBars: THREE.Mesh[] = []
    for (let i = 0; i < 5; i++) {
      const bar = new THREE.Mesh(barGeo, barMat)
      bar.position.set((i - 2) * 0.024, 0, 0)
      voiceBars.push(bar)
      mouthGroup.add(bar)
    }
    mouthGroup.visible = false

    const tipGlowGeo = new THREE.SphereGeometry(0.03, 14, 14)
    const leftTipGlow = new THREE.Mesh(tipGlowGeo, tipGlowMat)
    const rightTipGlow = new THREE.Mesh(tipGlowGeo, tipGlowMat)
    leftTipGlow.visible = false
    rightTipGlow.visible = false

    let rigReady = false
    let leftEyeRestPos = new THREE.Vector3()
    let rightEyeRestPos = new THREE.Vector3()

    void loadNuraTemplate()
      .then((template) => {
        if (disposed) return
        const clone = template.clone(true)

        // Step A: Face forward (+Z) and equalize eye depth azimuth dynamically
        const rawWrap = new THREE.Group()
        rawWrap.rotation.y = -Math.PI / 2
        rawWrap.add(clone)
        rawWrap.updateMatrixWorld(true)

        const e7Init = getBoxOf(clone, LEFT_EYE_PART)
        const e19Init = getBoxOf(clone, RIGHT_EYE_PART)
        if (e7Init && e19Init) {
          const c7 = e7Init.getCenter(new THREE.Vector3())
          const c19 = e19Init.getCenter(new THREE.Vector3())
          const yawTrim = Math.atan2(c19.z - c7.z, c19.x - c7.x)
          rawWrap.rotation.y = -Math.PI / 2 + yawTrim
          rawWrap.updateMatrixWorld(true)
        }

        // Step B: Normalize height & center head+torso symmetrically on X/Z = 0
        const rawFullBox = new THREE.Box3().setFromObject(rawWrap)
        const rawSize = rawFullBox.getSize(new THREE.Vector3())
        const normScale = 1.66 / Math.max(rawSize.y, 0.01)
        const torsoBoxRaw = getBoxOf(clone, 'tripo_part_1')
        const headBoxRaw = getBoxOf(clone, HEAD_SHELL_PART)
        const cx =
          torsoBoxRaw && headBoxRaw
            ? (torsoBoxRaw.getCenter(new THREE.Vector3()).x + headBoxRaw.getCenter(new THREE.Vector3()).x) * 0.5
            : rawFullBox.getCenter(new THREE.Vector3()).x
        const cy = rawFullBox.getCenter(new THREE.Vector3()).y
        const cz =
          torsoBoxRaw && headBoxRaw
            ? (torsoBoxRaw.getCenter(new THREE.Vector3()).z + headBoxRaw.getCenter(new THREE.Vector3()).z) * 0.5
            : rawFullBox.getCenter(new THREE.Vector3()).z

        const normStage = new THREE.Group()
        normStage.scale.setScalar(normScale)
        rawWrap.position.set(-cx, -cy, -cz)
        normStage.add(rawWrap)
        scene.add(normStage)
        normStage.updateMatrixWorld(true)

        // Step C: Measure exact anatomical joint positions in centered root coordinates
        const headBox = getBoxOf(clone, HEAD_SHELL_PART)
        const neckCollarBox = getBoxOf(clone, NECK_COLLAR_PART)
        const visorBox = getBoxOf(clone, VISOR_PART)
        const eye7Box = getBoxOf(clone, LEFT_EYE_PART)
        const eye19Box = getBoxOf(clone, RIGHT_EYE_PART)
        const leftShoulderBox = getBoxOf(clone, LEFT_SHOULDER_PART)
        const rightShoulderBox = getBoxOf(clone, RIGHT_SHOULDER_PART)
        const leftTipBox = getBoxOf(clone, LEFT_TIP_PART)
        const rightTipBox = getBoxOf(clone, RIGHT_TIP_PART)
        const torsoBaseBox = getBoxOf(clone, TORSO_BASE_PART)

        const headCtr = headBox ? headBox.getCenter(new THREE.Vector3()) : new THREE.Vector3(0, 0.48, 0)
        const neckY =
          headBox && neckCollarBox
            ? (headBox.min.y + neckCollarBox.max.y) * 0.5
            : headCtr.y - 0.30
        headPivot.position.set(headCtr.x, neckY, headCtr.z)

        if (leftShoulderBox) {
          const c = leftShoulderBox.getCenter(new THREE.Vector3())
          const s = leftShoulderBox.getSize(new THREE.Vector3())
          leftArmPivot.position.set(
            THREE.MathUtils.lerp(c.x, leftShoulderBox.max.x, 0.65),
            leftShoulderBox.max.y - s.y * 0.16,
            c.z,
          )
        } else {
          leftArmPivot.position.set(-0.34, 0.04, 0)
        }

        if (rightShoulderBox) {
          const c = rightShoulderBox.getCenter(new THREE.Vector3())
          const s = rightShoulderBox.getSize(new THREE.Vector3())
          rightArmPivot.position.set(
            THREE.MathUtils.lerp(c.x, rightShoulderBox.min.x, 0.65),
            rightShoulderBox.max.y - s.y * 0.16,
            c.z,
          )
        } else {
          rightArmPivot.position.set(0.34, 0.04, 0)
        }

        root.updateMatrixWorld(true)

        // Step D: Re-parent all 28 parts onto articulated pivots while preserving world transform
        for (let i = 0; i < 28; i++) {
          const partObj = clone.getObjectByName(`tripo_part_${i}`)
          if (!partObj) continue
          partObj.traverse((ch) => {
            if ((ch as THREE.Mesh).isMesh) {
              const mesh = ch as THREE.Mesh
              if (i === 8) mesh.material = visorMat
              else if (i === 7 || i === 19) mesh.material = eyeMat
              else if (i === 2) mesh.material = titaniumMat
              else mesh.material = porcelainMat
            }
          })
          if (i === 7) {
            const c = eye7Box ? eye7Box.getCenter(new THREE.Vector3()) : new THREE.Vector3(-0.1, 0.48, 0.2)
            headPivot.add(leftEyePivot)
            headPivot.worldToLocal(c)
            leftEyePivot.position.copy(c)
            leftEyeRestPos = c.clone()
            leftEyePivot.updateMatrixWorld(true)
            leftEyePivot.attach(partObj)
          } else if (i === 19) {
            const c = eye19Box ? eye19Box.getCenter(new THREE.Vector3()) : new THREE.Vector3(0.1, 0.48, 0.2)
            headPivot.add(rightEyePivot)
            headPivot.worldToLocal(c)
            rightEyePivot.position.copy(c)
            rightEyeRestPos = c.clone()
            rightEyePivot.updateMatrixWorld(true)
            rightEyePivot.attach(partObj)
          } else if (HEAD_ALL_PARTS.has(i)) {
            headPivot.attach(partObj)
          } else if (LEFT_ARM_PARTS.has(i)) {
            leftArmPivot.attach(partObj)
          } else if (RIGHT_ARM_PARTS.has(i)) {
            rightArmPivot.attach(partObj)
          } else {
            bodyGroup.attach(partObj)
          }
        }

        scene.remove(normStage)

        // Attach fingertip light emitters in exact arm-local tip positions
        if (leftTipBox) {
          const p = new THREE.Vector3(
            THREE.MathUtils.lerp(leftTipBox.min.x, leftTipBox.getCenter(new THREE.Vector3()).x, 0.35),
            leftTipBox.min.y + 0.02,
            leftTipBox.getCenter(new THREE.Vector3()).z,
          )
          leftArmPivot.worldToLocal(p)
          leftTipGlow.position.copy(p)
        } else {
          leftTipGlow.position.set(-0.18, -0.58, 0.06)
        }
        leftArmPivot.add(leftTipGlow)

        if (rightTipBox) {
          const p = new THREE.Vector3(
            THREE.MathUtils.lerp(rightTipBox.max.x, rightTipBox.getCenter(new THREE.Vector3()).x, 0.35),
            rightTipBox.min.y + 0.02,
            rightTipBox.getCenter(new THREE.Vector3()).z,
          )
          rightArmPivot.worldToLocal(p)
          rightTipGlow.position.copy(p)
        } else {
          rightTipGlow.position.set(0.18, -0.58, 0.06)
        }
        rightArmPivot.add(rightTipGlow)

        // Raycast lower-visor curved surface so voice bars hug the obsidian glass flush
        if (visorBox) {
          headPivot.updateMatrixWorld(true)
          const vc = visorBox.getCenter(new THREE.Vector3())
          const vs = visorBox.getSize(new THREE.Vector3())
          const visorObj = headPivot.getObjectByName(VISOR_PART)
          const rc = new THREE.Raycaster(new THREE.Vector3(vc.x, visorBox.min.y + vs.y * 0.23, 2.5), new THREE.Vector3(0, 0, -1))
          const hits = visorObj ? rc.intersectObject(visorObj, true) : []
          const mouthWorld = hits.length
            ? hits[0].point.clone().add(new THREE.Vector3(0, 0, 0.006))
            : new THREE.Vector3(vc.x, visorBox.min.y + vs.y * 0.22, visorBox.max.z - 0.02)
          headPivot.worldToLocal(mouthWorld)
          mouthGroup.position.copy(mouthWorld)
          headPivot.add(mouthGroup)
        }

        // Position magnetic neck glow & base thruster rings relative to real mesh extents
        const baseY = torsoBaseBox ? torsoBaseBox.min.y - 0.14 : -0.96
        hoverRing.position.y = baseY
        outerHalo.position.y = baseY - 0.02
        underLight.position.y = baseY - 0.18
        neckGlow.position.set(headCtr.x, neckY - 0.02, headCtr.z)

        // Subtle flush chest indicator placed via raycast onto curved front chest face
        bodyGroup.updateMatrixWorld(true)
        const chestRc = new THREE.Raycaster(new THREE.Vector3(0, -0.02, 2.5), new THREE.Vector3(0, 0, -1))
        const chestHits = chestRc.intersectObject(bodyGroup, true)
        if (chestHits.length) {
          chestDot.position.copy(chestHits[0].point).add(new THREE.Vector3(0, 0, 0.005))
          chestDot.visible = true
        }

        neckGlow.visible = true
        hoverRing.visible = true
        outerHalo.visible = true
        rigReady = true
      })
      .catch(() => {
        if (!disposed) setWebglLost(true)
      })

    const timer = new THREE.Timer()
    timer.connect(document)
    let blinkTimer = 3.1
    let blinkAmt = 0
    let smHeadX = 0
    let smHeadY = 0
    let smHeadZ = 0
    let smRootX = 0
    let smRootY = 0
    let smRootZ = 0
    let smLeftZ = -0.04
    let smLeftX = 0
    let smRightZ = 0.04
    let smRightX = 0
    let smTipOpacity = 0

    const cyanColor = new THREE.Color(0x0ea5e9)
    const happyColor = new THREE.Color(0x10b981)
    const amberColor = new THREE.Color(0xf59e0b)
    const tmpCol = new THREE.Color()

    const animate = () => {
      timer.update()
      const rawDt = timer.getDelta()
      const dt = THREE.MathUtils.clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0, 0.05)
      const t = Math.max(0, timer.getElapsed())
      const p = propsRef.current
      const calm = p.reducedMotion || p.gesture === 'farewell'
      const audioBoost = p.speaking ? Math.max(p.audioLevel, 0.14) : 0
      const speed = Math.min(Math.max(p.flightSpeed ?? 0, 0), 1)

      if (!calm) {
        blinkTimer -= dt
        if (blinkTimer <= 0) blinkTimer = 2.9 + ((Math.sin(t * 7.3) + 1) * 1.45)
        blinkAmt = blinkTimer < 0.14 ? Math.sin((blinkTimer / 0.14) * Math.PI) : 0
      } else {
        blinkAmt = 0
      }

      if (rigReady) {
        // Hover levitation + speed-reactive aerodynamics
        const bob = calm ? 0 : Math.sin(t * 2.55) * (0.045 + speed * 0.022)
        const sway = calm ? 0 : Math.cos(t * 1.65) * 0.022
        root.position.y = bob + (p.gesture === 'celebrate' && !calm ? Math.abs(Math.sin(t * 6.5)) * 0.075 : 0)
        root.position.x = sway

        const isFly = p.gesture === 'fly' || speed > 0.25
        const tgtRootX = THREE.MathUtils.clamp(
          p.bankY * 0.11 + (isFly ? 0.12 * Math.max(speed, 0.45) : 0) + (p.gesture === 'press' ? 0.06 : 0),
          -0.14,
          0.16,
        )
        const tgtRootY = THREE.MathUtils.clamp(p.lookX * 0.12, -0.15, 0.15)
        const tgtRootZ = THREE.MathUtils.clamp(-p.bankX * 0.16, -0.16, 0.16)

        const tgtHeadX = THREE.MathUtils.clamp(
          -p.lookY * 0.09 + (p.gesture === 'listening' ? -0.06 : 0) + (p.gesture === 'reading' ? 0.07 : 0),
          -0.11,
          0.11,
        )
        const tgtHeadY = THREE.MathUtils.clamp(
          p.lookX * 0.15 +
            (p.gesture === 'reading' && !calm ? Math.sin(t * 2.4) * 0.06 : 0) +
            (p.speaking && !calm ? Math.sin(t * 3.1) * 0.035 : 0),
          -0.18,
          0.18,
        )
        const tgtHeadZ =
          p.gesture === 'listening'
            ? 0.14
            : p.emotion === 'thinking' || p.gesture === 'reading'
              ? -0.09
              : -p.bankX * 0.06

        smRootX = THREE.MathUtils.damp(smRootX, tgtRootX, 8, dt)
        smRootY = THREE.MathUtils.damp(smRootY, tgtRootY, 8, dt)
        smRootZ = THREE.MathUtils.damp(smRootZ, tgtRootZ, 8, dt)
        smHeadX = THREE.MathUtils.damp(smHeadX, tgtHeadX, 9, dt)
        smHeadY = THREE.MathUtils.damp(smHeadY, tgtHeadY, 9, dt)
        smHeadZ = THREE.MathUtils.damp(smHeadZ, tgtHeadZ, 9, dt)

        root.rotation.set(smRootX, smRootY, smRootZ)
        headPivot.rotation.set(smHeadX, smHeadY, smHeadZ)

        // Articulated flipper arm choreography using real GLB shoulder sockets:
        // leftArmPivot (viewer left, -X): negative Z = outward, negative X = forward
        // rightArmPivot (viewer right, +X): positive Z = outward, negative X = forward
        const aimLeft = p.lookX < -0.15
        leftTipGlow.visible = aimLeft
        rightTipGlow.visible = !aimLeft

        let tgtLeftZ = -0.04
        let tgtLeftX = 0.02
        let tgtRightZ = 0.04
        let tgtRightX = 0.02
        let tgtTip = 0.0

        if (p.gesture === 'fly' || (speed > 0.35 && p.gesture === 'idle')) {
          tgtLeftZ = -0.12 - (calm ? 0 : Math.sin(t * 6) * 0.04)
          tgtLeftX = 0.28 + speed * 0.16
          tgtRightZ = 0.12 + (calm ? 0 : Math.sin(t * 6) * 0.04)
          tgtRightX = 0.28 + speed * 0.16
          tgtTip = 0.42
        } else if (p.gesture === 'wave' || p.gesture === 'farewell') {
          tgtRightZ = 0.56 + (calm ? 0 : Math.sin(t * 7.8) * 0.16)
          tgtRightX = -0.58
          tgtLeftZ = -0.06
        } else if (p.gesture === 'press' || p.gesture === 'point') {
          const speechPulse = p.speaking && !calm ? Math.sin(t * 7.5) * (0.04 + audioBoost * 0.08) : 0
          const pressReach = p.gesture === 'press' && !calm ? Math.sin(t * 7.2) * 0.08 : 0
          const beatOffset = pressReach || speechPulse
          if (aimLeft) {
            tgtLeftZ = -0.26
            tgtLeftX = -0.72 + beatOffset
            tgtRightZ = 0.06
            tgtRightX = 0.06
          } else {
            tgtRightZ = 0.26
            tgtRightX = -0.72 + beatOffset
            tgtLeftZ = -0.06
            tgtLeftX = 0.06
          }
          tgtTip = p.gesture === 'press' ? 0.95 : p.speaking ? 0.85 : 0.62
        } else if (p.gesture === 'scroll') {
          const sweep = calm ? 0 : Math.sin(t * 4.2) * (p.speaking ? 0.24 : 0.14)
          if (aimLeft) {
            tgtLeftZ = -0.20
            tgtLeftX = -0.58 + sweep
            tgtRightZ = 0.06
          } else {
            tgtRightZ = 0.20
            tgtRightX = -0.58 + sweep
            tgtLeftZ = -0.06
          }
          tgtTip = 0.84
        } else if (p.gesture === 'slide') {
          const slideSweep = calm ? 0 : Math.sin(t * 3.8) * (0.14 + audioBoost * 0.08)
          if (aimLeft) {
            tgtLeftZ = -0.28 - slideSweep
            tgtLeftX = -0.60
            tgtRightZ = 0.06
          } else {
            tgtRightZ = 0.28 + slideSweep
            tgtRightX = -0.60
            tgtLeftZ = -0.06
          }
          tgtTip = 0.88
        } else if (p.gesture === 'emphasize') {
          const beat = p.speaking && !calm ? Math.sin(t * 6.0) * (0.08 + audioBoost * 0.14) : 0
          tgtRightZ = 0.22 - beat
          tgtRightX = -0.44
          tgtLeftZ = -0.22 + beat
          tgtLeftX = -0.44
          tgtTip = p.speaking ? 0.55 : 0.30
        } else if (p.gesture === 'listening') {
          tgtLeftZ = -0.10
          tgtLeftX = -0.26
          tgtRightZ = 0.10
          tgtRightX = -0.26
        } else if (p.gesture === 'reading') {
          tgtLeftZ = -0.08
          tgtLeftX = -0.42
          tgtRightZ = 0.08
          tgtRightX = -0.42
        } else if (p.gesture === 'celebrate') {
          tgtRightZ = 0.56 - (calm ? 0 : Math.sin(t * 8.0) * 0.14)
          tgtRightX = -0.62
          tgtLeftZ = -0.56 + (calm ? 0 : Math.sin(t * 8.0) * 0.14)
          tgtLeftX = -0.62
        } else if (p.speaking && !calm) {
          tgtRightZ = 0.08 + Math.abs(Math.sin(t * 4.0)) * (0.14 + audioBoost * 0.1)
          tgtRightX = -0.24 + Math.sin(t * 4.8) * 0.1
          tgtLeftZ = -0.08 - Math.abs(Math.cos(t * 3.6)) * 0.11
          tgtLeftX = -0.18 + Math.cos(t * 4.4) * 0.08
        }

        smLeftZ = THREE.MathUtils.damp(smLeftZ, tgtLeftZ, 9, dt)
        smRightZ = THREE.MathUtils.damp(smRightZ, tgtRightZ, 10, dt)
        smLeftX = THREE.MathUtils.damp(smLeftX, tgtLeftX, 9, dt)
        smRightX = THREE.MathUtils.damp(smRightX, tgtRightX, 10, dt)
        smTipOpacity = THREE.MathUtils.damp(smTipOpacity, tgtTip, 10, dt)

        leftArmPivot.rotation.set(smLeftX, 0, smLeftZ)
        rightArmPivot.rotation.set(smRightX, 0, smRightZ)
        tipGlowMat.opacity = smTipOpacity
        const tipScale = 0.88 + (calm ? 0 : Math.sin(t * 15) * 0.22)
        leftTipGlow.scale.setScalar(tipScale)
        rightTipGlow.scale.setScalar(tipScale)

        // Expressive 3D OLED Eye Moods & Natural Blink
        const isHappy = p.emotion === 'happy' || p.gesture === 'celebrate'
        const isThink = p.emotion === 'thinking' || p.emotion === 'reading'
        const isListen = p.emotion === 'listening'
        const blinkScale = 1 - blinkAmt * 0.90
        const moodScaleY = isHappy ? 0.72 : isThink ? 0.80 : isListen ? 1.15 : 1.0
        const lEyeY = Math.max(0.06, moodScaleY * blinkScale)
        const rEyeY = p.emotion === 'wink' ? 0.10 : Math.max(0.06, (isThink ? 0.96 : moodScaleY) * blinkScale)
        leftEyePivot.scale.set(isListen ? 1.06 : 1.0, lEyeY, 1.0)
        rightEyePivot.scale.set(isListen ? 1.06 : 1.0, rEyeY, 1.0)

        const scanOffset = isThink && !calm ? Math.sin(t * 3.2) * 0.008 : 0
        const gazeX = THREE.MathUtils.clamp(p.lookX, -1, 1) * 0.010 + scanOffset
        const gazeY = THREE.MathUtils.clamp(p.lookY, -1, 1) * 0.008
        leftEyePivot.position.set(leftEyeRestPos.x + gazeX, leftEyeRestPos.y + gazeY, leftEyeRestPos.z)
        rightEyePivot.position.set(rightEyeRestPos.x + gazeX, rightEyeRestPos.y + gazeY, rightEyeRestPos.z)

        tmpCol.copy(isHappy ? happyColor : isThink ? amberColor : cyanColor)
        eyeMat.emissive.lerp(tmpCol, 0.18)
        eyeMat.emissiveIntensity = (isHappy ? 2.55 : 2.25) + audioBoost * 0.95

        // Lower-visor voice waveform bars (active strictly when speaking)
        const showMouth = p.speaking && !calm
        mouthGroup.visible = showMouth
        if (showMouth) {
          barMat.opacity = 0.72 + audioBoost * 0.25
          for (let i = 0; i < voiceBars.length; i++) {
            const env = 0.35 + audioBoost * (0.45 + 0.45 * Math.abs(Math.sin(t * 14.5 + i * 1.15)))
            voiceBars[i].scale.y = env * (1 - Math.abs(i - 2) * 0.16)
          }
        } else {
          barMat.opacity = 0
        }

        // Anti-gravity thruster halos, neck levitation glow & plasma particles
        const thrustBoost = speed * 0.32 + (p.speaking ? 0.1 : 0)
        hoverRing.scale.setScalar(0.92 + thrustBoost * 0.35 + (calm ? 0 : Math.sin(t * 6.5) * 0.09))
        outerHalo.scale.setScalar(0.95 + thrustBoost * 0.4 + (calm ? 0 : Math.cos(t * 4.6) * 0.11))
        hoverRingMat.opacity = 0.34 + thrustBoost * 0.8 + (calm ? 0 : Math.sin(t * 5.0) * 0.08)
        neckGlowMat.opacity = 0.30 + (calm ? 0 : Math.sin(t * 4.0) * 0.12)
        coreDotMat.opacity = 0.78 + (calm ? 0 : Math.sin(t * 3.5) * 0.18)
        underLight.intensity = 3.8 + thrustBoost * 4.2

        plasmaParticles.visible = !p.lowPower
        if (!calm && !p.lowPower) {
          plasmaParticles.rotation.y = t * (1.2 + speed * 2.0)
          const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute
          for (let i = 0; i < particleCount; i++) {
            const phase = (t * (0.45 + speed * 0.9) + pPhases[i]) % 1
            posAttr.setY(i, hoverRing.position.y - 0.06 + phase * 0.56)
          }
          posAttr.needsUpdate = true
        }
      }

      renderer.render(scene, camera)
    }

    renderer.setAnimationLoop(animate)

    return () => {
      disposed = true
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false)
      renderer.setAnimationLoop(null)
      timer.dispose()
      // Dispose per-instance procedural geometries (GLB geometries are shared in module cache)
      neckGlowGeo.dispose()
      chestDotGeo.dispose()
      hoverRingGeo.dispose()
      outerHaloGeo.dispose()
      pGeo.dispose()
      barGeo.dispose()
      tipGlowGeo.dispose()
      // Dispose materials and baked environment
      porcelainMat.dispose()
      titaniumMat.dispose()
      visorMat.dispose()
      eyeMat.dispose()
      barMat.dispose()
      neckGlowMat.dispose()
      hoverRingMat.dispose()
      outerHaloMat.dispose()
      tipGlowMat.dispose()
      coreDotMat.dispose()
      pMat.dispose()
      envRT.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [width, height, lowPower, webglLost])

  if (webglLost) {
    return (
      <div
        className="nura-avatar"
        data-testid="nura-3d-canvas"
        style={{ width, height, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}
      >
        <NuraAvatar2D emotion={emotion} gesture={gesture} speaking={speaking} lookX={lookX} width={width} height={height} />
      </div>
    )
  }

  return (
    <div
      ref={hostRef}
      className="nura-avatar"
      data-testid="nura-3d-canvas"
      style={{
        width,
        height,
        filter: 'drop-shadow(0 22px 34px rgba(14, 165, 233, 0.34)) drop-shadow(0 8px 16px rgba(2, 6, 23, 0.52))',
        pointerEvents: 'none',
      }}
    />
  )
}
