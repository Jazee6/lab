import { describe, expect, test } from 'bun:test'

import {
  decodeState,
  encodeState,
  extendTrail,
  participantIdOf,
  participantPath,
  TRAIL_MS,
} from './protocol'

const encoder = new TextEncoder()

describe('state', () => {
  test('round-trips with and without a position', () => {
    const on = { color: 3, animal: 7, x: 0.25, y: 1 }
    const off = { color: 0, animal: 15, x: null, y: null }
    expect(decodeState(encodeState(on))).toEqual(on)
    expect(decodeState(encodeState(off))).toEqual(off)
  })

  test('rejects anything out of range or malformed', () => {
    for (const bad of ['[8,0]', '[0,16]', '[0,0,1.5,0]', '[0,0,0]', '{}', 'nope', '[0.5,0]']) {
      expect(decodeState(encoder.encode(bad))).toBeNull()
    }
  })
})

describe('paths', () => {
  test('only direct children with a valid Participant ID match', () => {
    const path = participantPath('canvas', 'abcdefghijk')
    expect(participantIdOf('canvas', path)).toBe('abcdefghijk')
    expect(participantIdOf('other', path)).toBeNull()
    expect(participantIdOf('canvas', `${path}/x`)).toBeNull()
    expect(participantIdOf('canvas', 'cursors/canvas/short')).toBeNull()
  })
})

const at = (x: number | null) => ({ color: 0, animal: 0, x, y: x })

describe('trails', () => {
  test('drops points older than a Trail lasts', () => {
    let trail = extendTrail([], at(0.1), 0)
    trail = extendTrail(trail, at(0.2), TRAIL_MS - 1)
    expect(trail).toHaveLength(2)
    trail = extendTrail(trail, at(0.3), TRAIL_MS + 1)
    expect(trail.map((p) => p.x)).toEqual([0.2, 0.3])
  })

  test('a null position ends the stroke once', () => {
    let trail = extendTrail([], at(0.1), 0)
    trail = extendTrail(trail, at(null), 10)
    trail = extendTrail(trail, at(null), 20)
    expect(trail.filter((p) => p.gap)).toHaveLength(1)
    trail = extendTrail(trail, at(0.5), 30)
    expect(trail.at(-2)?.gap).toBe(true)
    expect(trail.at(-1)?.gap).toBeUndefined()
  })
})
