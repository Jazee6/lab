import { type RefObject, useEffect, useRef } from 'react'

import { m } from '@/paraglide/messages.js'

import { colorVar, displayName } from './identity'
import { extendTrail, TRAIL_MS, type TrailPoint } from './protocol'
import type { Peer } from './session'

const ARROW: [number, number][] = [
  [0, 0],
  [0, 17],
  [4.8, 12.6],
  [11.5, 12.3],
]

const clamp = (n: number) => Math.min(1, Math.max(0, n))

function position(e: React.PointerEvent) {
  const rect = e.currentTarget.getBoundingClientRect()
  return {
    x: clamp((e.clientX - rect.left) / rect.width),
    y: clamp((e.clientY - rect.top) / rect.height),
  }
}

/**
 * The shared canvas. Drawing reads the peers map on every animation frame instead of going
 * through React state, so 30 Hz updates from many Participants never re-render the page.
 */
export function Stage({
  self,
  peersRef,
  onMove,
}: {
  self: { color: number; animal: number }
  peersRef: RefObject<Map<string, Peer>>
  onMove: (x: number | null, y: number | null) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ownTrail = useRef<TrailPoint[]>([])

  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const stage = stageRef.current
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!stage || !canvas || !ctx) return
      const dpr = window.devicePixelRatio || 1
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const styles = getComputedStyle(stage)
      const color = (i: number) => styles.getPropertyValue(colorVar(i)).trim()
      const ink = styles.getPropertyValue('--cursor-foreground').trim()
      const outline = styles.getPropertyValue('--background').trim()
      const now = performance.now()

      drawTrail(ctx, ownTrail.current, color(self.color), w, h, now)
      for (const peer of peersRef.current.values()) {
        const { state } = peer
        drawTrail(ctx, peer.trail, color(state.color), w, h, now)
        if (state.x === null || state.y === null) continue
        drawCursor(ctx, state.x * w, state.y * h, color(state.color), outline)
        drawLabel(
          ctx,
          displayName(state.color, state.animal),
          state.x * w + 12,
          state.y * h + 18,
          color(state.color),
          ink,
          styles.fontFamily,
        )
      }
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [peersRef, self.color])

  const move = (x: number | null, y: number | null) => {
    ownTrail.current = extendTrail(
      ownTrail.current,
      { color: self.color, animal: self.animal, x, y },
      performance.now(),
    )
    onMove(x, y)
  }

  const leave = () => move(null, null)

  return (
    <div
      ref={stageRef}
      className="bg-card relative aspect-[4/3] w-full touch-none overflow-hidden rounded-xl border select-none"
    >
      <canvas
        ref={canvasRef}
        aria-label={m.cursors__stage_label()}
        className="absolute inset-0 size-full cursor-crosshair"
        onPointerMove={(e) => {
          const { x, y } = position(e)
          move(x, y)
        }}
        onPointerDown={(e) => {
          const { x, y } = position(e)
          move(x, y)
        }}
        onPointerUp={(e) => {
          // A finger lifted means the cursor is gone; a mouse stays where it is.
          if (e.pointerType !== 'mouse') leave()
        }}
        onPointerLeave={leave}
        onPointerCancel={leave}
      />
    </div>
  )
}

function drawTrail(
  ctx: CanvasRenderingContext2D,
  trail: TrailPoint[],
  color: string,
  w: number,
  h: number,
  now: number,
) {
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  for (let i = 1; i < trail.length; i++) {
    const prev = trail[i - 1]
    const point = trail[i]
    if (!prev || !point || prev.gap) continue
    const alpha = 1 - (now - point.at) / TRAIL_MS
    if (alpha <= 0) continue
    ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.moveTo(prev.x * w, prev.y * h)
    ctx.lineTo(point.x * w, point.y * h)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

function drawCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  outline: string,
) {
  ctx.beginPath()
  for (const [i, [dx, dy]] of ARROW.entries()) {
    if (i === 0) ctx.moveTo(x + dx, y + dy)
    else ctx.lineTo(x + dx, y + dy)
  }
  ctx.closePath()
  ctx.fillStyle = color
  ctx.strokeStyle = outline
  ctx.lineWidth = 1.5
  ctx.fill()
  ctx.stroke()
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  ink: string,
  fontFamily: string,
) {
  ctx.font = `500 12px ${fontFamily}`
  const width = ctx.measureText(text).width + 12
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, width, 20, 6)
  ctx.fill()
  ctx.fillStyle = ink
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + 6, y + 10.5)
}
