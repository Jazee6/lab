import { expect, test } from 'bun:test'

import { flaskTable, iconTable, type Stroke } from './shapes'

const line = (x0: number, y0: number, x1: number, y1: number): Stroke => {
  const length = Math.hypot(x1 - x0, y1 - y0)
  return {
    length,
    at: (d) => ({ x: x0 + ((x1 - x0) * d) / length, y: y0 + ((y1 - y0) * d) / length }),
  }
}

const rows = (table: Float32Array) =>
  Array.from({ length: table.length / 4 }, (_, i) => [...table.subarray(i * 4, i * 4 + 4)])

test('strokes are centred, y up, and share the table by length', () => {
  const table = rows(iconTable([line(0, 12, 20, 12), line(12, 2, 12, 12)], 1000))
  const body = table.filter((row) => row[3] === 0)
  const horizontal = body.filter((row) => Math.abs(row[2]!) < 0.01)
  expect(horizontal.length / body.length).toBeCloseTo(2 / 3, 1)
  expect(Math.min(...horizontal.map((row) => row[0]!))).toBeCloseTo(-12, 0)
  // The second stroke runs from the top of the box to its centre.
  const vertical = body.filter((row) => Math.abs(row[2]!) > 1)
  expect(Math.max(...vertical.map((row) => row[1]!))).toBeCloseTo(10, 0)
})

test('open strokes get caps pointing outwards at both ends', () => {
  const caps = rows(iconTable([line(4, 12, 8, 12)], 500)).filter((row) => row[3] === 1)
  const start = caps.filter((row) => row[0] === -8)
  const end = caps.filter((row) => row[0] === -4)
  expect(start.length).toBeGreaterThan(0)
  expect(end.length).toBeGreaterThan(0)
  expect(Math.cos(start[0]![2]!)).toBeCloseTo(-1)
  expect(Math.cos(end[0]![2]!)).toBeCloseTo(1)
})

test('closed strokes get no caps', () => {
  const circle: Stroke = {
    length: 2 * Math.PI * 5,
    at: (d) => ({ x: 12 + 5 * Math.cos(d / 5), y: 12 + 5 * Math.sin(d / 5) }),
  }
  expect(rows(iconTable([circle])).every((row) => row[3] === 0)).toBe(true)
})

test('a tiny circle becomes a dot at its centre', () => {
  const circle: Stroke = {
    length: Math.PI,
    at: (d) => ({ x: 16 + 0.5 * Math.cos(d * 2), y: 12 + 0.5 * Math.sin(d * 2) }),
  }
  for (const [x, y, , cap] of rows(iconTable([circle], 100))) {
    expect(x).toBeCloseTo(4, 2)
    expect(y).toBeCloseTo(0, 2)
    expect(cap).toBe(1)
  }
})

test('the glass stays inside the icon box with unit normals', () => {
  for (const [r, y, out, up] of rows(flaskTable())) {
    expect(r).toBeGreaterThanOrEqual(0)
    expect(r).toBeLessThanOrEqual(8)
    expect(Math.abs(y!)).toBeLessThanOrEqual(10.2)
    expect(Math.hypot(out!, up!)).toBeCloseTo(1)
  }
})
