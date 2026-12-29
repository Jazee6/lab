import { useSyncExternalStore } from 'react'

import { type Callsign, CALLSIGN_SIZES, randomCallsign } from './callsign'
import { SIM_VERSION } from './recording'
import { QUALITIES, type Quality } from './renderer'

/** What this browser remembers. */
export type Saved = {
  /** Tells flyers apart on the Leaderboard; the Worker only stores its hash. */
  player: string
  callsign: Callsign
  /** Send Flights to the Leaderboard. */
  ranked: boolean
  muted: boolean
  quality: Quality
  /** The SIM_VERSION the scores below were flown under; others can't be compared with them. */
  version: number
  /** Best score per Canyon seed, oldest first. */
  bests: Record<string, number>
  /** The best Flight the Leaderboard has accepted. */
  submitted: { day: string; score: number } | null
}

const KEY = 'canyon-glider'
const MAX_BESTS = 60
let saved: Saved | undefined
const listeners = new Set<() => void>()

function read(): Saved {
  let stored: Partial<Saved> = {}
  try {
    stored = (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Partial<Saved>
  } catch {
    // Blocked or damaged storage: start over.
  }
  const known =
    Array.isArray(stored.callsign) &&
    CALLSIGN_SIZES.every((size, i) => Number(stored.callsign?.[i]) < size)
  const comparable = stored.version === SIM_VERSION
  return {
    player: stored.player ?? crypto.randomUUID(),
    callsign: known ? stored.callsign! : randomCallsign(),
    ranked: stored.ranked ?? true,
    muted: stored.muted ?? false,
    quality: QUALITIES.find((quality) => quality === stored.quality) ?? 'auto',
    version: SIM_VERSION,
    bests: (comparable && stored.bests) || {},
    submitted: (comparable && stored.submitted) || null,
  }
}

export function getSaved(): Saved {
  if (!saved) {
    saved = read()
    persist()
  }
  return saved
}

export function save(change: Partial<Saved>) {
  saved = { ...getSaved(), ...change }
  persist()
  for (const listener of listeners) listener()
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {
    // Storage is blocked; the page still remembers until it closes.
  }
}

/** Keeps a Canyon's best score. True when this one beats it. */
export function saveBest(seed: string, score: number): boolean {
  const { [seed]: before = 0, ...others } = getSaved().bests
  if (score <= before) return false
  save({ bests: Object.fromEntries([...Object.entries(others), [seed, score]].slice(-MAX_BESTS)) })
  return true
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** null while prerendering. */
export const useSaved = () => useSyncExternalStore(subscribe, getSaved, () => null)
