import { useState } from 'react'

import { DEFAULT_MODEL_IDS, findModel } from './models'
import type { Task } from './tasks'

/** The chat Task keeps its pick with its other settings; the rest keep theirs here. */
type OneShotTask = Exclude<Task, 'chat'>

const STORAGE_KEY = 'local-ai:models'

function readAll(): Partial<Record<OneShotTask, string>> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return typeof saved === 'object' && saved !== null ? saved : {}
  } catch {
    return {}
  }
}

/** The Model a one-shot Task uses, kept in this browser. Client-only. */
export function useTaskModel<T extends OneShotTask>(task: T) {
  const [id, setId] = useState(() => readAll()[task])
  const model = findModel(id, task) ?? findModel(DEFAULT_MODEL_IDS[task], task)!
  const pick = (next: string) => {
    setId(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readAll(), [task]: next }))
    } catch {
      // Storage blocked: the pick still applies for this visit.
    }
  }
  return [model, pick] as const
}
