import { DownloadIcon, SquareIcon, Volume2Icon } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Alert, AlertDescription } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Field, FieldLabel } from '@/shared/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Slider } from '@/shared/ui/slider'
import { Spinner } from '@/shared/ui/spinner'
import { Textarea } from '@/shared/ui/textarea'

import { engine } from './engine'
import entry from './entry'
import { ModelGate } from './model-gate'
import { ModelPicker } from './model-picker'
import { modelsFor, type TtsModel } from './models'
import { ModelsDialog } from './models-dialog'
import { encodeWav, splitText } from './speech'
import { useTaskModel } from './task-models'
import { type Models, useModel } from './use-model'

const TTS_MODELS = modelsFor('tts')

const SPEED = { min: 0.7, max: 1.6, step: 0.05, initial: 1.05 } as const

/** Text the Model can't read, which it would mangle without a word of warning. */
const HAN = /\p{Script=Han}/u

type Clip = { url: string; ms: number }

function languageName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

function voiceName(voice: string): string {
  const n = voice.slice(1)
  return voice.startsWith('F') ? m.local_ai__tts_female({ n }) : m.local_ai__tts_male({ n })
}

/** The pick if the Model speaks it; else the page's language, or the Model's first. */
function usableLanguage(model: TtsModel, pick: string | null, locale: string): string {
  if (pick && model.languages.includes(pick)) return pick
  return model.languages.includes(locale) ? locale : model.languages[0]!
}

/** The speech synthesis Task: text in, a clip to play or save out. */
export function Tts({
  models,
  taskPicker,
}: {
  models: Models
  taskPicker: (disabled: boolean) => ReactNode
}) {
  const locale = getLocale()
  const [model, pickModel] = useTaskModel('tts')
  const { status, download, retry } = useModel(models, model)
  const [text, setText] = useState('')
  const [pickedLanguage, setLanguage] = useState<string | null>(null)
  const [pickedVoice, setVoice] = useState<string | null>(null)
  const [speed, setSpeed] = useState<number>(SPEED.initial)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [clip, setClip] = useState<Clip | null>(null)
  const [failed, setFailed] = useState(false)
  const language = usableLanguage(model, pickedLanguage, locale)
  const voice = pickedVoice && model.voices.includes(pickedVoice) ? pickedVoice : model.voices[0]!
  const ready = status.kind === 'ready'
  const busy = progress !== null

  // The clip's object URL goes when a new clip replaces it or the view closes.
  useEffect(() => () => void (clip && URL.revokeObjectURL(clip.url)), [clip])

  async function speak() {
    const max = model.maxCharsByLanguage[language] ?? model.maxChars
    const pieces = splitText(text, max)
    if (pieces.length === 0) return
    setFailed(false)
    setProgress({ done: 0, total: pieces.length })
    try {
      const result = await engine.speak(pieces, { language, voice, speed }, (done, total) =>
        setProgress({ done, total }),
      )
      setClip({
        url: URL.createObjectURL(encodeWav(result.audio, result.samplingRate)),
        ms: result.ms,
      })
    } catch {
      setFailed(true)
    } finally {
      setProgress(null)
    }
  }

  const languages = model.languages.map((code) => ({
    value: code,
    label: languageName(code, locale),
  }))
  const voices = model.voices.map((v) => ({ value: v, label: voiceName(v) }))

  return (
    <>
      <PageTitle
        title={entry.title[getLocale()]}
        icon={entryIcons[entry.icon]}
        action={taskPicker(busy)}
        extra={
          <ButtonGroup className="w-full">
            <ModelPicker
              models={TTS_MODELS}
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
        }
      />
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
      <div className="flex flex-wrap items-end gap-4">
        <Field className="w-auto">
          <FieldLabel id="local-ai-tts-language">{m.local_ai__tts_language()}</FieldLabel>
          <Select
            items={languages}
            value={language}
            disabled={busy}
            onValueChange={(code) => code && setLanguage(code)}
          >
            <SelectTrigger aria-labelledby="local-ai-tts-language" className="min-w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {languages.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-auto">
          <FieldLabel id="local-ai-tts-voice">{m.local_ai__tts_voice()}</FieldLabel>
          <Select
            items={voices}
            value={voice}
            disabled={busy}
            onValueChange={(v) => v && setVoice(v)}
          >
            <SelectTrigger aria-labelledby="local-ai-tts-voice" className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {voices.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-48">
          <div className="flex items-center justify-between gap-3">
            <FieldLabel id="local-ai-tts-speed">{m.local_ai__tts_speed()}</FieldLabel>
            <span className="text-muted-foreground text-sm leading-snug tabular-nums">
              {speed.toFixed(2)}×
            </span>
          </div>
          {/* As tall as the selects beside it, so the three line up. */}
          <div className="flex h-9 items-center">
            <Slider
              aria-labelledby="local-ai-tts-speed"
              disabled={busy}
              min={SPEED.min}
              max={SPEED.max}
              step={SPEED.step}
              value={[speed]}
              onValueChange={(value) => {
                const next = Array.isArray(value) ? value[0] : value
                if (typeof next === 'number') setSpeed(next)
              }}
            />
          </div>
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="local-ai-tts-text" className="sr-only">
          {m.local_ai__tts_text()}
        </FieldLabel>
        <Textarea
          id="local-ai-tts-text"
          rows={6}
          className="max-h-96"
          placeholder={m.local_ai__tts_placeholder()}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && ready && !busy) void speak()
          }}
        />
      </Field>
      {HAN.test(text) && (
        <Alert>
          <AlertDescription>{m.local_ai__tts_no_chinese({ name: model.name })}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!ready || busy || !text.trim()} onClick={() => void speak()}>
          {busy ? <Spinner data-icon="inline-start" /> : <Volume2Icon data-icon="inline-start" />}
          {m.local_ai__tts_speak()}
          {progress && progress.total > 1 && (
            <span className="tabular-nums">
              {progress.done}/{progress.total}
            </span>
          )}
        </Button>
        {busy && (
          <Button variant="outline" onClick={() => engine.stop()}>
            <SquareIcon data-icon="inline-start" />
            {m.local_ai__result_stop()}
          </Button>
        )}
        {failed && <p className="text-destructive text-sm">{m.local_ai__tts_failed()}</p>}
      </div>
      {clip && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl border p-4">
          <audio controls autoPlay src={clip.url} className="min-w-0 flex-1" />
          <span className="text-muted-foreground text-xs tabular-nums">
            {m.local_ai__result_seconds({ seconds: (clip.ms / 1000).toFixed(1) })}
          </span>
          <Button
            variant="outline"
            size="sm"
            render={<a href={clip.url} download="speech.wav" />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            {m.local_ai__tts_download()}
          </Button>
        </div>
      )}
    </>
  )
}
