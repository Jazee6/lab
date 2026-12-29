import { describe, expect, test } from 'bun:test'

import { createAutopilot } from './autopilot'
import { Canyon, CELL, difficulty, LANDMARK } from './canyon'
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
    const average = (from: number) => {
      let sum = 0
      for (let i = 0; i < 40; i++) {
        canyon.locate(from + i * 20)
        sum += canyon.width
      }
      return sum / 40
    }
    expect(average(9000)).toBeLessThan(average(0) * 0.75)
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
