import { describe, expect, test } from 'bun:test'

import { createAutopilot } from './autopilot'
import { Canyon } from './canyon'
import { CEILING, RANKED_TICKS, STEER, step, takeOff } from './flight'
import { decodeRecording, encodeRecording, MAX_RECORDING_CHARS, replay } from './recording'

/** Flies for a while and keeps the steering, like game.ts does. */
function fly(seed: string, ticks: number) {
  const canyon = new Canyon(seed)
  const autopilot = createAutopilot(canyon)
  const flight = takeOff(canyon)
  const steering: number[] = []
  while (!flight.crashed && flight.tick < ticks) {
    const [x, y] = autopilot(flight)
    steering.push(x, y)
    step(flight, canyon, x, y)
  }
  return { flight, steering: Int8Array.from(steering) }
}

describe('Recording', () => {
  test('survives encoding', () => {
    const steering = Int8Array.from([0, 0, STEER, -STEER, -1, 1])
    expect(decodeRecording(encodeRecording(steering))).toEqual(steering)
  })

  test('keeps the ranked part only', () => {
    const text = encodeRecording(new Int8Array(RANKED_TICKS * 2 + 500))
    expect(text.length).toBe(MAX_RECORDING_CHARS)
    expect(decodeRecording(text)?.length).toBe(RANKED_TICKS * 2)
  })

  test('rejects what no Flight could have produced', () => {
    expect(decodeRecording('')).toBeNull()
    expect(decodeRecording('not base64!')).toBeNull()
    expect(decodeRecording(btoa('abc'))).toBeNull()
    expect(decodeRecording(btoa('\x80\x00'))).toBeNull()
    expect(decodeRecording(btoa('a'.repeat(RANKED_TICKS * 2 + 2)))).toBeNull()
  })

  test('replays to the very same score', () => {
    const { flight, steering } = fly('2027-01-05', 1500)
    const recording = decodeRecording(encodeRecording(steering))!
    expect(replay('2027-01-05', recording)).toEqual({
      score: Math.floor(flight.ranked),
      distance: Math.floor(flight.rankedDistance),
    })
  })

  test('steering past the crash adds nothing', () => {
    const crash = new Int8Array(3000).fill(STEER)
    const longer = new Int8Array(6000).fill(STEER)
    expect(replay('2027-01-05', longer)).toEqual(replay('2027-01-05', crash))
  })

  test('the physics and Canyons still match SIM_VERSION', () => {
    // If this fails on purpose, raise SIM_VERSION along with the numbers.
    const canyon = new Canyon('golden')
    let rock = 0
    for (let z = 0; z < 6000; z += 7) rock += canyon.distance((z % 23) - 11, z % 47, z)
    const wobble = Int8Array.from({ length: 900 }, (_, i) => ((i * 7) % 41) - 20)
    expect([rock, replay('golden', wobble)]).toMatchInlineSnapshot(`
      [
        -32553.200270575177,
        {
          "distance": 305,
          "score": 305,
        },
      ]
    `)
  })
})

function speedAfter(steerY: number) {
  const canyon = new Canyon('energy')
  const flight = takeOff(canyon)
  for (let i = 0; i < 30; i++) step(flight, canyon, 0, steerY)
  return flight.speed
}

describe('Flight', () => {
  test('trades height for speed', () => {
    expect(speedAfter(-STEER)).toBeGreaterThan(speedAfter(0) + 1)
    expect(speedAfter(STEER)).toBeLessThan(speedAfter(0) - 1)
  })

  test('cannot climb out of the canyon', () => {
    const canyon = new Canyon('ceiling')
    const flight = takeOff(canyon)
    let highest = 0
    for (let i = 0; i < 300 && !flight.crashed; i++) {
      canyon.locate(flight.z + 40)
      step(flight, canyon, Math.round(canyon.drift * STEER), STEER)
      highest = Math.max(highest, flight.h)
    }
    expect(highest).toBeGreaterThan(60)
    expect(highest).toBeLessThan(CEILING + 3)
  })
})
