import { AudioLinesIcon, FileAudioIcon, MicIcon, SquareIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Alert, AlertDescription } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Spinner } from '@/shared/ui/spinner'

import { decodeAudio, SAMPLE_RATE, splitSpeech, TRANSCRIBE_MAX_SECONDS } from './audio'
import { engine } from './engine'
import entry from './entry'
import { ModelGate } from './model-gate'
import { ModelPicker } from './model-picker'
import { type AsrModel, modelsFor } from './models'
import { ModelsDialog } from './models-dialog'
import type { TranscribeResult } from './protocol'
import { useRecorder } from './recorder'
import { ResultPanel } from './result-panel'
import { useTaskModel } from './task-models'
import { type Models, useModel } from './use-model'

const ASR_MODELS = modelsFor('asr')

type Clip = { blob: Blob; url: string }

/** A transcription of one clip with one Model and language; `key` names which. */
type Run = { key: string } & (
  | { status: 'running'; text: string }
  | { status: 'done'; result: TranscribeResult; truncated: boolean }
  | { status: 'failed' }
)

function languageName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

/**
 * The pick if the Model takes it; else the page's language, or the Model's first. transformers.js
 * can't detect Whisper's language yet (it falls back to English), so there is always a pick.
 */
function usableLanguage(model: AsrModel, pick: string | null, locale: string): string {
  if (pick && model.languages.includes(pick)) return pick
  return model.languages.includes(locale) ? locale : model.languages[0]!
}

/** The speech recognition Task: one recording in, its text out. */
export function Asr({
  models,
  taskPicker,
  onSendToChat,
}: {
  models: Models
  taskPicker: (disabled: boolean) => ReactNode
  onSendToChat: (text: string) => void
}) {
  const locale = getLocale()
  const [model, pickModel] = useTaskModel('asr')
  const { status, download, retry } = useModel(models, model)
  const [clip, setClip] = useState<Clip | null>(null)
  const [pickedLanguage, setLanguage] = useState<string | null>(null)
  const [lastRun, setRun] = useState<Run | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const language = usableLanguage(model, pickedLanguage, locale)
  const ready = status.kind === 'ready'

  function use(blob: Blob) {
    if (clip) URL.revokeObjectURL(clip.url)
    setClip({ blob, url: URL.createObjectURL(blob) })
  }
  const recorder = useRecorder(TRANSCRIBE_MAX_SECONDS, use)

  function pick(files: Iterable<File> | null | undefined) {
    const file = [...(files ?? [])].find(
      (f) => f.type.startsWith('audio/') || f.type.startsWith('video/'),
    )
    if (file) use(file)
  }

  // Transcribe as soon as there is a clip and a loaded Model, and again when the language changes.
  const runKey = clip && ready && !recorder.recording ? `${clip.url}|${model.id}|${language}` : null
  const run: Run | null =
    lastRun?.key === runKey ? lastRun : runKey ? { key: runKey, status: 'running', text: '' } : null
  const busy = run?.status === 'running'

  useEffect(() => {
    if (!runKey || !clip) return
    let alive = true
    const key = runKey
    void (async () => {
      try {
        const samples = await decodeAudio(clip.blob, TRANSCRIBE_MAX_SECONDS)
        const truncated = samples.length >= TRANSCRIBE_MAX_SECONDS * SAMPLE_RATE
        const result = await engine.transcribe(
          splitSpeech(samples),
          language,
          (text) => alive && setRun({ key, status: 'running', text }),
        )
        if (alive) setRun({ key, status: 'done', result, truncated })
      } catch {
        if (alive) setRun({ key, status: 'failed' })
      }
    })()
    return () => {
      alive = false
    }
  }, [runKey, clip, language])

  const text = run?.status === 'done' ? run.result.text : run?.status === 'running' ? run.text : ''
  const options = model.languages.map((code) => ({
    value: code,
    label: languageName(code, locale),
  }))

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept="audio/*,video/*"
      aria-label={m.local_ai__asr_choose_audio()}
      hidden
      onChange={(e) => {
        pick(e.target.files)
        e.target.value = ''
      }}
    />
  )

  const recordButton = (
    <Button
      variant={recorder.recording ? 'destructive' : 'outline'}
      disabled={busy}
      onClick={() => (recorder.recording ? recorder.stop() : void recorder.start())}
    >
      {recorder.recording ? (
        <SquareIcon data-icon="inline-start" />
      ) : (
        <MicIcon data-icon="inline-start" />
      )}
      {recorder.recording ? m.local_ai__asr_stop_recording() : m.local_ai__asr_record()}
    </Button>
  )

  const output =
    run?.status === 'failed' ? (
      <p className="text-destructive text-sm">{m.local_ai__asr_failed()}</p>
    ) : run?.status === 'done' && !text ? (
      <p className="text-muted-foreground text-sm">{m.local_ai__asr_nothing()}</p>
    ) : text ? (
      <div className="flex flex-col gap-2">
        <p className="text-sm whitespace-pre-wrap">{text}</p>
        {busy && <Spinner />}
      </div>
    ) : (
      busy && (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Spinner />
          {m.local_ai__asr_transcribing()}
        </div>
      )
    )

  return (
    <>
      <PageTitle
        title={entry.title[getLocale()]}
        icon={entryIcons[entry.icon]}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {taskPicker(busy || recorder.recording)}
            <ButtonGroup>
              <ModelPicker
                models={ASR_MODELS}
                value={model.id}
                f16={models.f16}
                cached={models.cached}
                disabled={busy || models.loading}
                onChange={pickModel}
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
      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={options}
          value={language}
          disabled={busy}
          onValueChange={(code) => code && setLanguage(code)}
        >
          <SelectTrigger aria-label={m.local_ai__asr_language()} className="min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {clip && (
          <div className="ms-auto flex gap-2">
            {recordButton}
            <Button
              variant="outline"
              disabled={busy || recorder.recording}
              onClick={() => fileRef.current?.click()}
            >
              <FileAudioIcon data-icon="inline-start" />
              {m.local_ai__asr_change_audio()}
            </Button>
          </div>
        )}
      </div>
      {!clip ? (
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
              <AudioLinesIcon />
            </EmptyMedia>
            <EmptyTitle>{m.local_ai__asr_drop_title()}</EmptyTitle>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            <Button disabled={recorder.recording} onClick={() => fileRef.current?.click()}>
              <FileAudioIcon data-icon="inline-start" />
              {m.local_ai__asr_choose_audio()}
            </Button>
            {recordButton}
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          <audio controls src={clip.url} className="w-full" />
          {run?.status === 'done' && run.truncated && (
            <Alert>
              <AlertDescription>
                {m.local_ai__asr_truncated({ minutes: TRANSCRIBE_MAX_SECONDS / 60 })}
              </AlertDescription>
            </Alert>
          )}
          <ResultPanel
            text={text}
            busy={busy}
            ms={run?.status === 'done' ? run.result.ms : null}
            onStop={() => engine.stop()}
            onSendToChat={onSendToChat}
          >
            {output}
          </ResultPanel>
        </div>
      )}
    </>
  )
}
