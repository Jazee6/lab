import { expect, test } from 'bun:test'

import { embed, float16ToNumber, HIDDEN, normals } from './sana-math'

test('decodes float16', () => {
  expect(float16ToNumber(0x3c00)).toBe(1)
  expect(float16ToNumber(0xc000)).toBe(-2)
  expect(float16ToNumber(0x3800)).toBe(0.5)
  expect(float16ToNumber(0x0001)).toBe(2 ** -24)
  expect(float16ToNumber(0x7c00)).toBe(Infinity)
})

test('dequantizes a row: low nibble first, minus 8, times its block scale', () => {
  const blocks = HIDDEN / 32
  const table = new Uint8Array((2 * HIDDEN) / 2)
  // Row 1: first byte holds column 0 (low nibble 9 → 1) and column 1 (high nibble 6 → -2).
  table[HIDDEN / 2] = (6 << 4) | 9
  const scales = new Uint16Array(2 * blocks).fill(0x3c00)
  scales[blocks] = 0x4000 // the first block of row 1 scales by 2
  const out = embed([1], table, scales)
  expect(out[0]).toBe(2)
  expect(out[1]).toBe(-4)
  // Every other byte of the row is 0, which is -8 once the offset is taken off.
  expect(out[2]).toBe(-16)
  expect(out[32]).toBe(-8)
})

test('a seed always gives the same noise, with about unit variance', () => {
  const a = normals(42)(10_000)
  expect([...normals(42)(10_000)]).toEqual([...a])
  const mean = a.reduce((s, v) => s + v, 0) / a.length
  const variance = a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length
  expect(Math.abs(mean)).toBeLessThan(0.05)
  expect(Math.abs(variance - 1)).toBeLessThan(0.05)
})
