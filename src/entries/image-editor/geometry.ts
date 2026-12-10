/**
 * Where every pixel goes. Three spaces are involved:
 * - source: the decoded image (upright), where Annotations and Redactions live;
 * - frame: the source after quarter turns and mirroring, where straightening and the crop happen;
 * - output: the crop, from its top-left corner.
 */

export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Rect = { x: number; y: number; width: number; height: number }
export type Turns = 0 | 1 | 2 | 3

export type Geometry = {
  /** Clockwise quarter turns, applied after mirroring. */
  turns: Turns
  /** Mirrored left to right, before turning. */
  flip: boolean
  /** Straightening in degrees, clockwise, within ±MAX_ANGLE. */
  angle: number
  /** In frame coordinates; null means the largest crop that fits, keeping the aspect. */
  crop: Rect | null
  /** Width over height the crop keeps; null lets it take any shape. */
  aspect: number | null
}

export const MAX_ANGLE = 45
/** The smallest crop edge, in frame pixels. */
export const MIN_CROP = 16

export const IDENTITY_GEOMETRY: Geometry = {
  turns: 0,
  flip: false,
  angle: 0,
  crop: null,
  aspect: null,
}

/** An affine map as canvas' setTransform takes it: x' = a x + c y + e, y' = b x + d y + f. */
export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** first, then second. */
export function compose(first: Matrix, second: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = first
  const [a2, b2, c2, d2, e2, f2] = second
  return [
    a2 * a1 + c2 * b1,
    b2 * a1 + d2 * b1,
    a2 * c1 + c2 * d1,
    b2 * c1 + d2 * d1,
    a2 * e1 + c2 * f1 + e2,
    b2 * e1 + d2 * f1 + f2,
  ]
}

export function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

export function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }
}

/** How much the map enlarges lengths. */
export const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y]
export const scale = (s: number): Matrix => [s, 0, 0, s, 0, 0]

export function frameSize(source: Size, turns: Turns): Size {
  return turns % 2 === 0 ? source : { width: source.height, height: source.width }
}

/** source → frame. */
export function orientMatrix(source: Size, g: Pick<Geometry, 'turns' | 'flip'>): Matrix {
  let m: Matrix = g.flip ? [-1, 0, 0, 1, source.width, 0] : IDENTITY
  let { width, height } = source
  for (let i = 0; i < g.turns; i++) {
    // A clockwise quarter turn of a width × height picture: (x, y) → (height − y, x).
    m = compose(m, [0, 1, -1, 0, height, 0])
    ;[width, height] = [height, width]
  }
  return m
}

/** The straightening turn about the frame's centre, frame → frame. */
export function straightenMatrix(frame: Size, angle: number): Matrix {
  const r = (angle * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const cx = frame.width / 2
  const cy = frame.height / 2
  return compose(compose(translate(-cx, -cy), [cos, sin, -sin, cos, 0, 0]), translate(cx, cy))
}

const corners = (r: Rect): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.width, y: r.y },
  { x: r.x + r.width, y: r.y + r.height },
  { x: r.x, y: r.y + r.height },
]

const EPSILON = 1e-6

/** Whether a crop lies wholly on the straightened picture. */
export function fits(rect: Rect, frame: Size, angle: number): boolean {
  if (rect.width < 0 || rect.height < 0) return false
  const back = invert(straightenMatrix(frame, angle))
  return corners(rect).every((corner) => {
    const p = apply(back, corner)
    const tolerance = EPSILON * Math.max(frame.width, frame.height)
    return (
      p.x >= -tolerance &&
      p.y >= -tolerance &&
      p.x <= frame.width + tolerance &&
      p.y <= frame.height + tolerance
    )
  })
}

/** The largest crop of the given aspect, centred, that stays on the straightened picture. */
export function largestCrop(frame: Size, angle: number, aspect: number | null): Rect {
  const a = aspect ?? frame.width / frame.height
  const r = (Math.abs(angle) * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const height = Math.min(frame.width / (a * cos + sin), frame.height / (a * sin + cos))
  const width = a * height
  return {
    x: (frame.width - width) / 2,
    y: (frame.height - height) / 2,
    width,
    height,
  }
}

export function cropOf(g: Geometry, source: Size): Rect {
  return g.crop ?? largestCrop(frameSize(source, g.turns), g.angle, g.aspect)
}

const lerpRect = (from: Rect, to: Rect, t: number): Rect => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
  width: from.width + (to.width - from.width) * t,
  height: from.height + (to.height - from.height) * t,
})

/**
 * The step from a crop that fits towards a wanted one, going as far as it can while still fitting.
 * Used for dragging, so a crop slides along the picture's edge instead of stopping dead.
 */
export function towards(from: Rect, to: Rect, frame: Size, angle: number): Rect {
  if (fits(to, frame, angle)) return to
  if (!fits(from, frame, angle)) return from
  let low = 0
  let high = 1
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2
    if (fits(lerpRect(from, to, mid), frame, angle)) low = mid
    else high = mid
  }
  return lerpRect(from, to, low)
}

/** A crop kept on the picture after straightening changed: shrunk towards the frame's centre. */
export function refit(rect: Rect, frame: Size, angle: number): Rect {
  if (fits(rect, frame, angle)) return rect
  const tiny: Rect = { x: frame.width / 2, y: frame.height / 2, width: 0, height: 0 }
  const centred: Rect = {
    x: frame.width / 2 - rect.width / 2,
    y: frame.height / 2 - rect.height / 2,
    width: rect.width,
    height: rect.height,
  }
  // First move it towards the centre at its size, then shrink it if that's not enough.
  const moved = towards(rect, centred, frame, angle)
  if (fits(moved, frame, angle)) return moved
  return towards(tiny, centred, frame, angle)
}

/** Which part of the crop is dragged: its edges and corners, or the whole of it. */
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'move'

/**
 * The crop after dragging a handle by (dx, dy) frame pixels from where the drag began. With an
 * aspect, corners keep it, and edges grow the crop on both sides around its middle.
 */
export function dragCrop(
  start: Rect,
  handle: Handle,
  dx: number,
  dy: number,
  aspect: number | null,
  frame: Size,
  angle: number,
): Rect {
  if (handle === 'move') {
    // One axis at a time, so a crop stopped by one edge still slides along it.
    const across = towards(start, { ...start, x: start.x + dx }, frame, angle)
    return towards(across, { ...across, y: across.y + dy }, frame, angle)
  }
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (handle.includes('w')) left = Math.min(left + dx, right - MIN_CROP)
  if (handle.includes('e')) right = Math.max(right + dx, left + MIN_CROP)
  if (handle.includes('n')) top = Math.min(top + dy, bottom - MIN_CROP)
  if (handle.includes('s')) bottom = Math.max(bottom + dy, top + MIN_CROP)
  let next: Rect = { x: left, y: top, width: right - left, height: bottom - top }
  if (aspect !== null) next = keepAspect(start, next, handle, aspect)
  return towards(start, next, frame, angle)
}

function keepAspect(start: Rect, next: Rect, handle: Handle, aspect: number): Rect {
  const horizontal = handle === 'e' || handle === 'w'
  const vertical = handle === 'n' || handle === 's'
  let width = next.width
  let height = next.height
  if (horizontal) height = width / aspect
  else if (vertical) width = height * aspect
  else if (width / height > aspect) height = width / aspect
  else width = height * aspect
  // The edge or corner opposite the handle stays put; for edges, the crop grows around its middle.
  const x = handle.includes('w')
    ? start.x + start.width - width
    : handle.includes('e')
      ? start.x
      : start.x + (start.width - width) / 2
  const y = handle.includes('n')
    ? start.y + start.height - height
    : handle.includes('s')
      ? start.y
      : start.y + (start.height - height) / 2
  return { x, y, width, height }
}

/** source → output: the crop's top-left corner lands on (0, 0). */
export function outputMatrix(g: Geometry, source: Size): Matrix {
  const frame = frameSize(source, g.turns)
  const crop = cropOf(g, source)
  return compose(
    compose(orientMatrix(source, g), straightenMatrix(frame, g.angle)),
    translate(-crop.x, -crop.y),
  )
}

export function outputSize(g: Geometry, source: Size): Size {
  const crop = cropOf(g, source)
  return {
    width: Math.max(1, Math.round(crop.width)),
    height: Math.max(1, Math.round(crop.height)),
  }
}

/** The bounds of the whole straightened picture in the frame, shown while cropping. */
export function pictureBounds(g: Geometry, source: Size): Rect {
  const frame = frameSize(source, g.turns)
  const m = straightenMatrix(frame, g.angle)
  const points = corners({ x: 0, y: 0, ...frame }).map((p) => apply(m, p))
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

/** The geometry turned a quarter clockwise, crop and all. */
export function rotateClockwise(g: Geometry, source: Size): Geometry {
  const frame = frameSize(source, g.turns)
  const crop = g.crop && {
    x: frame.height - g.crop.y - g.crop.height,
    y: g.crop.x,
    width: g.crop.height,
    height: g.crop.width,
  }
  return {
    ...g,
    turns: ((g.turns + 1) % 4) as Turns,
    crop,
    aspect: g.aspect && 1 / g.aspect,
  }
}

/** The geometry mirrored left to right as it's seen now, crop and straightening included. */
export function flipHorizontal(g: Geometry, source: Size): Geometry {
  const frame = frameSize(source, g.turns)
  return {
    ...g,
    // Mirroring after turning equals turning the other way after mirroring.
    turns: ((4 - g.turns) % 4) as Turns,
    flip: !g.flip,
    angle: g.angle === 0 ? 0 : -g.angle,
    crop: g.crop && { ...g.crop, x: frame.width - g.crop.x - g.crop.width },
  }
}

/** Straightening changed: an automatic crop follows it, a chosen one is kept on the picture. */
export function straighten(g: Geometry, source: Size, angle: number): Geometry {
  const clamped = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle))
  const crop = g.crop && refit(g.crop, frameSize(source, g.turns), clamped)
  return { ...g, angle: clamped, crop }
}
