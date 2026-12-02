import { describe, expect, test } from 'bun:test'

import { canvasKeyFromInput, newCanvasKey, openCanvas, openFrame, sealFrame } from './crypto'

const encoder = new TextEncoder()

describe('canvas keys', () => {
  test('a new key parses back from a bare key or a link', () => {
    const key = newCanvasKey()
    expect(canvasKeyFromInput(key)).toBe(key)
    expect(canvasKeyFromInput(` https://lab.vuiki.com/p/cursors#${key} `)).toBe(key)
    expect(canvasKeyFromInput('nope')).toBeNull()
  })

  test('the Canvas ID is stable per key and differs between keys', async () => {
    const key = newCanvasKey()
    const [a, b, c] = await Promise.all([
      openCanvas(key),
      openCanvas(key),
      openCanvas(newCanvasKey()),
    ])
    expect(a.canvasId).toBe(b.canvasId)
    expect(a.canvasId).not.toBe(c.canvasId)
    expect(a.canvasId).not.toContain(key)
  })
})

describe('frames', () => {
  test('round-trip for the same path', async () => {
    const canvas = await openCanvas(newCanvasKey())
    const frame = await sealFrame(canvas, 'cursors/x/a', encoder.encode('hi'))
    const plain = await openFrame(canvas, 'cursors/x/a', frame)
    expect(new TextDecoder().decode(plain ?? new Uint8Array())).toBe('hi')
  })

  test('refuses another path, another Canvas or a tampered frame', async () => {
    const canvas = await openCanvas(newCanvasKey())
    const other = await openCanvas(newCanvasKey())
    const frame = await sealFrame(canvas, 'cursors/x/a', encoder.encode('hi'))
    expect(await openFrame(canvas, 'cursors/x/b', frame)).toBeNull()
    expect(await openFrame(other, 'cursors/x/a', frame)).toBeNull()
    const tampered = frame.slice()
    const last = tampered.length - 1
    tampered[last] = (tampered[last] ?? 0) ^ 1
    expect(await openFrame(canvas, 'cursors/x/a', tampered)).toBeNull()
    expect(await openFrame(canvas, 'cursors/x/a', new Uint8Array(4))).toBeNull()
  })
})
