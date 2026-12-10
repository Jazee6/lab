import { useCallback, useEffect, useRef, useState } from 'react'

import { CodecPool } from '@/shared/image/pool'
import type { Decoded, ProcessResult } from '@/shared/image/protocol'
import { DEFAULT_SETTINGS, type Settings } from '@/shared/image/settings'

import { drawAnnotations, drawWatermark, unitOf } from './annotations'
import { BLANK_EDIT, type Edit } from './edit'
import { invert, outputMatrix, outputSize, type Size } from './geometry'
import { change, type History, redo, seal, start, undo } from './history'
import { Renderer } from './renderer'

/** An opened image, minus its pixels, which live on the GPU. */
export type Picture = Omit<Decoded, 'image'> & { name: string; size: Size }

export type EditorError = 'unsupported' | 'failed'

/** One editor needs one codec worker at a time: open, then export. */
function useCodec() {
  const pool = useRef<CodecPool | null>(null)
  useEffect(
    () => () => {
      pool.current?.dispose()
      pool.current = null
    },
    [],
  )
  return useCallback(() => (pool.current ??= new CodecPool(1)), [])
}

/** WebGPU, probed once on the client: undefined while probing, null when unusable. */
function useRenderer() {
  const [renderer, setRenderer] = useState<Renderer | null | undefined>(undefined)
  useEffect(() => {
    let current: Renderer | null = null
    let cancelled = false
    void Renderer.create().then((r) => {
      if (cancelled) {
        r?.destroy()
        return
      }
      current = r
      setRenderer(r)
    })
    return () => {
      cancelled = true
      current?.destroy()
    }
  }, [])
  return renderer
}

export function useEditor() {
  const renderer = useRenderer()
  const codec = useCodec()
  const [picture, setPicture] = useState<Picture | null>(null)
  const [opening, setOpening] = useState(false)
  const [history, setHistory] = useState<History<Edit>>(() => start(BLANK_EDIT))
  // The Edit last exported; anything else is unsaved work.
  const [exported, setExported] = useState<Edit>(BLANK_EDIT)
  const edit = history.present
  const dirty = picture !== null && edit !== exported

  const open = useCallback(
    async (file: File): Promise<EditorError | null> => {
      if (!renderer) return 'failed'
      setOpening(true)
      try {
        const response = await codec().run({ kind: 'decode', file, maxEdge: renderer.maxEdge })
        if (!response) return 'failed'
        if (!response.ok) return response.error
        if (response.kind !== 'decode') return 'failed'
        const { image, ...rest } = response.decoded
        renderer.setSource(image)
        setPicture({ ...rest, name: file.name, size: { width: image.width, height: image.height } })
        const blank = { ...BLANK_EDIT }
        setHistory(start(blank))
        setExported(blank)
        return null
      } catch {
        return 'failed'
      } finally {
        setOpening(false)
      }
    },
    [renderer, codec],
  )

  const close = useCallback(() => {
    setPicture(null)
    setHistory(start(BLANK_EDIT))
    setExported(BLANK_EDIT)
  }, [])

  /** key merges a run of changes (one drag) into one undo step, until seal(). */
  const update = useCallback((next: (edit: Edit) => Edit, key?: string) => {
    setHistory((h) => change(h, next(h.present), key))
  }, [])

  /** Encodes the Edit as it is now; settings decide format, quality and size. */
  const render = useCallback(
    async (settings: Settings): Promise<ProcessResult | null> => {
      if (!renderer || !picture) return null
      const g = edit.geometry
      const size = outputSize(g, picture.size)
      const toOutput = outputMatrix(g, picture.size)
      const unit = unitOf(picture.size)
      let pixels = await renderer.read({
        toSource: invert(toOutput),
        size,
        adjustments: edit.adjustments,
        redactions: edit.redactions,
        unit,
        reference: Math.max(size.width, size.height),
      })
      if (edit.annotations.length > 0 || edit.watermark) {
        const colorSpace = picture.space === 'p3' ? 'display-p3' : 'srgb'
        const canvas = new OffscreenCanvas(size.width, size.height)
        const ctx = canvas.getContext('2d', { colorSpace })
        if (!ctx) return null
        ctx.putImageData(new ImageData(pixels, size.width, size.height, { colorSpace }), 0, 0)
        drawAnnotations(ctx, edit.annotations, toOutput, unit)
        if (edit.watermark) drawWatermark(ctx, edit.watermark, size)
        pixels = ctx.getImageData(0, 0, size.width, size.height, { colorSpace }).data
      }
      const image = new ImageData(pixels, size.width, size.height)
      const response = await codec().run(
        {
          kind: 'encode',
          image,
          source: picture.source,
          space: picture.space,
          icc: picture.icc,
          exif: picture.exif,
          settings,
        },
        undefined,
        [image.data.buffer],
      )
      if (!response?.ok || response.kind !== 'encode') return null
      return response.result
    },
    [renderer, picture, edit, codec],
  )

  const exportImage = useCallback(
    async (settings: Settings) => {
      const result = await render(settings)
      if (result) setExported(edit)
      return result
    },
    [render, edit],
  )

  /** A PNG for the clipboard, at full size and without metadata. */
  const renderPng = useCallback(
    () => render({ ...DEFAULT_SETTINGS, format: 'png', keepMetadata: false, maxEdge: null }),
    [render],
  )

  return {
    renderer,
    picture,
    opening,
    edit,
    dirty,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    open,
    close,
    update,
    seal: useCallback(() => setHistory(seal), []),
    undo: useCallback(() => setHistory(undo), []),
    redo: useCallback(() => setHistory(redo), []),
    exportImage,
    renderPng,
  }
}

export type Editor = ReturnType<typeof useEditor>
