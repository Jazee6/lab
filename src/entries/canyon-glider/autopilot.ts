import { type Canyon, CELL, LANDMARK } from './canyon'
import { type Flight, STEER, step } from './flight'

const CHOICES = [-1, -0.5, 0, 0.5, 1]
/** Ticks flown ahead for each choice, and how long the winner is held. */
const LOOKAHEAD = 50
const HOLD = 4

/**
 * Flies the Canyon behind the start screen, and proves in tests that Canyons can be flown: every few
 * ticks it tries a grid of steering inputs and keeps the one that stays clear of rock the longest.
 */
export function createAutopilot(canyon: Canyon) {
  let x = 0
  let y = 0
  return (flight: Flight): [number, number] => {
    if (flight.tick % HOLD !== 0) return [x, y]
    let best = -Infinity
    const gate = nextGate(canyon, flight.z)
    canyon.locate(flight.z + 45)
    const along = canyon.drift
    for (const dx of CHOICES) {
      for (const dy of CHOICES) {
        const steerX = Math.round(Math.max(-1, Math.min(1, along + dx * 0.8)) * STEER)
        const steerY = Math.round(dy * STEER)
        const trial = { ...flight }
        let room = 12
        for (let i = 0; i < LOOKAHEAD && !trial.crashed; i++) {
          step(trial, canyon, steerX, steerY)
          room = Math.min(room, trial.left, trial.right, trial.h)
        }
        const rating =
          (trial.crashed ? (trial.tick - flight.tick) * 10 - 1000 : room * 4) -
          Math.abs(trial.h - (gate?.height ?? 24)) * (gate ? 0.5 : 0.12) -
          (gate ? Math.abs(sideOf(canyon, trial) - gate.offset) * 0.5 : 0) -
          Math.abs(dx) -
          Math.abs(dy)
        if (rating <= best) continue
        best = rating
        x = steerX
        y = steerY
      }
    }
    return [x, y]
  }
}

/** A gate has a single way through, so it's worth lining up long before the look-ahead reaches it. */
function nextGate(canyon: Canyon, z: number) {
  const cell = Math.floor(z / CELL)
  for (const mark of [canyon.landmark(cell), canyon.landmark(cell + 1)]) {
    if (mark.z + mark.depth > z) return mark.kind === LANDMARK.gate ? mark : null
  }
  return null
}

function sideOf(canyon: Canyon, flight: Flight): number {
  canyon.locate(flight.z)
  return flight.x - canyon.x
}
