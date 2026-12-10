import { describe, expect, test } from 'bun:test'

import {
  annotationBounds,
  hitsAnnotation,
  hitsRedaction,
  moveAnnotation,
  thin,
  unitOf,
} from './annotations'
import type { Annotation } from './edit'
import { IDENTITY, type Matrix } from './geometry'

/** Enough of a 2D context for measuring: every character is half the font size wide. */
class MeasuringContext {
  font = ''
  measureText(text: string) {
    const px = Number(/(\d+(\.\d+)?)px/.exec(this.font)?.[1] ?? 0)
    return { width: text.length * px * 0.5 }
  }
}
const ctx = new MeasuringContext() as unknown as OffscreenCanvasRenderingContext2D

const unit = unitOf({ width: 1000, height: 500 })
const arrow: Annotation = {
  id: 'a',
  kind: 'arrow',
  color: '#ef4444',
  size: 'medium',
  from: { x: 0, y: 0 },
  to: { x: 100, y: 0 },
}

describe('hit testing', () => {
  test('a line is hit within half its width plus the slop', () => {
    expect(hitsAnnotation(arrow, { x: 50, y: 4 }, IDENTITY, unit, 2, ctx)).toBe(true)
    expect(hitsAnnotation(arrow, { x: 50, y: 6 }, IDENTITY, unit, 2, ctx)).toBe(false)
  })

  test('works through the view mapping', () => {
    const half: Matrix = [0.5, 0, 0, 0.5, 10, 10]
    expect(hitsAnnotation(arrow, { x: 35, y: 10 }, half, unit, 1, ctx)).toBe(true)
    const r = { id: 'r', style: 'mosaic' as const, a: { x: 0, y: 0 }, b: { x: 20, y: 20 } }
    expect(hitsRedaction(r, { x: 15, y: 15 }, half, 0)).toBe(true)
    expect(hitsRedaction(r, { x: 25, y: 25 }, half, 0)).toBe(false)
  })

  test('text is hit inside its upright box', () => {
    const text: Annotation = {
      id: 't',
      kind: 'text',
      color: '#ffffff',
      size: 'small',
      at: { x: 100, y: 100 },
      text: 'Hi\nthere',
    }
    const box = annotationBounds(text, IDENTITY, unit, ctx)
    expect(box).toMatchObject({ x: 100, y: 100, width: 60 })
    expect(box.height).toBeCloseTo(57.6, 6)
    expect(hitsAnnotation(text, { x: 150, y: 150 }, IDENTITY, unit, 0, ctx)).toBe(true)
    expect(hitsAnnotation(text, { x: 170, y: 150 }, IDENTITY, unit, 0, ctx)).toBe(false)
  })
})

describe('editing', () => {
  test('moving shifts every point', () => {
    expect(moveAnnotation(arrow, { x: 5, y: -5 })).toMatchObject({
      from: { x: 5, y: -5 },
      to: { x: 105, y: -5 },
    })
  })

  test('thinning keeps the ends of a stroke', () => {
    const points = [0, 1, 2, 3, 10, 11].map((x) => ({ x, y: 0 }))
    expect(thin(points, 5)).toEqual([0, 10, 11].map((x) => ({ x, y: 0 })))
  })
})
