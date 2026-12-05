import { useEffect, useState } from 'react'

import { engine } from './engine'
import { buildFor, type Model, MODELS } from './models'
import { persistStorage } from './storage'

export type ModelStatus =
  | { kind: 'checking' }
  /** This GPU can't run any build of the Model. */
  | { kind: 'unsupported' }
  /** Not downloaded yet. */
  | { kind: 'download' }
  /** progress: 0–1, null while the size is unknown. */
  | { kind: 'loading'; downloading: boolean; progress: number | null }
  | { kind: 'ready' }
  | { kind: 'failed'; downloading: boolean }

type Phase =
  | { modelId: string; kind: 'loading'; downloading: boolean; progress: number | null }
  | { modelId: string; kind: 'ready' }
  | { modelId: string; kind: 'failed'; downloading: boolean }

type Setter<T> = (update: T | ((current: T) => T)) => void

/** Downloads if needed and loads `target` onto the GPU, reporting each step through `setPhase`. */
async function loadModel(
  target: Model,
  f16: boolean,
  downloading: boolean,
  setPhase: Setter<Phase | null>,
  setCached: Setter<Record<string, boolean> | null>,
) {
  const build = buildFor(target, f16)
  if (!build) return
  const modelId = target.id
  setPhase({ modelId, kind: 'loading', downloading, progress: null })
  if (downloading) await persistStorage()
  try {
    await engine.load(target, build, (loaded, total) =>
      setPhase({ modelId, kind: 'loading', downloading, progress: total ? loaded / total : null }),
    )
    setCached((c) => ({ ...c, [modelId]: true }))
    setPhase({ modelId, kind: 'ready' })
  } catch {
    setPhase({ modelId, kind: 'failed', downloading })
  }
}

/**
 * Which Models are downloaded, and the state of the one in use. A downloaded Model is loaded as
 * soon as it is picked; any other waits for `download`.
 */
export function useModel(model: Model, f16: boolean) {
  const [cached, setCached] = useState<Record<string, boolean> | null>(null)
  const [phase, setPhase] = useState<Phase | null>(null)
  const build = buildFor(model, f16)

  const load = (target: Model, downloading: boolean) =>
    loadModel(target, f16, downloading, setPhase, setCached)

  // Whenever a Model is picked, see what is downloaded, and load the pick if it is.
  useEffect(() => {
    let alive = true
    const runnable = MODELS.flatMap((m) => {
      const b = buildFor(m, f16)
      return b ? [{ id: m.id, build: b }] : []
    })
    engine.cached(runnable.map((r) => r.build)).then(
      (flags) => {
        if (!alive) return
        const next = Object.fromEntries(runnable.map((r, i) => [r.id, flags[i]!]))
        setCached(next)
        if (next[model.id]) void loadModel(model, f16, false, setPhase, setCached)
      },
      () => alive && setCached({}),
    )
    return () => {
      alive = false
    }
  }, [f16, model])

  async function remove(target: Model) {
    const targetBuild = buildFor(target, f16)
    if (!targetBuild) return
    await engine.remove(targetBuild)
    setCached((c) => ({ ...c, [target.id]: false }))
    setPhase((p) => (p?.modelId === target.id ? null : p))
  }

  const current = phase?.modelId === model.id ? phase : null
  const isCached = cached?.[model.id] ?? false
  const status: ModelStatus = !build
    ? { kind: 'unsupported' }
    : current
      ? current
      : cached === null
        ? { kind: 'checking' }
        : isCached
          ? { kind: 'loading', downloading: false, progress: null }
          : { kind: 'download' }

  return {
    status,
    cached,
    download: () => void load(model, true),
    retry: () => void load(model, !isCached),
    remove,
  }
}
