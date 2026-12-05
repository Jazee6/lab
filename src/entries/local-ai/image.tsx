import { DownloadIcon, SparklesIcon } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Field, FieldLabel } from '@/shared/ui/field'
import { Skeleton } from '@/shared/ui/skeleton'
import { Spinner } from '@/shared/ui/spinner'
import { Textarea } from '@/shared/ui/textarea'

import { engine } from './engine'
import entry from './entry'
import { ModelGate } from './model-gate'
import { ModelPicker } from './model-picker'
import { modelsFor } from './models'
import { ModelsDialog } from './models-dialog'
import { useTaskModel } from './task-models'
import { type Models, useModel } from './use-model'

const IMAGE_MODELS = modelsFor('image')

const STAGE = [m.local_ai__image_stage_1, m.local_ai__image_stage_2, m.local_ai__image_stage_3]

type Picture = { url: string; ms: number }

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!

/** The image generation Task: a prompt in, a picture out. */
export function ImageView({
  models,
  taskPicker,
}: {
  models: Models
  taskPicker: (disabled: boolean) => ReactNode
}) {
  const [model, pickModel] = useTaskModel('image')
  const { status, download, retry } = useModel(models, model)
  const [prompt, setPrompt] = useState('')
  const [stage, setStage] = useState<number | null>(null)
  const [picture, setPicture] = useState<Picture | null>(null)
  const [failed, setFailed] = useState(false)
  const ready = status.kind === 'ready'
  const busy = stage !== null

  // The picture's object URL goes when a new one replaces it or the view closes.
  useEffect(() => () => void (picture && URL.revokeObjectURL(picture.url)), [picture])

  async function generate() {
    const text = prompt.trim()
    if (!text) return
    setFailed(false)
    setStage(0)
    try {
      const result = await engine.paint(text, randomSeed(), (n) => setStage(n - 1))
      setPicture({ url: URL.createObjectURL(result.image), ms: result.ms })
    } catch {
      setFailed(true)
    } finally {
      setStage(null)
    }
  }

  const canGenerate = ready && !busy && prompt.trim() !== ''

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
                models={IMAGE_MODELS}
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
      <Field>
        <FieldLabel htmlFor="local-ai-image-prompt" className="sr-only">
          {m.local_ai__image_prompt()}
        </FieldLabel>
        <Textarea
          id="local-ai-image-prompt"
          rows={3}
          className="max-h-60"
          placeholder={m.local_ai__image_placeholder()}
          value={prompt}
          disabled={busy}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canGenerate) void generate()
          }}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!canGenerate} onClick={() => void generate()}>
          {busy ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
          {busy ? STAGE[stage]!() : m.local_ai__image_generate()}
        </Button>
        {failed && <p className="text-destructive text-sm">{m.local_ai__image_failed()}</p>}
      </div>
      {busy && !picture && <Skeleton className="aspect-square w-full max-w-xl rounded-3xl" />}
      {picture && (
        <figure className="flex w-full max-w-xl flex-col gap-2">
          <img
            src={picture.url}
            alt={prompt}
            className={`aspect-square w-full rounded-3xl border object-cover ${busy ? 'opacity-50' : ''}`}
          />
          <figcaption className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground text-xs tabular-nums">
              {m.local_ai__result_seconds({ seconds: (picture.ms / 1000).toFixed(1) })}
            </span>
            <Button
              variant="outline"
              size="sm"
              render={<a href={picture.url} download="picture.png" />}
              nativeButton={false}
            >
              <DownloadIcon data-icon="inline-start" />
              {m.local_ai__image_download()}
            </Button>
          </figcaption>
        </figure>
      )}
    </>
  )
}
