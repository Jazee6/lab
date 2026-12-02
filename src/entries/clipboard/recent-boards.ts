import { useSyncExternalStore } from 'react'

import { isBoardKey } from './crypto'

/**
 * The Board Keys this device has opened, newest first. Lab never learns a Board Key, so this
 * list is the only way back to a Board whose link wasn't saved elsewhere.
 */

const STORAGE_KEY = 'clipboard:recent-boards'
export const MAX_RECENT = 10

export type RecentBoard = { key: string; openedAt: number }

const EMPTY: RecentBoard[] = []

export function parseRecent(raw: string | null): RecentBoard[] {
  if (!raw) return EMPTY
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return EMPTY
    return value
      .filter(
        (b): b is RecentBoard =>
          typeof b?.key === 'string' && isBoardKey(b.key) && typeof b.openedAt === 'number',
      )
      .slice(0, MAX_RECENT)
  } catch {
    return EMPTY
  }
}

export const remember = (list: RecentBoard[], key: string, now: number): RecentBoard[] =>
  [{ key, openedAt: now }, ...list.filter((b) => b.key !== key)].slice(0, MAX_RECENT)

export const forget = (list: RecentBoard[], key: string): RecentBoard[] =>
  list.filter((b) => b.key !== key)

// localStorage-backed store; the snapshot is cached so React sees a stable reference.

let cachedRaw: string | null | undefined
let cached: RecentBoard[] = EMPTY
const listeners = new Set<() => void>()

export function readRecent(): RecentBoard[] {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = parseRecent(raw)
  }
  return cached
}

function writeRecent(list: RecentBoard[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  for (const listener of listeners) listener()
}

export const rememberBoard = (key: string) => writeRecent(remember(readRecent(), key, Date.now()))
export const forgetBoard = (key: string) => writeRecent(forget(readRecent(), key))

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Other tabs on this device.
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export const useRecentBoards = () => useSyncExternalStore(subscribe, readRecent, () => EMPTY)
