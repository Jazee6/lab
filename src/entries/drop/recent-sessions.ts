import { useSyncExternalStore } from 'react'

import { isSessionKey } from './crypto'

/**
 * The Session Keys this device has opened, newest first. Lab never learns a Session Key, so this
 * list is the only way back to a Session whose link wasn't saved elsewhere.
 */

const STORAGE_KEY = 'drop:recent-sessions'
export const MAX_RECENT = 10

export type RecentSession = { key: string; openedAt: number }

const EMPTY: RecentSession[] = []

export function parseRecent(raw: string | null): RecentSession[] {
  if (!raw) return EMPTY
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return EMPTY
    return value
      .filter(
        (b): b is RecentSession =>
          typeof b?.key === 'string' && isSessionKey(b.key) && typeof b.openedAt === 'number',
      )
      .slice(0, MAX_RECENT)
  } catch {
    return EMPTY
  }
}

export const remember = (list: RecentSession[], key: string, now: number): RecentSession[] =>
  [{ key, openedAt: now }, ...list.filter((b) => b.key !== key)].slice(0, MAX_RECENT)

export const forget = (list: RecentSession[], key: string): RecentSession[] =>
  list.filter((b) => b.key !== key)

// localStorage-backed store; the snapshot is cached so React sees a stable reference.

let cachedRaw: string | null | undefined
let cached: RecentSession[] = EMPTY
const listeners = new Set<() => void>()

export function readRecent(): RecentSession[] {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = parseRecent(raw)
  }
  return cached
}

function writeRecent(list: RecentSession[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  for (const listener of listeners) listener()
}

export const rememberSession = (key: string) => writeRecent(remember(readRecent(), key, Date.now()))
export const forgetSession = (key: string) => writeRecent(forget(readRecent(), key))

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Other tabs on this device.
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export const useRecentSessions = () => useSyncExternalStore(subscribe, readRecent, () => EMPTY)
