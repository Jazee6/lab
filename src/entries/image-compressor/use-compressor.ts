import { useCallback, useEffect, useRef, useState } from 'react'

import type { SourceFormat } from '@/shared/image/formats'
import { CodecPool, poolSize } from '@/shared/image/pool'
import type { CodecError, ProcessResult } from '@/shared/image/protocol'
import { loadSettings, saveSettings, type Settings } from '@/shared/image/settings'

export type ImageItem = {
  id: string
  file: File
  source?: SourceFormat
  /** working: being (re)processed; the previous result, if any, stays until the new one lands. */
  status: 'working' | 'done' | 'error'
  error?: CodecError
  result?: ProcessResult & { url: string }
  thumbnail?: string
}

/** Extensions we accept even when the browser reports no MIME type (HEIC on Windows, JXL…). */
const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|avif|heic|heif|jxl|gif)$/i

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXTENSIONS.test(file.name)
}

const REPROCESS_DELAY = 400
const SETTINGS_KEY = 'image-compressor:settings'

/** The list of images, the settings they share, and the codec pool that processes them. */
export function useCompressor() {
  // Read on first render: the panel that shows settings only appears once images are added, after hydration.
  const [settings, setSettings] = useState<Settings>(() => loadSettings(SETTINGS_KEY))
  const [items, setItems] = useState<ImageItem[]>([])
  const pool = useRef<CodecPool | null>(null)
  // The latest job per item; results of older ones are dropped.
  const generations = useRef(new Map<string, number>())
  const settingsRef = useRef(settings)
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  }, [items])
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    return () => {
      clearTimeout(timer.current)
      pool.current?.dispose()
      pool.current = null
      for (const item of itemsRef.current) revoke(item)
    }
  }, [])

  const process = useCallback((id: string, file: File, wantThumbnail: boolean) => {
    const generation = (generations.current.get(id) ?? 0) + 1
    generations.current.set(id, generation)
    const stale = () => generations.current.get(id) !== generation
    setItems((list) => list.map((it) => (it.id === id ? { ...it, status: 'working' } : it)))
    void poolOf(pool)
      .run(
        { kind: 'process', file, settings: settingsRef.current, thumbnail: wantThumbnail },
        stale,
      )
      .then((response) => {
        if (!response || stale()) return
        setItems((list) =>
          list.map((it) => {
            if (it.id !== id) return it
            if (!response.ok) return { ...it, status: 'error', error: response.error }
            if (response.kind !== 'process') return it
            if (it.result) URL.revokeObjectURL(it.result.url)
            return {
              ...it,
              status: 'done',
              error: undefined,
              source: response.source,
              result: { ...response.result, url: URL.createObjectURL(response.result.blob) },
              thumbnail:
                it.thumbnail ??
                (response.thumbnail ? URL.createObjectURL(response.thumbnail) : undefined),
            }
          }),
        )
      })
  }, [])

  const add = useCallback(
    (files: Iterable<File>) => {
      const added = [...files]
        .filter(isImageFile)
        .map((file): ImageItem => ({ id: crypto.randomUUID(), file, status: 'working' }))
      if (added.length === 0) return 0
      setItems((list) => [...list, ...added])
      for (const item of added) process(item.id, item.file, true)
      return added.length
    },
    [process],
  )

  const remove = useCallback((id: string) => {
    generations.current.delete(id)
    setItems((list) => {
      const item = list.find((it) => it.id === id)
      if (item) revoke(item)
      return list.filter((it) => it.id !== id)
    })
  }, [])

  const clear = useCallback(() => {
    generations.current.clear()
    setItems((list) => {
      for (const item of list) revoke(item)
      return []
    })
  }, [])

  const update = useCallback(
    (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch }
      settingsRef.current = next
      setSettings(next)
      saveSettings(SETTINGS_KEY, next)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        for (const item of itemsRef.current) process(item.id, item.file, !item.thumbnail)
      }, REPROCESS_DELAY)
    },
    [process],
  )

  const retry = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((it) => it.id === id)
      if (item) process(item.id, item.file, !item.thumbnail)
    },
    [process],
  )

  /** A PNG the browser can show, for originals and results it can't display itself. */
  const preview = useCallback(async (blob: Blob): Promise<Blob | null> => {
    const response = await poolOf(pool).run({ kind: 'preview', file: blob })
    return response?.ok && response.kind === 'preview' ? response.blob : null
  }, [])

  return { settings, items, add, remove, clear, update, retry, preview }
}

function poolOf(ref: { current: CodecPool | null }): CodecPool {
  ref.current ??= new CodecPool(poolSize())
  return ref.current
}

function revoke(item: ImageItem) {
  if (item.result) URL.revokeObjectURL(item.result.url)
  if (item.thumbnail) URL.revokeObjectURL(item.thumbnail)
}

export type Compressor = ReturnType<typeof useCompressor>
