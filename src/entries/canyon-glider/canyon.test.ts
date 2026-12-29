import { describe, expect, test } from 'bun:test'

import { createAutopilot } from './autopilot'
import { Canyon, CELL, difficulty, LANDMARK, STRETCH, VAULT } from './canyon'
import { step, takeOff, TICKS_PER_SECOND } from './flight'

describe('Canyon', () => {
  test('a seed always gives the same Canyon, whatever order it is read in', () => {
    const forwards = new Canyon('2026-12-29')
    const backwards = new Canyon('2026-12-29')
    const spots = Array.from({ length: 200 }, (_, i) => i * 31)
    const there = spots.map((z) => forwards.distance(3, 20, z))
    const back = spots.toReversed().map((z) => backwards.distance(3, 20, z))
    expect(back.toReversed()).toEqual(there)
  })

  test('different seeds give different Canyons', () => {
    const a = new Canyon('2026-12-29')
    const b = new Canyon('2026-12-30')
    a.locate(900)
    b.locate(900)
    expect(a.x).not.toBe(b.x)
  })

  test('the start is open and free of Landmarks', () => {
    for (let i = 0; i < 50; i++) {
      const canyon = new Canyon(`start-${i}`)
      expect(canyon.landmark(0).kind).toBe(LANDMARK.none)
      expect(canyon.landmark(1).kind).toBe(LANDMARK.none)
      const { x, h, z } = takeOff(canyon)
      expect(canyon.distance(x, h, z)).toBeGreaterThan(10)
    }
  })

  test('gets narrower and harder', () => {
    expect(difficulty(0)).toBe(0)
    const canyon = new Canyon('narrow')
    const average = (from: number, kind: number) => {
      const widths: number[] = []
      for (let z = from; z < from + 8000; z += 20) {
        if (canyon.stretch(Math.floor(z / CELL)).kind !== kind) continue
        canyon.locate(z)
        widths.push(canyon.width)
      }
      return widths.reduce((sum, width) => sum + width, 0) / widths.length
    }
    for (const kind of [STRETCH.open, STRETCH.slot, STRETCH.cave]) {
      expect(average(20_000, kind)).toBeLessThan(average(0, kind) * 0.92)
    }
  })

  test('opens wide, then a slot, then falls', () => {
    for (let i = 0; i < 20; i++) {
      const canyon = new Canyon(`opening-${i}`)
      const kinds = new Set<number>()
      for (let cell = 0; cell < 9; cell++) kinds.add(canyon.stretch(cell).kind)
      expect([...kinds]).toEqual([STRETCH.open, STRETCH.slot, STRETCH.falls])
    }
  })

  test('Stretches cover every cell, whatever order they are asked for', () => {
    const forwards = new Canyon('cells')
    const backwards = new Canyon('cells')
    backwards.stretch(300)
    for (let cell = 0; cell < 300; cell++) {
      const stretch = forwards.stretch(cell)
      expect(cell).toBeGreaterThanOrEqual(stretch.first)
      expect(cell).toBeLessThanOrEqual(stretch.last)
      expect(backwards.stretch(cell)).toEqual(stretch)
    }
  })

  test('caves are roofed but leave room underneath', () => {
    let caves = 0
    for (let i = 0; i < 10; i++) {
      const canyon = new Canyon(`cave-${i}`)
      for (let cell = 0; cell < 80; cell++) {
        const cave = canyon.stretch(cell)
        if (cave.kind !== STRETCH.cave || cave.first !== cell) continue
        caves++
        const middle = (cave.from + cave.to) / 2
        canyon.locate(middle)
        const { x, width } = canyon
        expect(canyon.distance(x, cave.roof + 6, middle)).toBeLessThan(0)
        expect(cave.roof - width * width * VAULT).toBeGreaterThan(20)
      }
    }
    expect(caves).toBeGreaterThan(20)
  })

  test('the way through a gate is clear', () => {
    let gates = 0
    for (let i = 0; i < 20; i++) {
      const canyon = new Canyon(`gate-${i}`)
      for (let cell = 2; cell < 80; cell++) {
        const mark = canyon.landmark(cell)
        if (mark.kind !== LANDMARK.gate) continue
        gates++
        expect(Math.floor(mark.z / CELL)).toBe(cell)
        for (let dz = -mark.depth; dz <= mark.depth; dz++) {
          canyon.locate(mark.z + dz)
          const x = canyon.x + mark.offset
          expect(canyon.distance(x, mark.height, mark.z + dz)).toBeGreaterThan(3.2)
        }
      }
    }
    expect(gates).toBeGreaterThan(100)
  })

  test('the autopilot gets a minute into nearly every Daily Canyon', () => {
    let through = 0
    const days = 40
    for (let i = 0; i < days; i++) {
      const day = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)
      const canyon = new Canyon(day)
      const autopilot = createAutopilot(canyon)
      const flight = takeOff(canyon)
      while (!flight.crashed && flight.tick < 60 * TICKS_PER_SECOND) {
        step(flight, canyon, ...autopilot(flight))
      }
      if (!flight.crashed) through++
    }
    expect(through).toBeGreaterThanOrEqual(days * 0.9)
  }, 60_000)
})
