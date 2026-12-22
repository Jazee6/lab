/** Points per shape table; the compute shader picks one per particle. */
export const TABLE_SIZE = 2048

/** One stroke of an icon, in Lucide's 24×24 box (y down). SVGGeometryElement fits once wrapped. */
export type Stroke = { length: number; at: (distance: number) => { x: number; y: number } }

/** How much of the table a round cap gets, as if it were this many units of stroke. */
const CAP_WEIGHT = 0.8
const TANGENT_STEP = 0.05
/** Circles shorter than this are narrower than the strip that would run around them. */
const DOT_LENGTH = 6

/** Every stroke of a rendered Lucide icon. */
export function strokesOf(svg: SVGSVGElement): Stroke[] {
  return [
    ...svg.querySelectorAll<SVGGeometryElement>('path,rect,circle,line,polyline,ellipse'),
  ].map((element) => ({
    length: element.getTotalLength(),
    at: (distance) => element.getPointAtLength(distance),
  }))
}

/**
 * Spreads the table evenly along the strokes, centred on the origin with y up. Each vec4 is
 * (x, y, direction, cap): the stroke's direction in radians, and 1 on a round end, where the
 * direction points outwards.
 */
export function iconTable(strokes: Stroke[], size = TABLE_SIZE): Float32Array<ArrayBuffer> {
  const pieces = strokes.flatMap((stroke) => {
    const start = stroke.at(0)
    const end = stroke.at(stroke.length)
    const closed = stroke.length > 1 && Math.hypot(end.x - start.x, end.y - start.y) < 0.1
    if (closed && stroke.length < DOT_LENGTH) {
      // Too tight to run a strip around: two caps back to back fill it as a dot.
      const half = stroke.at(stroke.length / 2)
      const center = { x: (start.x + half.x) / 2, y: (start.y + half.y) / 2 }
      const dot = {
        length: 1,
        at: (d: number) => ({ x: center.x + (d - 0.5) * 1e-3, y: center.y }),
      }
      return [
        { stroke: dot, weight: CAP_WEIGHT, cap: -1 },
        { stroke: dot, weight: CAP_WEIGHT, cap: 1 },
      ]
    }
    const body = { stroke, weight: stroke.length, cap: 0 }
    if (closed) return [body]
    return [body, { stroke, weight: CAP_WEIGHT, cap: -1 }, { stroke, weight: CAP_WEIGHT, cap: 1 }]
  })
  const total = pieces.reduce((sum, piece) => sum + piece.weight, 0)
  const table = new Float32Array(size * 4)
  if (total === 0) return table

  let index = 0
  let before = 0
  for (let i = 0; i < size; i++) {
    const position = ((i + 0.5) / size) * total
    while (index < pieces.length - 1 && position >= before + pieces[index]!.weight) {
      before += pieces[index]!.weight
      index++
    }
    const { stroke, cap } = pieces[index]!
    const distance = cap === 0 ? position - before : cap < 0 ? 0 : stroke.length
    const point = stroke.at(distance)
    const a = stroke.at(Math.max(0, distance - TANGENT_STEP))
    const b = stroke.at(Math.min(stroke.length, distance + TANGENT_STEP))
    const outwards = cap < 0 ? Math.PI : 0
    table.set(
      [point.x - 12, 12 - point.y, Math.atan2(a.y - b.y, b.x - a.x) + outwards, Math.abs(cap)],
      i * 4,
    )
  }
  return table
}

/** The flask-conical icon's outline as (radius, height), turned around its axis to make the glass. */
const FLASK_PROFILE: [radius: number, height: number][] = [
  [3.5, 10.15],
  [3.5, 9.85],
  [2, 9.7],
  [2, 4],
  [2.25, 3.04],
  [7.76, -7.04],
  [8, -8],
  [7.73, -9],
  [7, -9.73],
  [6, -10],
  [0, -10],
]

/** The glass, spread evenly over its surface. Each vec4 is (radius, height, normal out, normal up). */
export function flaskTable(size = TABLE_SIZE): Float32Array<ArrayBuffer> {
  const segments = FLASK_PROFILE.slice(1).map(([r1, y1], i) => {
    const [r0, y0] = FLASK_PROFILE[i]!
    const length = Math.hypot(r1 - r0, y1 - y0)
    return { r0, y0, r1, y1, length, area: length * ((r0 + r1) / 2 + 0.2) }
  })
  const total = segments.reduce((sum, segment) => sum + segment.area, 0)
  const table = new Float32Array(size * 4)
  let index = 0
  let before = 0
  for (let i = 0; i < size; i++) {
    const position = ((i + 0.5) / size) * total
    while (index < segments.length - 1 && position >= before + segments[index]!.area) {
      before += segments[index]!.area
      index++
    }
    const { r0, y0, r1, y1, length, area } = segments[index]!
    const t = (position - before) / area
    table.set(
      [r0 + (r1 - r0) * t, y0 + (y1 - y0) * t, (y0 - y1) / length, (r1 - r0) / length],
      i * 4,
    )
  }
  return table
}
