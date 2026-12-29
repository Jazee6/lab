import { useForm } from '@tanstack/react-form'
import { CheckCheckIcon, SpellCheckIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import * as v from 'valibot'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Spinner } from '@/shared/ui/spinner'
import { Textarea } from '@/shared/ui/textarea'
import { toast } from '@/shared/ui/toast'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip'

import { checkLanguage, isSupported, useAvailability, useDownload } from './availability'
import { CORRECTION_LABEL, errorText } from './labels'
import { LanguageFallbackAlert, LanguageSelect, useModelLanguage } from './language'
import { ModelGate } from './model-gate'
import { applyAll, type Segment, toSegments } from './proofread'

const Schema = v.object({ input: v.pipe(v.string(), v.trim(), v.minLength(1, 'required')) })

const createProofreader = (language: string, monitor?: CreateMonitorCallback) =>
  Proofreader.create({ expectedInputLanguages: [language], includeCorrectionTypes: true, monitor })

/** Proofreader: corrections highlighted in place, with one click to accept them all. */
export function ProofreaderView({ onModelChange }: { onModelChange: () => void }) {
  const model = useModelLanguage('proofreader')
  const language = model.language
  const availability = useAvailability(
    !isSupported('proofreader')
      ? null
      : model.languages === null
        ? () => new Promise<Availability>(() => {})
        : language
          ? () => checkLanguage('proofreader', language)
          : async () => 'unavailable',
    `proofreader:${language ?? (model.languages === null ? '?' : '-')}`,
  )
  const { progress, failed, download } = useDownload(() => {
    availability.recheck()
    onModelChange()
  })

  const instance = useRef<{ language: string; model: Proofreader } | null>(null)
  const [segments, setSegments] = useState<Segment[] | null>(null)

  useEffect(() => () => instance.current?.model.destroy(), [])

  async function proofread(input: string) {
    if (!language) return
    try {
      if (instance.current?.language !== language) {
        instance.current?.model.destroy()
        instance.current = null
        instance.current = { language, model: await createProofreader(language) }
      }
      const result = await instance.current.model.proofread(input)
      setSegments(toSegments(input, result.corrections))
    } catch {
      toast.add({ title: m.built_in_ai__run_failed(), type: 'error' })
    }
  }

  const form = useForm({
    defaultValues: { input: '' },
    validators: { onSubmit: Schema },
    onSubmit: ({ value }) => proofread(value.input),
  })

  const corrections = segments?.filter((s) => s.kind === 'correction').length ?? 0

  return (
    <ModelGate
      capability="proofreader"
      status={availability.status}
      progress={progress}
      failed={failed}
      onDownload={() => language && download((monitor) => createProofreader(language, monitor))}
    >
      <div className="flex flex-col gap-6">
        <LanguageFallbackAlert model={model} />
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void form.handleSubmit()
          }}
        >
          <FieldGroup>
            <div className="max-w-48">
              <LanguageSelect id="proofreader-language" model={model} />
            </div>
            <form.Field name="input">
              {(field) => {
                const error = errorText(field.state.meta.errors)
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="proofreader-input" className="sr-only">
                      {m.built_in_ai__proofreader_input()}
                    </FieldLabel>
                    <Textarea
                      id="proofreader-input"
                      rows={6}
                      className="max-h-96"
                      placeholder={m.built_in_ai__proofreader_placeholder()}
                      value={field.state.value}
                      aria-invalid={error ? true : undefined}
                      onBlur={field.handleBlur}
                      onChange={(e) => {
                        field.handleChange(e.target.value)
                        setSegments(null)
                      }}
                    />
                    {error && <FieldError>{error}</FieldError>}
                  </Field>
                )
              }}
            </form.Field>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <Button type="submit" className="self-start" disabled={submitting}>
                  {submitting ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <SpellCheckIcon data-icon="inline-start" />
                  )}
                  {m.built_in_ai__proofread()}
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
        {segments && (
          <div className="flex flex-col gap-3 rounded-3xl border p-4" aria-live="polite">
            {corrections === 0 ? (
              <p className="text-muted-foreground text-sm">{m.built_in_ai__no_corrections()}</p>
            ) : (
              <>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">
                  {segments.map((segment, i) =>
                    segment.kind === 'text' ? (
                      <span key={i}>{segment.text}</span>
                    ) : (
                      <CorrectionMark key={i} segment={segment} />
                    ),
                  )}
                </p>
                <Button
                  size="sm"
                  className="self-end"
                  onClick={() => {
                    form.setFieldValue('input', applyAll(segments))
                    setSegments(null)
                  }}
                >
                  <CheckCheckIcon data-icon="inline-start" />
                  {m.built_in_ai__accept_all({ count: corrections })}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </ModelGate>
  )
}

function CorrectionMark({ segment }: { segment: Extract<Segment, { kind: 'correction' }> }) {
  const mark = (
    <span className="rounded-md">
      {segment.original && <del className="text-muted-foreground">{segment.original}</del>}
      <ins className="bg-primary/10 text-primary rounded-md px-0.5 no-underline">
        {segment.correction}
      </ins>
    </span>
  )
  if (segment.types.length === 0) return mark
  return (
    <Tooltip>
      <TooltipTrigger render={mark} />
      <TooltipContent>{segment.types.map((t) => CORRECTION_LABEL[t]()).join(' · ')}</TooltipContent>
    </Tooltip>
  )
}
