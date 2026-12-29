import { type Canyon, grade } from './canyon'

/**
 * The physics of a Flight, at a fixed 30 steps a second. The browser flies with it and the Worker
 * replays Recordings through it (ADR-0015), so the arithmetic rules in canyon.ts apply here too.
 */

export const TICKS_PER_SECOND = 30
const DT = 1 / TICKS_PER_SECOND
/** The Leaderboard counts the first five minutes, which bounds what the Worker has to replay. */
export const RANKED_TICKS = 5 * 60 * TICKS_PER_SECOND
/** Steering is recorded as whole steps from -STEER to STEER on each axis. */
export const STEER = 127
export const MAX_PROXIMITY = 8
/** A wingtip closer to rock than this builds Proximity. */
export const NEAR = 7

const HALF_SPAN = 3.2
const GRAVITY = 16
const DRAG = 0.0013
/** Forward pull, in m/s², for every whole Proximity above 1: air squeezed against the rock. */
const THRUST = 1.7
const START_SPEED = 42
const START_HEIGHT = 45
const STALL_SPEED = 22
/** From here up the air gets too thin to climb, which keeps the glider in the canyon. */
const THIN_AIR = 92
export const CEILING = 110

export type Flight = {
  tick: number
  x: number
  /** Metres above the river. */
  h: number
  z: number
  speed: number
  /** Sideways metres per metre forward. */
  heading: number
  /** Metres climbed per metre forward, relative to the river's grade. */
  climb: number
  /** -1 for a full bank to the left, 1 to the right. */
  bank: number
  proximity: number
  maxProximity: number
  hold: number
  score: number
  /** The score after RANKED_TICKS, which is what the Leaderboard sees. */
  ranked: number
  rankedDistance: number
  /** Metres from the left and right wingtips to rock. */
  left: number
  right: number
  crashed: boolean
}

export function takeOff(canyon: Canyon): Flight {
  canyon.locate(0)
  return {
    tick: 0,
    x: canyon.x,
    h: START_HEIGHT,
    z: 0,
    speed: START_SPEED,
    heading: 0,
    climb: 0,
    bank: 0,
    proximity: 1,
    maxProximity: 1,
    hold: 0,
    score: 0,
    ranked: 0,
    rankedDistance: 0,
    left: 99,
    right: 99,
    crashed: false,
  }
}

const clamp = (value: number, low: number, high: number) =>
  value < low ? low : value > high ? high : value

/** Advances one tick in place. `steerX` and `steerY` run from -STEER to STEER, right and up positive. */
export function step(flight: Flight, canyon: Canyon, steerX: number, steerY: number) {
  if (flight.crashed) return
  const f = flight
  canyon.locate(f.z)
  const { floor } = canyon
  const slope = grade(f.z)
  const authority = clamp(f.speed / 30, 0.4, 1.5)

  const turn = clamp((steerX / STEER - f.heading) * 2.6, -1, 1)
  f.bank += (turn - f.bank) * 0.28
  f.heading += f.bank * 1.9 * authority * DT

  let goal = (steerY / STEER) * 0.62
  if (f.speed < STALL_SPEED) goal -= (STALL_SPEED - f.speed) * 0.07
  if (f.h > THIN_AIR) goal = Math.min(goal, (CEILING - f.h) * 0.03)
  f.climb += clamp((goal - f.climb) * 4, -1.7, 1.7) * authority * DT

  const rise = f.climb - slope
  const length = Math.sqrt(1 + f.heading * f.heading + rise * rise)
  const pull = (-GRAVITY * rise) / length
  const push = (f.proximity - 1) * THRUST
  f.speed += (pull + push - DRAG * f.speed * f.speed - Math.abs(f.bank) * 0.8) * DT
  f.speed = Math.max(f.speed, 8)

  const forward = (f.speed / length) * DT
  f.z += forward
  f.x += f.heading * forward
  // The river falls away under the glider rather than taking it along.
  canyon.locate(f.z)
  f.h += rise * forward + floor - canyon.floor
  f.tick++

  const tilt = f.bank * 1.1
  const across = HALF_SPAN / Math.sqrt(1 + tilt * tilt)
  f.left = canyon.distance(f.x - across, f.h + across * tilt, f.z)
  f.right = canyon.distance(f.x + across, f.h - across * tilt, f.z)
  const body = canyon.distance(f.x, f.h, f.z)
  const lowest = f.h - Math.abs(across * tilt)
  if (Math.min(f.left, f.right, body) < 0.15 || lowest < 0.3) {
    f.crashed = true
    return
  }

  const near = Math.min(f.left, f.right)
  if (near < NEAR) {
    const closeness = 1 - near / NEAR
    f.proximity += closeness * closeness * 4 * DT
    f.hold = 18
  } else if (f.hold > 0) f.hold--
  else f.proximity -= 1.2 * DT
  f.proximity = clamp(f.proximity, 1, MAX_PROXIMITY)
  f.maxProximity = Math.max(f.maxProximity, f.proximity)

  f.score += forward * f.proximity
  if (f.tick <= RANKED_TICKS) {
    f.ranked = f.score
    f.rankedDistance = f.z
  }
}
