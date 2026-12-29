import type { Annotation, Redaction, StrokeSize, Watermark } from './edit'
import { apply, invert, type Matrix, type Point, type Rect, scaleOf, type Size } from './geometry'

/**
 * Sizes are in units of a thousandth of the source's longer edge, so an Annotation looks the same
 * on a phone screenshot and on a 50 MP photo.
 */
export const unitOf = (source: Size) => Math.max(source.width, source.height) / 1000

const STROKE: Record<StrokeSize, number> = { small: 3, medium: 6, large: 12 }
const FONT: Record<StrokeSize, number> = { small: 24, medium: 40, large: 64 }
/** Watermark text height, as a share of the result's longer edge. */
const WATERMARK: Record<StrokeSize, number> = { small: 0.025, medium: 0.04, large: 0.06 }
const LINE_HEIGHT = 1.2
const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif'

export const strokeWidth = (size: StrokeSize, unit: number) => STROKE[size] * unit
export const fontSize = (size: StrokeSize, unit: number) => FONT[size] * unit
const font = (px: number) => `600 ${px}px ${FONT_FAMILY}`

/** A light outline for dark text and a dark one for light text, so text reads on any picture. */
function outlineFor(color: string): string {
  const n = Number.parseInt(color.slice(1), 16)
  const luminance = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
  return luminance > 140 ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.7)'
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** The arrow's head, as three points in source pixels. */
function arrowHead(from: Point, to: Point, width: number): Point[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const ux = (to.x - from.x) / length
  const uy = (to.y - from.y) / length
  const head = Math.min(width * 4, length)
  const base = { x: to.x - ux * head, y: to.y - uy * head }
  const half = head * 0.55
  return [
    to,
    { x: base.x - uy * half, y: base.y + ux * half },
    { x: base.x + uy * half, y: base.y - ux * half },
  ]
}

/** Where a text's box sits: upright, at the anchor, whatever the picture's rotation. */
function textBox(
  a: Extract<Annotation, { kind: 'text' }>,
  toView: Matrix,
  unit: number,
  ctx: Context,
) {
  const px = fontSize(a.size, unit) * scaleOf(toView)
  const lines = a.text.split('\n')
  ctx.font = font(px)
  const width = Math.max(...lines.map((line) => ctx.measureText(line).width), px * 0.3)
  const at = apply(toView, a.at)
  return { px, lines, rect: { x: at.x, y: at.y, width, height: lines.length * px * LINE_HEIGHT } }
}

/** Draws Annotations, mapping source pixels with toView; ctx's own transform is replaced. */
export function drawAnnotations(ctx: Context, list: Annotation[], toView: Matrix, unit: number) {
  for (const a of list) {
    ctx.save()
    if (a.kind === 'text') {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      const { px, lines, rect } = textBox(a, toView, unit, ctx)
      ctx.font = font(px)
      ctx.textBaseline = 'top'
      ctx.lineJoin = 'round'
      ctx.lineWidth = px * 0.16
      ctx.strokeStyle = outlineFor(a.color)
      ctx.fillStyle = a.color
      lines.forEach((line, i) => {
        const y = rect.y + i * px * LINE_HEIGHT + px * 0.1
        ctx.strokeText(line, rect.x, y)
        ctx.fillText(line, rect.x, y)
      })
      ctx.restore()
      continue
    }
    ctx.setTransform(...toView)
    const width = strokeWidth(a.size, unit)
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = a.color
    ctx.fillStyle = a.color
    ctx.beginPath()
    switch (a.kind) {
      case 'arrow': {
        const head = arrowHead(a.from, a.to, width)
        const back = { x: (head[1]!.x + head[2]!.x) / 2, y: (head[1]!.y + head[2]!.y) / 2 }
        ctx.moveTo(a.from.x, a.from.y)
        ctx.lineTo(back.x, back.y)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(head[0]!.x, head[0]!.y)
        ctx.lineTo(head[1]!.x, head[1]!.y)
        ctx.lineTo(head[2]!.x, head[2]!.y)
        ctx.closePath()
        ctx.fill()
        break
      }
      case 'rect':
        ctx.strokeRect(
          Math.min(a.a.x, a.b.x),
          Math.min(a.a.y, a.b.y),
          Math.abs(a.b.x - a.a.x),
          Math.abs(a.b.y - a.a.y),
        )
        break
      case 'ellipse':
        ctx.ellipse(
          (a.a.x + a.b.x) / 2,
          (a.a.y + a.b.y) / 2,
          Math.abs(a.b.x - a.a.x) / 2,
          Math.abs(a.b.y - a.a.y) / 2,
          0,
          0,
          Math.PI * 2,
        )
        ctx.stroke()
        break
      case 'pen': {
        const [first, ...rest] = a.points
        if (!first) break
        ctx.moveTo(first.x, first.y)
        // A single tap still leaves a dot.
        if (rest.length === 0) ctx.lineTo(first.x + 0.01, first.y)
        for (const p of rest) ctx.lineTo(p.x, p.y)
        ctx.stroke()
        break
      }
    }
    ctx.restore()
  }
}

/** Tiles the Watermark over a view of the given size, turned 30° up. */
export function drawWatermark(ctx: Context, watermark: Watermark, view: Size) {
  const text = watermark.text.trim()
  if (!text) return
  const px = Math.max(view.width, view.height) * WATERMARK[watermark.size]
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.font = font(px)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.globalAlpha = watermark.opacity / 100
  ctx.fillStyle = watermark.color
  const step = { x: ctx.measureText(text).width + px * 3, y: px * 4 }
  ctx.translate(view.width / 2, view.height / 2)
  ctx.rotate(-Math.PI / 6)
  const reach = Math.hypot(view.width, view.height) / 2 + step.x
  for (let y = -reach, row = 0; y <= reach; y += step.y, row++) {
    // Every other row shifts by half a step, so the text doesn't line up in columns.
    const shift = row % 2 ? step.x / 2 : 0
    for (let x = -reach + shift; x <= reach; x += step.x) ctx.fillText(text, x, y)
  }
  ctx.restore()
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length2 = dx * dx + dy * dy
  const t =
    length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

const boxOf = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
})

const inside = (p: Point, r: Rect, margin = 0) =>
  p.x >= r.x - margin &&
  p.y >= r.y - margin &&
  p.x <= r.x + r.width + margin &&
  p.y <= r.y + r.height + margin

/**
 * Whether a point in the view (in view pixels) touches an Annotation; slop is how far off it may be.
 */
export function hitsAnnotation(
  a: Annotation,
  p: Point,
  toView: Matrix,
  unit: number,
  slop: number,
  ctx: Context,
): boolean {
  if (a.kind === 'text') return inside(p, textBox(a, toView, unit, ctx).rect, slop)
  const scale = scaleOf(toView)
  const near = strokeWidth(a.size, unit) * scale * 0.5 + slop
  const view = (q: Point) => apply(toView, q)
  switch (a.kind) {
    case 'arrow':
      return distanceToSegment(p, view(a.from), view(a.to)) <= near
    case 'pen': {
      const points = a.points.map(view)
      if (points.length === 1) return Math.hypot(p.x - points[0]!.x, p.y - points[0]!.y) <= near
      return points.some((q, i) => i > 0 && distanceToSegment(p, points[i - 1]!, q) <= near)
    }
    case 'rect':
      return inside(apply(invert(toView), p), boxOf(a.a, a.b), near / scale)
    case 'ellipse': {
      const s = apply(invert(toView), p)
      const box = boxOf(a.a, a.b)
      const margin = near / scale
      const rx = box.width / 2 + margin
      const ry = box.height / 2 + margin
      const dx = s.x - (box.x + box.width / 2)
      const dy = s.y - (box.y + box.height / 2)
      return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1
    }
  }
}

export function hitsRedaction(r: Redaction, p: Point, toView: Matrix, slop: number): boolean {
  return inside(apply(invert(toView), p), boxOf(r.a, r.b), slop / scaleOf(toView))
}

/** The upright box around an Annotation in the view, for its selection outline. */
export function annotationBounds(a: Annotation, toView: Matrix, unit: number, ctx: Context): Rect {
  if (a.kind === 'text') return textBox(a, toView, unit, ctx).rect
  const points =
    a.kind === 'arrow'
      ? [a.from, a.to]
      : a.kind === 'pen'
        ? a.points
        : [a.a, { x: a.b.x, y: a.a.y }, a.b, { x: a.a.x, y: a.b.y }]
  const half = (strokeWidth(a.size, unit) * scaleOf(toView)) / 2
  return pad(boundsOf(points.map((q) => apply(toView, q))), half)
}

export function redactionBounds(r: Redaction, toView: Matrix): Rect {
  return boundsOf(
    [r.a, { x: r.b.x, y: r.a.y }, r.b, { x: r.a.x, y: r.b.y }].map((q) => apply(toView, q)),
  )
}

function boundsOf(points: Point[]): Rect {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

const pad = (r: Rect, by: number): Rect => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + by * 2,
  height: r.height + by * 2,
})

const shift = (p: Point, d: Point): Point => ({ x: p.x + d.x, y: p.y + d.y })

/** An Annotation moved by d source pixels. */
export function moveAnnotation(a: Annotation, d: Point): Annotation {
  switch (a.kind) {
    case 'text':
      return { ...a, at: shift(a.at, d) }
    case 'arrow':
      return { ...a, from: shift(a.from, d), to: shift(a.to, d) }
    case 'pen':
      return { ...a, points: a.points.map((p) => shift(p, d)) }
    default:
      return { ...a, a: shift(a.a, d), b: shift(a.b, d) }
  }
}

export const moveRedaction = (r: Redaction, d: Point): Redaction => ({
  ...r,
  a: shift(r.a, d),
  b: shift(r.b, d),
})

/** Fewer points for a pen stroke: drops each point closer than minimum to the last one kept. */
export function thin(points: Point[], minimum: number): Point[] {
  const kept: Point[] = []
  for (const p of points) {
    const last = kept.at(-1)
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= minimum) kept.push(p)
  }
  const end = points.at(-1)
  if (end && kept.at(-1) !== end && kept.length > 0) kept.push(end)
  return kept
}
