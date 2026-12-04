import * as THREE from 'three'

export interface RealTerrainBundle {
  key: string
  minElevM: number
  maxElevM: number
  reliefM: number
  gridSize: number
  heights: Float32Array // (gridSize+1)*(gridSize+1) normalized 0..1.45
  satCanvas: HTMLCanvasElement
  isLiveTiles: boolean
}

export function lonLatToTile(lon: number, lat: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom
  const x = Math.floor(((lon + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n)
  return { x: Math.max(0, Math.min(n - 1, x)), y: Math.max(0, Math.min(n - 1, y)) }
}

function loadImg(url: string, timeoutMs = 4500): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        reject(new Error(`Timeout loading ${url}`))
      }
    }, timeoutMs)
    img.onload = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      reject(new Error(`Failed to load ${url}`))
    }
    img.src = url
  })
}

export function buildFallbackBundle(key: string, elevBaseM: number): RealTerrainBundle {
  const gridSize = 96
  const count = (gridSize + 1) * (gridSize + 1)
  const heights = new Float32Array(count)
  let minH = Infinity
  let maxH = -Infinity
  const amp = elevBaseM > 1000 ? 1.25 : 0.45

  for (let row = 0; row <= gridSize; row++) {
    for (let col = 0; col <= gridSize; col++) {
      const nx = (col / gridSize - 0.5) * 4.4
      const nz = (row / gridSize - 0.5) * 4.4
      const val =
        (Math.sin(nx * 1.4) * Math.cos(nz * 1.3) * 0.45 +
          Math.sin((nx + nz) * 2.4) * 0.22 +
          Math.cos((nx - nz) * 3.7) * 0.1 +
          0.55) *
        amp
      heights[row * (gridSize + 1) + col] = val
      if (val < minH) minH = val
      if (val > maxH) maxH = val
    }
  }
  for (let i = 0; i < count; i++) heights[i] = heights[i] - minH + 0.08

  const satCanvas = document.createElement('canvas')
  satCanvas.width = 512
  satCanvas.height = 512
  const ctx = satCanvas.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 512, 512)
  grad.addColorStop(0, '#364d38')
  grad.addColorStop(0.5, '#596b47')
  grad.addColorStop(1, '#756847')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 512)

  return {
    key,
    minElevM: Math.max(40, elevBaseM - 220),
    maxElevM: elevBaseM + 460,
    reliefM: 680,
    gridSize,
    heights,
    satCanvas,
    isLiveTiles: false,
  }
}

const TERRAIN_CACHE = new Map<string, RealTerrainBundle>()

export async function loadRealPastureTerrain(
  _pastureId: string,
  lon: number,
  lat: number,
  elevBaseM: number,
  zoom = 11,
): Promise<RealTerrainBundle> {
  const centerTile = lonLatToTile(lon, lat, zoom)
  const key = `${zoom}:${centerTile.x}:${centerTile.y}`
  const hit = TERRAIN_CACHE.get(key)
  if (hit) return hit

  try {
    const offsets: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]
    const baseTx = Math.max(0, centerTile.x - 1)
    const baseTy = Math.max(0, centerTile.y - 1)

    const [satImgs, demImgs] = await Promise.all([
      Promise.all(offsets.map(([dx, dy]) => loadImg(`/api/tiles/satellite/${zoom}/${baseTx + dx}/${baseTy + dy}`))),
      Promise.all(offsets.map(([dx, dy]) => loadImg(`/api/tiles/dem/${zoom}/${baseTx + dx}/${baseTy + dy}`))),
    ])

    const satCanvas = document.createElement('canvas')
    satCanvas.width = 512
    satCanvas.height = 512
    const sctx = satCanvas.getContext('2d')!
    offsets.forEach(([dx, dy], i) => sctx.drawImage(satImgs[i], dx * 256, dy * 256, 256, 256))

    const demCanvas = document.createElement('canvas')
    demCanvas.width = 512
    demCanvas.height = 512
    const dctx = demCanvas.getContext('2d')!
    dctx.imageSmoothingEnabled = false
    offsets.forEach(([dx, dy], i) => dctx.drawImage(demImgs[i], dx * 256, dy * 256, 256, 256))
    const px = dctx.getImageData(0, 0, 512, 512).data

    const gridSize = 96
    const stride = gridSize + 1
    const rawMeters = new Float32Array(stride * stride)

    for (let row = 0; row <= gridSize; row++) {
      const py = Math.min(511, Math.round((row / gridSize) * 511))
      for (let col = 0; col <= gridSize; col++) {
        const pxX = Math.min(511, Math.round((col / gridSize) * 511))
        const off = (py * 512 + pxX) * 4
        const r = px[off]
        const g = px[off + 1]
        const b = px[off + 2]
        rawMeters[row * stride + col] = r * 256 + g + b / 256 - 32768
      }
    }

    // One 3x3 scalar box-smoothing pass eliminates sharp RGB quantization steps without erasing ridges
    const meters = new Float32Array(rawMeters)
    for (let row = 1; row < gridSize; row++) {
      for (let col = 1; col < gridSize; col++) {
        let sum = 0
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            sum += rawMeters[(row + dr) * stride + (col + dc)]
          }
        }
        meters[row * stride + col] = sum / 9
      }
    }

    let minElevM = Infinity
    let maxElevM = -Infinity
    for (let i = 0; i < meters.length; i++) {
      if (meters[i] < minElevM) minElevM = meters[i]
      if (meters[i] > maxElevM) maxElevM = meters[i]
    }

    const reliefM = Math.max(25, Math.round(maxElevM - minElevM))
    // Express true geomorphology cleanly: alpine steepness vs steppe basins
    const targetPeakY = Math.min(1.48, Math.max(0.28, 0.25 + (reliefM / 1800) * 1.15))
    const heights = new Float32Array(meters.length)
    for (let i = 0; i < meters.length; i++) {
      heights[i] = 0.08 + ((meters[i] - minElevM) / Math.max(1, maxElevM - minElevM)) * targetPeakY
    }

    const bundle: RealTerrainBundle = {
      key,
      minElevM: Math.round(minElevM),
      maxElevM: Math.round(maxElevM),
      reliefM,
      gridSize,
      heights,
      satCanvas,
      isLiveTiles: true,
    }
    TERRAIN_CACHE.set(key, bundle)
    return bundle
  } catch {
    const fb = buildFallbackBundle(key, elevBaseM)
    TERRAIN_CACHE.set(key, fb)
    return fb
  }
}

export function buildTerrainSurfaceGeometry(bundle: RealTerrainBundle, size = 4.4): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, bundle.gridSize, bundle.gridSize)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const stride = bundle.gridSize + 1
  for (let row = 0; row <= bundle.gridSize; row++) {
    for (let col = 0; col <= bundle.gridSize; col++) {
      const idx = row * stride + col
      pos.setY(idx, bundle.heights[idx])
    }
  }
  geo.computeVertexNormals()
  return geo
}

/** Builds closed cutaway geological vertical walls underneath the 4 edges of the DEM surface down to baseY. */
export function buildGeologicalSkirtGeometry(bundle: RealTerrainBundle, size = 4.4, baseY = -0.92): THREE.BufferGeometry {
  const n = bundle.gridSize
  const half = size / 2
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  let vCursor = 0

  const addStrip = (coords: { x: number; z: number; yTop: number; u: number }[]) => {
    const startV = vCursor
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i]
      positions.push(c.x, c.yTop, c.z)
      uvs.push(c.u, 1)
      positions.push(c.x, baseY, c.z)
      uvs.push(c.u, 0)
      vCursor += 2
    }
    for (let i = 0; i < coords.length - 1; i++) {
      const a = startV + i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b, c, c, b, d)
    }
  }

  const hAt = (row: number, col: number) => bundle.heights[row * (n + 1) + col]
  const stepX = (col: number) => -half + (col / n) * size
  const stepZ = (row: number) => -half + (row / n) * size

  // South edge (row = n, left->right)
  addStrip(Array.from({ length: n + 1 }, (_, col) => ({ x: stepX(col), z: half, yTop: hAt(n, col), u: col / n })))
  // East edge (col = n, front->back)
  addStrip(Array.from({ length: n + 1 }, (_, r) => {
    const row = n - r
    return { x: half, z: stepZ(row), yTop: hAt(row, n), u: r / n }
  }))
  // North edge (row = 0, right->left)
  addStrip(Array.from({ length: n + 1 }, (_, c) => {
    const col = n - c
    return { x: stepX(col), z: -half, yTop: hAt(0, col), u: c / n }
  }))
  // West edge (col = 0, back->front)
  addStrip(Array.from({ length: n + 1 }, (_, row) => ({ x: -half, z: stepZ(row), yTop: hAt(row, 0), u: row / n })))

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Realistic stratified soil horizon texture (topsoil loam, root hairs, clay subsoil, bedrock, blue water table). */
export function buildGeologicalStrataCanvas(
  soilMoisture07: number,
  soilMoisture28: number,
  grazingStress: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')!

  const wet = Math.max(0, Math.min(1, soilMoisture07 / 0.45))
  const deepWet = Math.max(0, Math.min(1, soilMoisture28 / 0.45))
  const health = Math.max(0.1, 1 - grazingStress)

  // Stratified layers
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0.0, wet > 0.45 ? '#2b2418' : '#6c492a')   // 0-7cm A-horizon
  g.addColorStop(0.24, wet > 0.45 ? '#3d2e1e' : '#7b5332')  // A/B transition
  g.addColorStop(0.62, '#4a3525')                           // 7-28cm subsoil clay
  g.addColorStop(0.80, '#2a3338')                           // weathered bedrock
  g.addColorStop(0.84, deepWet > 0.3 ? '#0c4a6e' : '#1e293b') // water-bearing aquifer
  g.addColorStop(1.0, '#0f172a')                            // deep basalt
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 512, 256)

  // Soil mineral grains & stones (deterministic PRNG)
  let s = 9187
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < 1600; i++) {
    const x = rnd() * 512
    const y = rnd() * 220
    const rad = 0.8 + rnd() * 2.2
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,245,225,0.08)' : 'rgba(15,10,6,0.22)'
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }

  // Perennial root filaments hanging into horizon based on health
  const rootCount = Math.round(45 + health * 110)
  const maxDepth = 48 + health * 105
  ctx.lineCap = 'round'
  for (let i = 0; i < rootCount; i++) {
    let rx = rnd() * 512
    let ry = 4
    const segs = 4 + Math.floor(rnd() * 6)
    const segH = (maxDepth * (0.4 + rnd() * 0.6)) / segs
    ctx.strokeStyle = `rgba(232, 200, 140, ${0.25 + health * 0.45})`
    ctx.lineWidth = 0.8 + rnd() * 1.4
    ctx.beginPath()
    ctx.moveTo(rx, ry)
    for (let k = 0; k < segs; k++) {
      rx += (rnd() - 0.5) * 14
      ry += segH
      ctx.lineTo(rx, ry)
    }
    ctx.stroke()
  }

  // Glowing subsurface moisture aquifer band
  const aqAlpha = 0.25 + deepWet * 0.55
  const aqGrad = ctx.createLinearGradient(0, 206, 0, 240)
  aqGrad.addColorStop(0, `rgba(56, 189, 248, 0)`)
  aqGrad.addColorStop(0.5, `rgba(56, 189, 248, ${aqAlpha})`)
  aqGrad.addColorStop(1, `rgba(14, 165, 233, 0.1)`)
  ctx.fillStyle = aqGrad
  ctx.fillRect(0, 204, 512, 38)

  return c
}

/** Synthesizes false-color NDVI spectral texture directly over real satellite greens & relief. */
export function buildNdviSpectralCanvas(satCanvas: HTMLCanvasElement, targetNdvi: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.drawImage(satCanvas, 0, 0, 256, 256)
  const img = ctx.getImageData(0, 0, 256, 256)
  const d = img.data
  const bias = Math.max(-0.25, Math.min(0.35, targetNdvi - 0.36))

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const greenIdx = ((g - r * 0.85) / 140) + bias + 0.32
    const t = Math.max(0, Math.min(1, greenIdx))
    if (t > 0.58) {
      d[i] = 16
      d[i + 1] = Math.round(160 + t * 75)
      d[i + 2] = 120
    } else if (t > 0.34) {
      d[i] = Math.round(230 - (t - 0.34) * 320)
      d[i + 1] = 190
      d[i + 2] = 55
    } else {
      d[i] = 225
      d[i + 1] = Math.round(70 + t * 180)
      d[i + 2] = 75
    }
    d[i + 3] = 225
  }
  ctx.putImageData(img, 0, 0)
  return c
}

/** Modulates real satellite imagery across 4 grazing paddocks (A, B, C, D) showing lush green vs bare overgrazing. */
export function buildRotationalOverlayCanvas(
  satCanvas: HTMLCanvasElement,
  quadrantHealth: number[], // [A, B, C, D] in 0..1
  showDividers: boolean,
  activeQuadrant: number | null,
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.drawImage(satCanvas, 0, 0, 512, 512)

  // Tint each 256x256 paddock quadrant based on grazing depletion / regrowth health
  const coords: [number, number][] = [
    [0, 0],     // A: NW
    [256, 0],   // B: NE
    [256, 256], // C: SE
    [0, 256],   // D: SW
  ]
  coords.forEach(([qx, qy], idx) => {
    const h = quadrantHealth[idx] ?? 0.5
    if (h >= 0.55) {
      ctx.fillStyle = `rgba(16, 185, 129, ${(h - 0.45) * 0.42})`
    } else if (h >= 0.32) {
      ctx.fillStyle = `rgba(217, 119, 6, ${(0.6 - h) * 0.55})`
    } else {
      ctx.fillStyle = `rgba(153, 52, 34, ${(0.55 - h) * 0.85})`
    }
    ctx.fillRect(qx, qy, 256, 256)

    if (showDividers) {
      ctx.strokeStyle = activeQuadrant === idx ? 'rgba(251, 191, 36, 0.95)' : 'rgba(110, 231, 183, 0.45)'
      ctx.lineWidth = activeQuadrant === idx ? 8 : 3
      ctx.strokeRect(qx + 4, qy + 4, 248, 248)
    }
  })

  return c
}
