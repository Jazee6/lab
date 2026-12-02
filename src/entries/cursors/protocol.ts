/**
 * What a Participant publishes. Every frame carries the whole state, so a subscriber can render a
 * Participant from whichever frame reaches it first, mid-group included (ADR-0009).
 */

export const PALETTE_SIZE = 8
export const ANIMAL_COUNT = 16

export type CursorState = {
  /** Palette index: the Participant's color and the first half of their name. */
  color: number
  /** Animal index: the second half of their name. */
  animal: number
  /** Position on the canvas, 0..1 on each axis; null while the pointer is off the canvas. */
  x: number | null
  y: number | null
}

/** Each Participant is one broadcast at `cursors/<canvas id>/<participant id>`. */
export const NAMESPACE = 'cursors'
export const TRACK = 'cursor'

/** A new group starts at most this often; each one opens with the current state. */
export const HEARTBEAT_MS = 1000
/** A Participant not heard from for this long is gone, whatever the relay still announces. */
export const STALE_MS = 5000
/** Pointer moves are sent at most this often (~30 Hz). */
export const SEND_INTERVAL_MS = 33
/** How long a Trail point stays visible. */
export const TRAIL_MS = 1500

export function randomIdentity() {
  const [a = 0, b = 0] = crypto.getRandomValues(new Uint32Array(2))
  return { color: a % PALETTE_SIZE, animal: b % ANIMAL_COUNT }
}

const PARTICIPANT_ID_RE = /^[A-Za-z0-9_-]{11}$/
export const isParticipantId = (id: string) => PARTICIPANT_ID_RE.test(id)

export const canvasPrefix = (canvasId: string) => `${NAMESPACE}/${canvasId}`
export const participantPath = (canvasId: string, participantId: string) =>
  `${canvasPrefix(canvasId)}/${participantId}`

/** The Participant ID of a broadcast path directly under this Canvas, or null. */
export function participantIdOf(canvasId: string, path: string): string | null {
  const prefix = `${canvasPrefix(canvasId)}/`
  if (!path.startsWith(prefix)) return null
  const id = path.slice(prefix.length)
  return isParticipantId(id) ? id : null
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const round = (n: number) => Math.round(n * 10_000) / 10_000

export function encodeState(state: CursorState): Uint8Array<ArrayBuffer> {
  const position = state.x === null || state.y === null ? [] : [round(state.x), round(state.y)]
  return encoder.encode(JSON.stringify([state.color, state.animal, ...position]))
}

const isIndex = (n: unknown, size: number): n is number =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) < size
const isUnit = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1

export function decodeState(bytes: Uint8Array): CursorState | null {
  let value: unknown
  try {
    value = JSON.parse(decoder.decode(bytes))
  } catch {
    return null
  }
  if (!Array.isArray(value) || (value.length !== 2 && value.length !== 4)) return null
  const [color, animal, x, y] = value
  if (!isIndex(color, PALETTE_SIZE) || !isIndex(animal, ANIMAL_COUNT)) return null
  if (value.length === 2) return { color, animal, x: null, y: null }
  if (!isUnit(x) || !isUnit(y)) return null
  return { color, animal, x, y }
}

/** A point on a Trail; a gap point ends a stroke, so the next point isn't joined to it. */
export type TrailPoint = { x: number; y: number; at: number; gap?: true }

/** Appends a point and drops the ones older than a Trail lasts; a null position ends the stroke. */
export function extendTrail(trail: TrailPoint[], state: CursorState, now: number): TrailPoint[] {
  const kept = trail.filter((p) => now - p.at < TRAIL_MS)
  const last = kept.at(-1)
  if (state.x === null || state.y === null) {
    return last && !last.gap ? [...kept, { ...last, at: now, gap: true }] : kept
  }
  return [...kept, { x: state.x, y: state.y, at: now }]
}
