import { Canyon } from './canyon'
import { RANKED_TICKS, STEER, step, takeOff } from './flight'

/**
 * A Recording is the steering of every tick, two signed bytes each. Raise SIM_VERSION with any change
 * to the physics or the Canyons, so pages loaded before a deploy can't submit Flights the Worker
 * would replay differently.
 */
export const SIM_VERSION = 1

const MAX_BYTES = RANKED_TICKS * 2
export const MAX_RECORDING_CHARS = Math.ceil(MAX_BYTES / 3) * 4

/** The ranked part of a Flight's steering as base64. */
export function encodeRecording(steering: Int8Array): string {
  const bytes = new Uint8Array(steering.buffer, steering.byteOffset, steering.length)
  const ranked = bytes.subarray(0, MAX_BYTES)
  let binary = ''
  for (let i = 0; i < ranked.length; i += 4096) {
    binary += String.fromCharCode(...ranked.subarray(i, i + 4096))
  }
  return btoa(binary)
}

/** null for anything no Flight could have produced. */
export function decodeRecording(text: string): Int8Array | null {
  let binary: string
  try {
    binary = atob(text)
  } catch {
    return null
  }
  if (binary.length === 0 || binary.length > MAX_BYTES || binary.length % 2 !== 0) return null
  const steering = new Int8Array(binary.length)
  for (let i = 0; i < binary.length; i++) steering[i] = binary.charCodeAt(i)
  return steering.includes(-STEER - 1) ? null : steering
}

/** Flies a Recording again and returns what the Leaderboard should say about it. */
export function replay(seed: string, steering: Int8Array): { score: number; distance: number } {
  const canyon = new Canyon(seed)
  const flight = takeOff(canyon)
  for (let i = 0; i + 1 < steering.length && !flight.crashed; i += 2) {
    step(flight, canyon, steering[i]!, steering[i + 1]!)
  }
  return { score: Math.floor(flight.ranked), distance: Math.floor(flight.rankedDistance) }
}
