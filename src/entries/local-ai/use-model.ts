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

/**
 * Which Models are downloaded, across every Task, and the one Model on the GPU. Only one Model is
 * loaded at a time, so this lives above the Task views and outlasts switching between them.
 */
export function useModels(f16: boolean) {
  const [cached, setCached] = useState<Record<string, boolean> | null>(null)
  const [phase, setPhase] = useState<Phase | null>(null)

  useEffect(() => {
    let alive = true
    const runnable = MODELS.flatMap((m) => {
      const b = buildFor(m, f16)
      return b ? [{ id: m.id, build: b }] : []
    })
    engine.cached(runnable.map((r) => r.build)).then(
      (flags) => alive && setCached(Object.fromEntries(runnable.map((r, i) => [r.id, flags[i]!]))),
      () => alive && setCached({}),
    )
    return () => {
      alive = false
    }
  }, [f16])

  /** Downloads if needed and loads `target` onto the GPU, unloading any other. */
  async function load(target: Model, downloading: boolean) {
    const build = buildFor(target, f16)
    if (!build) return
    const modelId = target.id
    setPhase({ modelId, kind: 'loading', downloading, progress: null })
    if (downloading) await persistStorage()
    try {
      await engine.load(target, build, (loaded, total) =>
        setPhase({
          modelId,
          kind: 'loading',
          downloading,
          progress: total ? loaded / total : null,
        }),
      )
      setCached((c) => ({ ...c, [modelId]: true }))
      setPhase({ modelId, kind: 'ready' })
    } catch {
      setPhase({ modelId, kind: 'failed', downloading })
    }
  }

  async function remove(target: Model) {
    const build = buildFor(target, f16)
    if (!build) return
    await engine.remove(target, build)
    setCached((c) => ({ ...c, [target.id]: false }))
    setPhase((p) => (p?.modelId === target.id ? null : p))
  }

  function statusOf(model: Model): ModelStatus {
    if (!buildFor(model, f16)) return { kind: 'unsupported' }
    if (phase?.modelId === model.id) return phase
    if (cached === null) return { kind: 'checking' }
    // A downloaded Model is loaded as soon as it is picked; see useModel.
    return cached[model.id]
      ? { kind: 'loading', downloading: false, progress: null }
      : { kind: 'download' }
  }

  return {
    f16,
    cached,
    /** A Model is downloading or loading; switching Model or Task must wait. */
    loading: phase?.kind === 'loading',
    statusOf,
    load,
    remove,
  }
}

export type Models = ReturnType<typeof useModels>

/**
 * The state of the Model a Task view has picked. A downloaded Model is loaded as soon as it is
 * picked; any other waits for `download`.
 */
export function useModel(models: Models, model: Model) {
  const status = models.statusOf(model)
  const isCached = models.cached?.[model.id] ?? false
  const idle = models.cached !== null && !models.loading
  // Picked, downloaded, and neither on the GPU nor failed to load: load it.
  const shouldLoad = idle && isCached && status.kind === 'loading'

  useEffect(() => {
    if (shouldLoad) void models.load(model, false)
  }, [shouldLoad, model, models])

  return {
    status,
    download: () => void models.load(model, true),
    retry: () => void models.load(model, !isCached),
  }
}
