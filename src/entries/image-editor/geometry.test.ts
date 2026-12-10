import { describe, expect, test } from 'bun:test'

import {
  apply,
  compose,
  cropOf,
  dragCrop,
  fits,
  flipHorizontal,
  IDENTITY_GEOMETRY,
  invert,
  largestCrop,
  outputMatrix,
  outputSize,
  rotateClockwise,
  straighten,
} from './geometry'

const source = { width: 400, height: 200 }
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6)
  expect(a.y).toBeCloseTo(b.y, 6)
}

describe('matrices', () => {
  test('then applies the first map first, and invert undoes a map', () => {
    const m = compose([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 10, 0])
    close(apply(m, { x: 1, y: 1 }), { x: 12, y: 2 })
    close(apply(invert(m), apply(m, { x: 3, y: 7 })), { x: 3, y: 7 })
  })
})

describe('orientation', () => {
  test('a quarter turn puts the top-left corner top-right, and swaps the size', () => {
    const g = rotateClockwise(IDENTITY_GEOMETRY, source)
    expect(outputSize(g, source)).toEqual({ width: 200, height: 400 })
    close(apply(outputMatrix(g, source), { x: 0, y: 0 }), { x: 200, y: 0 })
  })

  test('mirroring what is seen after a turn mirrors the view, not the source', () => {
    const turned = rotateClockwise(IDENTITY_GEOMETRY, source)
    const g = flipHorizontal(turned, source)
    // The source's top-left corner was seen top-right; mirrored, it's seen top-left.
    close(apply(outputMatrix(g, source), { x: 0, y: 0 }), { x: 0, y: 0 })
    // Mirroring twice gives back what was there.
    expect(flipHorizontal(g, source)).toEqual(turned)
  })

  test('a chosen crop turns and mirrors with the picture', () => {
    const g = { ...IDENTITY_GEOMETRY, crop: { x: 0, y: 0, width: 100, height: 50 } }
    expect(rotateClockwise(g, source).crop).toEqual({ x: 150, y: 0, width: 50, height: 100 })
    expect(flipHorizontal(g, source).crop).toEqual({ x: 300, y: 0, width: 100, height: 50 })
  })
})

describe('straightening', () => {
  test('the automatic crop is the largest of the same shape that stays on the picture', () => {
    const frame = source
    const crop = largestCrop(frame, 10, null)
    expect(crop.width / crop.height).toBeCloseTo(2, 6)
    expect(fits(crop, frame, 10)).toBe(true)
    const larger = {
      ...crop,
      x: crop.x - 1,
      width: crop.width + 2,
      y: crop.y - 0.5,
      height: crop.height + 1,
    }
    expect(fits(larger, frame, 10)).toBe(false)
    expect(largestCrop(frame, 0, null)).toEqual({ x: 0, y: 0, width: 400, height: 200 })
  })

  test('a chosen crop is pulled back onto the picture', () => {
    const g = { ...IDENTITY_GEOMETRY, crop: { x: 0, y: 0, width: 200, height: 100 } }
    const next = straighten(g, source, 20)
    expect(fits(next.crop!, source, 20)).toBe(true)
    expect(straighten(g, source, 90).angle).toBe(45)
  })

  test('mirroring negates the angle', () => {
    expect(flipHorizontal({ ...IDENTITY_GEOMETRY, angle: 5 }, source).angle).toBe(-5)
  })
})

describe('dragCrop', () => {
  const full = cropOf(IDENTITY_GEOMETRY, source)

  test('moving stops at the edge of the picture', () => {
    const half = { x: 0, y: 0, width: 200, height: 100 }
    const moved = dragCrop(half, 'move', 500, 30, null, source, 0)
    expect(moved.x).toBeCloseTo(200, 2)
    expect(moved.y).toBeCloseTo(30, 6)
  })

  test('a corner keeps the aspect, an edge grows around the middle', () => {
    const corner = dragCrop(full, 'se', -200, -10, 2, source, 0)
    expect(corner.width / corner.height).toBeCloseTo(2, 6)
    expect(corner.x).toBe(0)
    const start = { x: 100, y: 50, width: 200, height: 100 }
    const edge = dragCrop(start, 'e', 40, 0, 2, source, 0)
    expect(edge).toEqual({ x: 100, y: 40, width: 240, height: 120 })
  })

  test('never shrinks below the minimum size', () => {
    const r = dragCrop(full, 'w', 1000, 0, null, source, 0)
    expect(r.width).toBe(16)
  })
})
