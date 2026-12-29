/**
 * Undo and redo over immutable states. Changes made under the same key while it stays open (one
 * slider drag, one stroke) merge into a single step; seal() closes it.
 */
export type History<T> = { past: T[]; present: T; future: T[]; open: string | null }

const LIMIT = 100

export function start<T>(present: T): History<T> {
  return { past: [], present, future: [], open: null }
}

export function change<T>(h: History<T>, next: T, key?: string): History<T> {
  if (next === h.present) return h
  if (key !== undefined && h.open === key) return { ...h, present: next }
  return {
    past: [...h.past, h.present].slice(-LIMIT),
    present: next,
    future: [],
    open: key ?? null,
  }
}

export const seal = <T>(h: History<T>): History<T> => (h.open === null ? h : { ...h, open: null })

export function undo<T>(h: History<T>): History<T> {
  const previous = h.past.at(-1)
  if (previous === undefined) return h
  return {
    past: h.past.slice(0, -1),
    present: previous,
    future: [h.present, ...h.future],
    open: null,
  }
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future
  if (next === undefined) return h
  return { past: [...h.past, h.present], present: next, future: rest, open: null }
}
