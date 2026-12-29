import { MinusIcon, PlusIcon, ScanIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'

import {
  annotationBounds,
  drawAnnotations,
  drawWatermark,
  hitsAnnotation,
  hitsRedaction,
  moveAnnotation,
  moveRedaction,
  redactionBounds,
  thin,
  unitOf,
} from './annotations'
import type {
  Annotation,
  AnnotationKind,
  Color,
  Edit,
  Redaction,
  Selection,
  StrokeSize,
} from './edit'
import {
  apply,
  compose,
  cropOf,
  dragCrop,
  frameSize,
  type Handle,
  IDENTITY,
  invert,
  type Matrix,
  orientMatrix,
  outputMatrix,
  outputSize,
  pictureBounds,
  type Point,
  type Rect,
  scale,
  type Size,
  straightenMatrix,
  translate,
} from './geometry'
import type { Renderer } from './renderer'
import type { Editor, Picture } from './use-editor'

export type Mode = 'crop' | 'adjust' | 'markup'
export type Tool = 'select' | AnnotationKind | 'redact'
export type Style = { color: Color; size: StrokeSize; redaction: Redaction['style'] }

/** The preview never renders more than this many pixels along its longer edge. */
const PREVIEW_MAX = 4096
const ZOOM_STEP = 1.25
const ZOOM_LIMITS = { min: 0.05, max: 32 }
/** How far off a tap may land and still pick something, in screen pixels. */
const SLOP = 8
/** Drawn shapes smaller than this many screen pixels count as a stray tap and are dropped. */
const TINY = 4

let measurer: OffscreenCanvasRenderingContext2D | null | undefined
/** A 2D context for measuring text, outside any canvas on the page. */
function measuring(): OffscreenCanvasRenderingContext2D {
  measurer ??= new OffscreenCanvas(1, 1).getContext('2d')
  if (!measurer) throw new Error('No 2D context')
  return measurer
}

/** What part of the picture the canvas shows, and how source pixels land on it. */
function regionOf(edit: Edit, picture: Picture, mode: Mode, comparing: boolean) {
  const size = picture.size
  const g = edit.geometry
  let toRegion: Matrix
  let region: Size
  let bounds: Rect | null = null
  if (comparing) {
    toRegion = IDENTITY
    region = size
  } else if (mode === 'crop') {
    bounds = pictureBounds(g, size)
    toRegion = compose(
      compose(orientMatrix(size, g), straightenMatrix(frameSize(size, g.turns), g.angle)),
      translate(-bounds.x, -bounds.y),
    )
    region = { width: bounds.width, height: bounds.height }
  } else {
    toRegion = outputMatrix(g, size)
    region = outputSize(g, size)
  }
  const k = Math.min(1, PREVIEW_MAX / Math.max(region.width, region.height))
  const canvas = {
    width: Math.max(1, Math.round(region.width * k)),
    height: Math.max(1, Math.round(region.height * k)),
  }
  const ratio = canvas.width / region.width
  return { toCanvas: compose(toRegion, scale(ratio)), canvas, ratio, bounds }
}

type Gesture =
  | { kind: 'pan'; start: Point; pan: Point }
  | { kind: 'pinch'; distance: number; centre: Point; zoom: number; pan: Point }
  | { kind: 'crop'; handle: Handle; start: Point; rect: Rect }
  | { kind: 'move'; selection: Selection; last: Point; key: string }
  | { kind: 'draw'; id: string; key: string; type: 'annotation' | 'redaction'; start: Point }

const HANDLES: Exclude<Handle, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const CURSOR: Record<Exclude<Handle, 'move'>, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
}

function handlePoint(r: Rect, h: Exclude<Handle, 'move'>): Point {
  const x = h.includes('w') ? r.x : h.includes('e') ? r.x + r.width : r.x + r.width / 2
  const y = h.includes('n') ? r.y : h.includes('s') ? r.y + r.height : r.y + r.height / 2
  return { x, y }
}

export function Viewport({
  editor,
  renderer,
  picture,
  mode,
  tool,
  style,
  selection,
  onSelect,
  onTextCreated,
  comparing,
}: {
  editor: Editor
  renderer: Renderer
  picture: Picture
  mode: Mode
  tool: Tool
  style: Style
  selection: Selection | null
  onSelect: (selection: Selection | null) => void
  onTextCreated: () => void
  comparing: boolean
}) {
  const { edit } = editor
  const containerRef = useRef<HTMLDivElement>(null)
  const gpuRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState<Size>({ width: 0, height: 0 })
  const [view, setView] = useState<{ zoom: number | null; pan: Point }>({
    zoom: null,
    pan: { x: 0, y: 0 },
  })
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)

  const { toCanvas, canvas, ratio, bounds } = regionOf(edit, picture, mode, comparing)
  const unit = unitOf(picture.size)
  const fit =
    box.width > 0 ? Math.min(box.width / canvas.width, box.height / canvas.height) * 0.94 : 1
  const zoom = view.zoom ?? fit
  const width = canvas.width * zoom
  const height = canvas.height * zoom
  const left = (box.width - width) / 2 + view.pan.x
  const top = (box.height - height) / 2 + view.pan.y

  // Back to fitting whenever what's shown changes shape (another tab, a turn, comparing).
  const shape = `${mode}:${comparing}:${canvas.width}x${canvas.height}`
  const [shownShape, setShownShape] = useState(shape)
  if (shape !== shownShape) {
    setShownShape(shape)
    setView({ zoom: null, pan: { x: 0, y: 0 } })
  }

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // The GPU canvas: sized to the preview, configured for the picture's colour space.
  const configured = useRef<{ canvas: HTMLCanvasElement; space: string } | null>(null)
  const output = outputSize(edit.geometry, picture.size)
  useEffect(() => {
    const element = gpuRef.current
    if (!element) return
    const frame = requestAnimationFrame(() => {
      if (element.width !== canvas.width) element.width = canvas.width
      if (element.height !== canvas.height) element.height = canvas.height
      const context = element.getContext('webgpu') as GPUCanvasContext | null
      if (!context) return
      if (configured.current?.canvas !== element || configured.current.space !== picture.space) {
        renderer.configure(context, picture.space)
        configured.current = { canvas: element, space: picture.space }
      }
      renderer.drawToCanvas(context, {
        toSource: invert(toCanvas),
        size: canvas,
        adjustments: edit.adjustments,
        redactions: edit.redactions,
        unit,
        reference: Math.max(output.width, output.height) * ratio,
        original: comparing,
      })
    })
    return () => cancelAnimationFrame(frame)
  })

  // Annotations and the Watermark, drawn with the same code as the export.
  useEffect(() => {
    const element = overlayRef.current
    if (!element) return
    if (element.width !== canvas.width) element.width = canvas.width
    if (element.height !== canvas.height) element.height = canvas.height
    const ctx = element.getContext('2d', {
      colorSpace: picture.space === 'p3' ? 'display-p3' : 'srgb',
    })
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, element.width, element.height)
    if (comparing) return
    drawAnnotations(ctx, edit.annotations, toCanvas, unit)
    if (edit.watermark && mode !== 'crop') drawWatermark(ctx, edit.watermark, canvas)
  })

  const toCanvasPoint = (clientX: number, clientY: number): Point => {
    const rect = containerRef.current!.getBoundingClientRect()
    return { x: (clientX - rect.left - left) / zoom, y: (clientY - rect.top - top) / zoom }
  }
  const toSourcePoint = (p: Point) => apply(invert(toCanvas), p)
  /** The crop in canvas pixels, while cropping. */
  const cropRect = (): Rect | null => {
    if (!bounds) return null
    const c = cropOf(edit.geometry, picture.size)
    return {
      x: (c.x - bounds.x) * ratio,
      y: (c.y - bounds.y) * ratio,
      width: c.width * ratio,
      height: c.height * ratio,
    }
  }

  const zoomAround = (next: number, clientX: number, clientY: number) => {
    const z = Math.min(ZOOM_LIMITS.max, Math.max(ZOOM_LIMITS.min, next))
    const rect = containerRef.current!.getBoundingClientRect()
    const anchor = toCanvasPoint(clientX, clientY)
    const newLeft = clientX - rect.left - anchor.x * z
    const newTop = clientY - rect.top - anchor.y * z
    setView({
      zoom: z,
      pan: {
        x: newLeft - (box.width - canvas.width * z) / 2,
        y: newTop - (box.height - canvas.height * z) / 2,
      },
    })
  }

  const onWheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault()
    if (e.ctrlKey || e.metaKey) zoomAround(zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY)
    else
      setView((v) => ({
        zoom: v.zoom ?? zoom,
        pan: { x: v.pan.x - e.deltaX, y: v.pan.y - e.deltaY },
      }))
  })
  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const listener = (e: WheelEvent) => onWheel(e)
    element.addEventListener('wheel', listener, { passive: false })
    return () => element.removeEventListener('wheel', listener)
  }, [])

  const updateAnnotation = (id: string, next: (a: Annotation) => Annotation, key: string) =>
    editor.update(
      (e) => ({ ...e, annotations: e.annotations.map((a) => (a.id === id ? next(a) : a)) }),
      key,
    )
  const updateRedaction = (id: string, next: (r: Redaction) => Redaction, key: string) =>
    editor.update(
      (e) => ({ ...e, redactions: e.redactions.map((r) => (r.id === id ? next(r) : r)) }),
      key,
    )

  /** The topmost thing under a canvas point: Annotations above Redactions, later above earlier. */
  const pick = (p: Point): Selection | null => {
    const slop = SLOP / zoom
    const ctx = measuring()
    for (const a of edit.annotations.toReversed()) {
      if (hitsAnnotation(a, p, toCanvas, unit, slop, ctx)) return { type: 'annotation', id: a.id }
    }
    for (const r of edit.redactions.toReversed()) {
      if (hitsRedaction(r, p, toCanvas, slop)) return { type: 'redaction', id: r.id }
    }
    return null
  }

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return
    gesture.current = {
      kind: 'pinch',
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      zoom,
      pan: view.pan,
    }
  }

  const finish = () => {
    const g = gesture.current
    gesture.current = null
    if (!g) return
    if (g.kind === 'draw') {
      const item =
        g.type === 'annotation'
          ? edit.annotations.find((a) => a.id === g.id)
          : edit.redactions.find((r) => r.id === g.id)
      if (!item) return
      if (item && 'points' in item) {
        updateAnnotation(
          g.id,
          (a) => (a.kind === 'pen' ? { ...a, points: thin(a.points, unit) } : a),
          g.key,
        )
      } else {
        const [from, to] =
          'from' in item ? [item.from, item.to] : 'a' in item ? [item.a, item.b] : [null, null]
        if (from && to) {
          const a = apply(toCanvas, from)
          const b = apply(toCanvas, to)
          const span = Math.hypot(a.x - b.x, a.y - b.y)
          if (span * zoom < TINY) {
            // A stray tap: take the half-made shape back out of the history too.
            editor.undo()
            onSelect(null)
            return
          }
        }
      }
    }
    editor.seal()
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // An inactive pointer can't be captured; the gesture still works over the picture.
    }
    if (pointers.current.size === 2) {
      finish()
      startPinch()
      return
    }
    if (pointers.current.size > 2) return
    const p = toCanvasPoint(e.clientX, e.clientY)
    const pan = () => {
      gesture.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, pan: view.pan }
    }
    if (e.button === 1 || comparing) return pan()

    if (mode === 'crop') {
      const handle = (e.target as Element)
        .closest('[data-handle]')
        ?.getAttribute('data-handle') as Handle | null
      const crop = cropRect()
      const c = cropOf(edit.geometry, picture.size)
      if (handle) return void (gesture.current = { kind: 'crop', handle, start: p, rect: c })
      if (
        crop &&
        p.x >= crop.x &&
        p.y >= crop.y &&
        p.x <= crop.x + crop.width &&
        p.y <= crop.y + crop.height
      ) {
        return void (gesture.current = { kind: 'crop', handle: 'move', start: p, rect: c })
      }
      return pan()
    }
    if (mode !== 'markup') return pan()

    const source = toSourcePoint(p)
    if (tool === 'select') {
      const hit = pick(p)
      onSelect(hit)
      if (!hit) return pan()
      gesture.current = { kind: 'move', selection: hit, last: source, key: `move:${hit.id}` }
      return
    }
    const id = crypto.randomUUID()
    const key = `draw:${id}`
    if (tool === 'redact') {
      const redaction: Redaction = { id, style: style.redaction, a: source, b: source }
      editor.update((ed) => ({ ...ed, redactions: [...ed.redactions, redaction] }), key)
      onSelect({ type: 'redaction', id })
      gesture.current = { kind: 'draw', id, key, type: 'redaction', start: source }
      return
    }
    const styled = { id, color: style.color, size: style.size }
    let annotation: Annotation
    switch (tool) {
      case 'text':
        annotation = {
          ...styled,
          kind: 'text',
          at: source,
          text: m.image_editor__text_placeholder(),
        }
        break
      case 'arrow':
        annotation = { ...styled, kind: 'arrow', from: source, to: source }
        break
      case 'pen':
        annotation = { ...styled, kind: 'pen', points: [source] }
        break
      default:
        annotation = { ...styled, kind: tool, a: source, b: source }
    }
    editor.update((ed) => ({ ...ed, annotations: [...ed.annotations, annotation] }), key)
    onSelect({ type: 'annotation', id })
    if (tool === 'text') {
      editor.seal()
      onTextCreated()
      return
    }
    gesture.current = { kind: 'draw', id, key, type: 'annotation', start: source }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    switch (g.kind) {
      case 'pan':
        setView({
          zoom,
          pan: { x: g.pan.x + e.clientX - g.start.x, y: g.pan.y + e.clientY - g.start.y },
        })
        break
      case 'pinch': {
        const [a, b] = [...pointers.current.values()]
        if (!a || !b) break
        const z = Math.min(
          ZOOM_LIMITS.max,
          Math.max(ZOOM_LIMITS.min, (g.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / g.distance),
        )
        const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        // The canvas point under the starting centre follows the fingers.
        const startLeft = (box.width - canvas.width * g.zoom) / 2 + g.pan.x
        const startTop = (box.height - canvas.height * g.zoom) / 2 + g.pan.y
        const rect = containerRef.current!.getBoundingClientRect()
        const anchor = {
          x: (g.centre.x - rect.left - startLeft) / g.zoom,
          y: (g.centre.y - rect.top - startTop) / g.zoom,
        }
        setView({
          zoom: z,
          pan: {
            x: centre.x - rect.left - anchor.x * z - (box.width - canvas.width * z) / 2,
            y: centre.y - rect.top - anchor.y * z - (box.height - canvas.height * z) / 2,
          },
        })
        break
      }
      case 'crop': {
        const p = toCanvasPoint(e.clientX, e.clientY)
        const geo = edit.geometry
        const crop = dragCrop(
          g.rect,
          g.handle,
          (p.x - g.start.x) / ratio,
          (p.y - g.start.y) / ratio,
          geo.aspect,
          frameSize(picture.size, geo.turns),
          geo.angle,
        )
        editor.update((ed) => ({ ...ed, geometry: { ...ed.geometry, crop } }), 'crop')
        break
      }
      case 'move': {
        const s = toSourcePoint(toCanvasPoint(e.clientX, e.clientY))
        const d = { x: s.x - g.last.x, y: s.y - g.last.y }
        g.last = s
        if (g.selection.type === 'annotation')
          updateAnnotation(g.selection.id, (a) => moveAnnotation(a, d), g.key)
        else updateRedaction(g.selection.id, (r) => moveRedaction(r, d), g.key)
        break
      }
      case 'draw': {
        const s = toSourcePoint(toCanvasPoint(e.clientX, e.clientY))
        if (g.type === 'redaction') {
          updateRedaction(g.id, (r) => ({ ...r, b: s }), g.key)
          break
        }
        updateAnnotation(
          g.id,
          (a) => {
            switch (a.kind) {
              case 'arrow':
                return { ...a, to: s }
              case 'pen':
                return { ...a, points: [...a.points, s] }
              case 'rect':
              case 'ellipse':
                return { ...a, b: s }
              default:
                return a
            }
          },
          g.key,
        )
        break
      }
    }
  }

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return
    if (gesture.current?.kind === 'pinch') {
      // The finger left behind doesn't start a pan of its own.
      gesture.current = null
      return
    }
    if (pointers.current.size === 0) finish()
  }

  const crop = mode === 'crop' && !comparing ? cropRect() : null
  const ctx = typeof OffscreenCanvas === 'undefined' ? null : measuring()
  const selected: Rect | null =
    !selection || comparing || mode !== 'markup' || !ctx
      ? null
      : selection.type === 'annotation'
        ? (() => {
            const a = edit.annotations.find((x) => x.id === selection.id)
            return a ? annotationBounds(a, toCanvas, unit, ctx) : null
          })()
        : (() => {
            const r = edit.redactions.find((x) => x.id === selection.id)
            return r ? redactionBounds(r, toCanvas) : null
          })()
  const line = 1.5 / zoom
  const handleSize = 14 / zoom
  const cursor = mode === 'markup' && tool !== 'select' && !comparing ? 'crosshair' : 'grab'

  return (
    <div
      ref={containerRef}
      className="bg-muted relative h-[40svh] min-h-56 touch-none overflow-hidden rounded-2xl select-none lg:h-[calc(100dvh-14.5rem)]"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <div className="absolute" style={{ left, top, width, height }}>
        <canvas ref={gpuRef} aria-label={picture.name} className="absolute inset-0 size-full" />
        <canvas ref={overlayRef} aria-hidden className="absolute inset-0 size-full" />
        <svg
          aria-hidden
          className="absolute inset-0 size-full overflow-visible"
          viewBox={`0 0 ${canvas.width} ${canvas.height}`}
          preserveAspectRatio="none"
        >
          {crop && (
            <>
              <path
                className="fill-black/50"
                fillRule="evenodd"
                d={`M0 0H${canvas.width}V${canvas.height}H0Z M${crop.x} ${crop.y}h${crop.width}v${crop.height}h${-crop.width}Z`}
              />
              {[1, 2].map((i) => (
                <g key={i} className="stroke-white/60" strokeWidth={line}>
                  <line
                    x1={crop.x + (crop.width * i) / 3}
                    x2={crop.x + (crop.width * i) / 3}
                    y1={crop.y}
                    y2={crop.y + crop.height}
                  />
                  <line
                    y1={crop.y + (crop.height * i) / 3}
                    y2={crop.y + (crop.height * i) / 3}
                    x1={crop.x}
                    x2={crop.x + crop.width}
                  />
                </g>
              ))}
              <rect
                {...crop}
                className="fill-none stroke-white"
                strokeWidth={line * 1.5}
                style={{ cursor: 'move' }}
              />
              {HANDLES.map((h) => {
                const p = handlePoint(crop, h)
                return (
                  <rect
                    key={h}
                    data-handle={h}
                    x={p.x - handleSize / 2}
                    y={p.y - handleSize / 2}
                    width={handleSize}
                    height={handleSize}
                    rx={handleSize / 4}
                    className="fill-white stroke-black/30"
                    strokeWidth={line}
                    style={{ cursor: CURSOR[h] }}
                  />
                )
              })}
            </>
          )}
          {selected && (
            <rect
              x={selected.x - 4 / zoom}
              y={selected.y - 4 / zoom}
              width={selected.width + 8 / zoom}
              height={selected.height + 8 / zoom}
              className="stroke-primary fill-none"
              strokeWidth={line}
              strokeDasharray={`${4 / zoom} ${3 / zoom}`}
            />
          )}
        </svg>
      </div>
      <ButtonGroup className="absolute right-3 bottom-3" onPointerDown={(e) => e.stopPropagation()}>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={m.image_editor__zoom_out()}
          onClick={() =>
            setView((v) => ({ ...v, zoom: Math.max(ZOOM_LIMITS.min, zoom / ZOOM_STEP) }))
          }
        >
          <MinusIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={m.image_editor__zoom_fit()}
          onClick={() => setView({ zoom: null, pan: { x: 0, y: 0 } })}
        >
          <ScanIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={m.image_editor__zoom_in()}
          onClick={() =>
            setView((v) => ({ ...v, zoom: Math.min(ZOOM_LIMITS.max, zoom * ZOOM_STEP) }))
          }
        >
          <PlusIcon />
        </Button>
      </ButtonGroup>
    </div>
  )
}
