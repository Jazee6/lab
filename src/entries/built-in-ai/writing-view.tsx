import { useForm } from '@tanstack/react-form'
import { SparklesIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import * as v from 'valibot'

import { m } from '@/paraglide/messages.js'
import { Markdown } from '@/shared/ai/markdown'
import { Button } from '@/shared/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { Spinner } from '@/shared/ui/spinner'
import { Textarea } from '@/shared/ui/textarea'
import { toast } from '@/shared/ui/toast'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import { checkLanguage, isSupported, useAvailability, useDownload } from './availability'
import { errorText, OPTION_LABEL } from './labels'
import { LanguageFallbackAlert, LanguageSelect, useModelLanguage } from './language'
import { ModelGate } from './model-gate'
import { OutputPanel } from './output-panel'
import { isAbort, readText } from './stream'

export type WritingCapability = 'writer' | 'rewriter' | 'summarizer'

type Options = Record<string, string>
type Model = Writer | Rewriter | Summarizer

type Spec = {
  options: { name: string; label: () => string; values: readonly string[] }[]
  inputLabel: () => string
  inputPlaceholder: () => string
  create: (options: Options, language: string, monitor?: CreateMonitorCallback) => Promise<Model>
  run: (
    model: Model,
    input: string,
    context: string | undefined,
    signal: AbortSignal,
  ) => ReadableStream<string>
}

const languages = (language: string) => ({
  expectedInputLanguages: [language],
  expectedContextLanguages: [language],
  outputLanguage: language,
})

const SPECS: Record<WritingCapability, Spec> = {
  writer: {
    options: [
      { name: 'tone', label: m.built_in_ai__tone, values: ['neutral', 'formal', 'casual'] },
      { name: 'length', label: m.built_in_ai__length, values: ['short', 'medium', 'long'] },
      { name: 'format', label: m.built_in_ai__format, values: ['markdown', 'plain-text'] },
    ],
    inputLabel: m.built_in_ai__writer_input,
    inputPlaceholder: m.built_in_ai__writer_placeholder,
    create: (o, language, monitor) =>
      Writer.create({
        tone: o.tone as WriterTone,
        length: o.length as WriterLength,
        format: o.format as WriterFormat,
        ...languages(language),
        monitor,
      }),
    run: (model, input, context, signal) =>
      (model as Writer).writeStreaming(input, { context, signal }),
  },
  rewriter: {
    options: [
      {
        name: 'tone',
        label: m.built_in_ai__tone,
        values: ['as-is', 'more-formal', 'more-casual'],
      },
      { name: 'length', label: m.built_in_ai__length, values: ['as-is', 'shorter', 'longer'] },
      { name: 'format', label: m.built_in_ai__format, values: ['as-is', 'markdown', 'plain-text'] },
    ],
    inputLabel: m.built_in_ai__rewriter_input,
    inputPlaceholder: m.built_in_ai__rewriter_placeholder,
    create: (o, language, monitor) =>
      Rewriter.create({
        tone: o.tone as RewriterTone,
        length: o.length as RewriterLength,
        format: o.format as RewriterFormat,
        ...languages(language),
        monitor,
      }),
    run: (model, input, context, signal) =>
      (model as Rewriter).rewriteStreaming(input, { context, signal }),
  },
  summarizer: {
    options: [
      {
        name: 'type',
        label: m.built_in_ai__type,
        values: ['key-points', 'tldr', 'teaser', 'headline'],
      },
      { name: 'length', label: m.built_in_ai__length, values: ['short', 'medium', 'long'] },
      { name: 'format', label: m.built_in_ai__format, values: ['markdown', 'plain-text'] },
    ],
    inputLabel: m.built_in_ai__summarizer_input,
    inputPlaceholder: m.built_in_ai__summarizer_placeholder,
    create: (o, language, monitor) =>
      Summarizer.create({
        type: o.type as SummarizerType,
        length: o.length as SummarizerLength,
        format: o.format as SummarizerFormat,
        ...languages(language),
        monitor,
      }),
    run: (model, input, context, signal) =>
      (model as Summarizer).summarizeStreaming(input, { context, signal }),
  },
}

const Schema = v.object({
  input: v.pipe(v.string(), v.trim(), v.minLength(1, 'required')),
  context: v.string(),
})

/** Writer, Rewriter and Summarizer share one layout: options, input, then the streamed output. */
export function WritingView({
  capability,
  onModelChange,
}: {
  capability: WritingCapability
  onModelChange: () => void
}) {
  const spec = SPECS[capability]
  const model = useModelLanguage(capability)
  const language = model.language
  const [options, setOptions] = useState<Options>(() =>
    Object.fromEntries(spec.options.map((o) => [o.name, o.values[0]!])),
  )
  const availability = useAvailability(
    !isSupported(capability)
      ? null
      : model.languages === null
        ? () => new Promise<Availability>(() => {})
        : language
          ? () => checkLanguage(capability, language)
          : async () => 'unavailable',
    `${capability}:${language ?? (model.languages === null ? '?' : '-')}`,
  )
  const { progress, failed, download } = useDownload(() => {
    availability.recheck()
    onModelChange()
  })

  const instance = useRef<{ key: string; model: Model } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const [output, setOutput] = useState<{ text: string; streaming: boolean } | null>(null)

  useEffect(
    () => () => {
      abort.current?.abort()
      instance.current?.model.destroy()
    },
    [],
  )

  async function generate(input: string, context: string) {
    if (!language) return
    const controller = new AbortController()
    abort.current = controller
    setOutput({ text: '', streaming: true })
    try {
      const key = JSON.stringify([options, language])
      if (instance.current?.key !== key) {
        instance.current?.model.destroy()
        instance.current = null
        instance.current = { key, model: await spec.create(options, language) }
      }
      await readText(
        spec.run(instance.current.model, input, context.trim() || undefined, controller.signal),
        (text) => setOutput({ text, streaming: true }),
      )
    } catch (error) {
      if (!isAbort(error)) toast.add({ title: m.built_in_ai__run_failed(), type: 'error' })
    } finally {
      setOutput((o) => o && { ...o, streaming: false })
    }
  }

  const form = useForm({
    defaultValues: { input: '', context: '' },
    validators: { onSubmit: Schema },
    onSubmit: ({ value }) => generate(value.input, value.context),
  })

  return (
    <ModelGate
      capability={capability}
      status={availability.status}
      progress={progress}
      failed={failed}
      onDownload={() => language && download((monitor) => spec.create(options, language, monitor))}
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
            <div className="flex flex-wrap gap-6">
              {spec.options.map((option) => (
                <Field key={option.name} className="w-auto">
                  <FieldLabel>{option.label()}</FieldLabel>
                  <ToggleGroup
                    variant="outline-solid"
                    value={[options[option.name]!]}
                    onValueChange={(value) =>
                      value[0] && setOptions((o) => ({ ...o, [option.name]: value[0]! }))
                    }
                  >
                    {option.values.map((value) => (
                      <ToggleGroupItem key={value} value={value}>
                        {OPTION_LABEL[value]?.() ?? value}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>
              ))}
              <div className="min-w-40">
                <LanguageSelect id={`${capability}-language`} model={model} />
              </div>
            </div>
            <form.Field name="input">
              {(field) => {
                const error = errorText(field.state.meta.errors)
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor={`${capability}-input`}>{spec.inputLabel()}</FieldLabel>
                    <Textarea
                      id={`${capability}-input`}
                      rows={6}
                      className="max-h-96"
                      placeholder={spec.inputPlaceholder()}
                      value={field.state.value}
                      aria-invalid={error ? true : undefined}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault()
                          void form.handleSubmit()
                        }
                      }}
                    />
                    {error && <FieldError>{error}</FieldError>}
                  </Field>
                )
              }}
            </form.Field>
            <form.Field name="context">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={`${capability}-context`}>
                    {m.built_in_ai__context_label()}
                  </FieldLabel>
                  <Input
                    id={`${capability}-context`}
                    placeholder={m.built_in_ai__context_placeholder()}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
            <Button type="submit" className="self-start" disabled={output?.streaming}>
              {output?.streaming ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <SparklesIcon data-icon="inline-start" />
              )}
              {m.built_in_ai__generate()}
            </Button>
          </FieldGroup>
        </form>
        {output && (
          <OutputPanel
            text={output.text}
            streaming={output.streaming}
            onStop={() => abort.current?.abort()}
          >
            {options.format === 'plain-text' ? (
              <p className="text-sm whitespace-pre-wrap">{output.text}</p>
            ) : (
              <Markdown streaming={output.streaming}>{output.text}</Markdown>
            )}
          </OutputPanel>
        )}
      </div>
    </ModelGate>
  )
}
