import {
  CopyIcon,
  ImageIcon,
  ImageUpIcon,
  MessageSquareIcon,
  ScanTextIcon,
  SquareIcon,
} from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Markdown } from '@/shared/ai/markdown'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty'
import { Spinner } from '@/shared/ui/spinner'
import { toast } from '@/shared/ui/toast'
import { Toggle } from '@/shared/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import { engine } from './engine'
import entry from './entry'
import { ModelGate } from './model-gate'
import { ModelPicker } from './model-picker'
import { modelsFor } from './models'
import { ModelsDialog } from './models-dialog'
import { tablesToMarkdown } from './ocr-text'
import type { OcrMode, OcrResult } from './protocol'
import { useTaskModel } from './task-models'
import { type Models, useModel } from './use-model'

const OCR_MODELS = modelsFor('ocr')

const MODES: { value: OcrMode; label: () => string }[] = [
  { value: 'text', label: m.local_ai__ocr_mode_text },
  { value: 'table', label: m.local_ai__ocr_mode_table },
  { value: 'formula', label: m.local_ai__ocr_mode_formula },
]

type Picture = { blob: Blob; url: string }

/** A read of one image with one Model and mode; `key` names which. */
type Run = { key: string } & (
  { status: 'running'; text: string } | { status: 'done'; result: OcrResult } | { status: 'failed' }
)

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null

/** The OCR Task: one image in, its text out, with line boxes from PP-OCR. */
export function Ocr({
  models,
  taskPicker,
  onSendToChat,
}: {
  models: Models
  taskPicker: (disabled: boolean) => ReactNode
  onSendToChat: (text: string) => void
}) {
  const [model, pickModel] = useTaskModel('ocr')
  const { status, download, retry } = useModel(models, model)
  const [picture, setPicture] = useState<Picture | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [mode, setMode] = useState<OcrMode>('text')
  const [boxes, setBoxes] = useState(true)
  const [lastRun, setRun] = useState<Run | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const ready = status.kind === 'ready'
  const glm = model.runtime === 'glm-ocr'
  // PP-OCR has no modes; its reads don't depend on the one GLM-OCR last used.
  const runMode: OcrMode = glm ? mode : 'text'
  // Read as soon as there is an image and a loaded Model, and again when the mode changes.
  const runKey = picture && ready ? `${picture.url}|${model.id}|${runMode}` : null
  const run: Run | null =
    lastRun?.key === runKey ? lastRun : runKey ? { key: runKey, status: 'running', text: '' } : null
  const busy = run?.status === 'running'

  function pick(files: Iterable<File> | null | undefined) {
    const file = [...(files ?? [])].find((f) => f.type.startsWith('image/'))
    if (!file) return
    if (picture) URL.revokeObjectURL(picture.url)
    setPicture({ blob: file, url: URL.createObjectURL(file) })
    setSize(null)
  }

  const pasted = useEffectEvent((files: File[]) => {
    if (!busy) pick(files)
  })

  // Pasting an image anywhere reads it; pasting text into a field still works as usual.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData
      const files = [...(data?.files ?? [])]
      if (!data || !files.some((f) => f.type.startsWith('image/'))) return
      if (isEditable(e.target) && data.types.includes('text/plain')) return
      e.preventDefault()
      pasted(files)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  useEffect(() => {
    if (!runKey || !picture) return
    let alive = true
    const key = runKey
    engine
      .recognize(picture.blob, runMode, (text) => alive && setRun({ key, status: 'running', text }))
      .then(
        (result) => alive && setRun({ key, status: 'done', result }),
        () => alive && setRun({ key, status: 'failed' }),
      )
    return () => {
      alive = false
    }
  }, [runKey, picture, runMode])

  const text = run?.status === 'done' ? run.result.text : run?.status === 'running' ? run.text : ''
  const plain = glm ? tablesToMarkdown(text) : text
  const lines = run?.status === 'done' ? run.result.lines : null

  async function copy() {
    try {
      await navigator.clipboard.writeText(plain)
      toast.add({ title: m.local_ai__ocr_copied(), type: 'success' })
    } catch {
      toast.add({ title: m.local_ai__ocr_copy_failed(), type: 'error' })
    }
  }

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      aria-label={m.local_ai__ocr_choose_image()}
      hidden
      onChange={(e) => {
        pick(e.target.files)
        e.target.value = ''
      }}
    />
  )

  const output =
    run?.status === 'failed' ? (
      <p className="text-destructive text-sm">{m.local_ai__ocr_failed()}</p>
    ) : run?.status === 'done' && !text ? (
      <p className="text-muted-foreground text-sm">{m.local_ai__ocr_nothing()}</p>
    ) : !text ? (
      busy && (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Spinner />
          {m.local_ai__ocr_reading()}
        </div>
      )
    ) : !glm ? (
      <div className="text-sm whitespace-pre-wrap">{text}</div>
    ) : mode === 'formula' ? (
      <pre className="font-mono text-sm whitespace-pre-wrap">{text}</pre>
    ) : (
      <Markdown streaming={busy}>{text}</Markdown>
    )

  return (
    <>
      <PageTitle
        title={entry.title[getLocale()]}
        icon={entryIcons[entry.icon]}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {taskPicker(busy)}
            <ButtonGroup>
              <ModelPicker
                models={OCR_MODELS}
                value={model.id}
                f16={models.f16}
                cached={models.cached}
                disabled={busy || models.loading}
                onChange={(id) => {
                  pickModel(id)
                }}
              />
              <ModelsDialog
                f16={models.f16}
                cached={models.cached}
                disabled={busy || models.loading}
                onRemove={models.remove}
              />
            </ButtonGroup>
          </div>
        }
      />
      {input}
      {status.kind !== 'ready' && (
        <ModelGate
          model={model}
          f16={models.f16}
          status={status}
          compact
          onDownload={download}
          onRetry={retry}
        />
      )}
      {!picture ? (
        <Empty
          className={dragging ? 'border-primary min-h-80 border' : 'min-h-80 border border-dashed'}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            pick(e.dataTransfer.files)
          }}
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ImageUpIcon />
            </EmptyMedia>
            <EmptyTitle>{m.local_ai__ocr_drop_title()}</EmptyTitle>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            <Button onClick={() => fileRef.current?.click()}>
              <ImageIcon data-icon="inline-start" />
              {m.local_ai__ocr_choose_image()}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {glm ? (
              <ToggleGroup
                variant="outline"
                aria-label={m.local_ai__ocr_mode()}
                value={[mode]}
                disabled={busy}
                onValueChange={(value) => value[0] && setMode(value[0] as OcrMode)}
              >
                {MODES.map((item) => (
                  <ToggleGroupItem key={item.value} value={item.value}>
                    {item.label()}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            ) : (
              <Toggle variant="outline" pressed={boxes} onPressedChange={setBoxes}>
                <ScanTextIcon data-icon="inline-start" />
                {m.local_ai__ocr_boxes()}
              </Toggle>
            )}
            <Button
              variant="outline"
              className="ms-auto"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <ImageIcon data-icon="inline-start" />
              {m.local_ai__ocr_change_image()}
            </Button>
          </div>
          <div className="grid items-start gap-4 md:grid-cols-2">
            <div className="bg-muted relative overflow-hidden rounded-3xl">
              <img
                src={picture.url}
                alt=""
                className="block h-auto w-full"
                onLoad={(e) =>
                  setSize({
                    width: e.currentTarget.naturalWidth,
                    height: e.currentTarget.naturalHeight,
                  })
                }
              />
              {boxes && lines && size && (
                <svg
                  aria-hidden
                  viewBox={`0 0 ${size.width} ${size.height}`}
                  className="absolute inset-0 size-full"
                >
                  {lines.map((line, i) => (
                    <rect
                      key={i}
                      x={line.box.x}
                      y={line.box.y}
                      width={line.box.width}
                      height={line.box.height}
                      className="fill-primary/10 stroke-primary"
                      strokeWidth={Math.max(1, size.width / 400)}
                    />
                  ))}
                </svg>
              )}
            </div>
            <div
              className="flex min-h-40 flex-col gap-3 rounded-3xl border p-4"
              aria-live="polite"
              aria-busy={busy}
            >
              <div className="min-h-12 flex-1">{output}</div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {run?.status === 'done' && (
                  <span className="text-muted-foreground me-auto text-xs tabular-nums">
                    {m.local_ai__ocr_seconds({ seconds: (run.result.ms / 1000).toFixed(1) })}
                  </span>
                )}
                {busy && glm ? (
                  <Button variant="outline" size="sm" onClick={() => engine.stop()}>
                    <SquareIcon data-icon="inline-start" />
                    {m.local_ai__ocr_stop()}
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!plain || busy}
                      onClick={() => void copy()}
                    >
                      <CopyIcon data-icon="inline-start" />
                      {m.local_ai__ocr_copy()}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!plain || busy}
                      onClick={() => onSendToChat(plain)}
                    >
                      <MessageSquareIcon data-icon="inline-start" />
                      {m.local_ai__ocr_to_chat()}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
