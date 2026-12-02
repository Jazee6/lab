import { useSyncExternalStore } from 'react'

import { isCanvasKey } from './crypto'

/**
 * The Canvas Keys this device has opened, newest first. Lab never learns a Canvas Key, so this
 * list is the only way back to a Canvas whose link wasn't saved elsewhere.
 */

const STORAGE_KEY = 'cursors:recent-canvases'
export const MAX_RECENT = 10

export type RecentCanvas = { key: string; openedAt: number }

const EMPTY: RecentCanvas[] = []

export function parseRecent(raw: string | null): RecentCanvas[] {
  if (!raw) return EMPTY
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return EMPTY
    return value
      .filter(
        (c): c is RecentCanvas =>
          typeof c?.key === 'string' && isCanvasKey(c.key) && typeof c.openedAt === 'number',
      )
      .slice(0, MAX_RECENT)
  } catch {
    return EMPTY
  }
}

export const remember = (list: RecentCanvas[], key: string, now: number): RecentCanvas[] =>
  [{ key, openedAt: now }, ...list.filter((c) => c.key !== key)].slice(0, MAX_RECENT)

export const forget = (list: RecentCanvas[], key: string): RecentCanvas[] =>
  list.filter((c) => c.key !== key)

// localStorage-backed store; the snapshot is cached so React sees a stable reference.

let cachedRaw: string | null | undefined
let cached: RecentCanvas[] = EMPTY
const listeners = new Set<() => void>()

export function readRecent(): RecentCanvas[] {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = parseRecent(raw)
  }
  return cached
}

function writeRecent(list: RecentCanvas[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  for (const listener of listeners) listener()
}

export const rememberCanvas = (key: string) => writeRecent(remember(readRecent(), key, Date.now()))
export const forgetCanvas = (key: string) => writeRecent(forget(readRecent(), key))

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export const useRecentCanvases = () => useSyncExternalStore(subscribe, readRecent, () => EMPTY)
