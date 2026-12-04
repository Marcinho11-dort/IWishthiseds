export type LonLat = [number, number]
export type BoundaryRings = LonLat[][]

export interface FittedMap {
  path: string
  project: (coordinate: LonLat) => [number, number]
}

export function fitBoundaryToSvg(
  rings: BoundaryRings,
  width: number,
  height: number,
  padding: number,
): FittedMap {
  const coordinates = rings.flat()
  if (!coordinates.length) {
    return { path: '', project: () => [width / 2, height / 2] }
  }

  const minLon = Math.min(...coordinates.map(([lon]) => lon))
  const maxLon = Math.max(...coordinates.map(([lon]) => lon))
  const minLat = Math.min(...coordinates.map(([, lat]) => lat))
  const maxLat = Math.max(...coordinates.map(([, lat]) => lat))
  const longitudeScale = Math.cos(((minLat + maxLat) / 2 * Math.PI) / 180)
  const projectedWidth = (maxLon - minLon) * longitudeScale
  const projectedHeight = maxLat - minLat
  const scale = Math.min((width - padding * 2) / projectedWidth, (height - padding * 2) / projectedHeight)
  const renderedWidth = projectedWidth * scale
  const renderedHeight = projectedHeight * scale
  const left = (width - renderedWidth) / 2
  const top = (height - renderedHeight) / 2

  const project = ([lon, lat]: LonLat): [number, number] => [
    left + (lon - minLon) * longitudeScale * scale,
    top + (maxLat - lat) * scale,
  ]
  const path = rings
    .map((ring) => {
      const points = ring.map((coordinate) => project(coordinate))
      if (!points.length) return ''
      return `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`
    })
    .join('')

  return { path, project }
}
