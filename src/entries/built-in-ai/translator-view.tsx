import { useForm } from '@tanstack/react-form'
import { ArrowLeftRightIcon, DownloadIcon, LanguagesIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import * as v from 'valibot'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Alert, AlertAction, AlertDescription } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Progress } from '@/shared/ui/progress'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Spinner } from '@/shared/ui/spinner'
import { Textarea } from '@/shared/ui/textarea'
import { toast } from '@/shared/ui/toast'

import { isSupported, useAvailability, useDownload } from './availability'
import { errorText } from './labels'
import { languageName, TRANSLATION_LANGUAGES } from './languages'
import { ModelGate } from './model-gate'
import { OutputPanel } from './output-panel'
import { isAbort, readText } from './stream'

const AUTO = 'auto'

const Schema = v.object({ input: v.pipe(v.string(), v.trim(), v.minLength(1, 'required')) })

/** Translator, with the source language detected by the Language Detector when set to auto. */
export function TranslatorView({ onModelChange }: { onModelChange: () => void }) {
  const locale = getLocale()
  const detector = useAvailability(
    isSupported('language-detector') ? () => LanguageDetector.availability() : null,
    'language-detector',
  )
  const canDetect = detector.status === 'available'
  const [target, setTarget] = useState<string>(locale)
  const [chosenSource, setSource] = useState<string>(AUTO)
  const [detected, setDetected] = useState<string | null>(null)
  const source =
    chosenSource === AUTO && !canDetect ? (target === 'en' ? 'zh' : 'en') : chosenSource

  const pair = useAvailability(
    !isSupported('translator')
      ? null
      : source === AUTO
        ? async () => 'available'
        : () => Translator.availability({ sourceLanguage: source, targetLanguage: target }),
    `${source}>${target}`,
  )
  const pack = useDownload(() => {
    pair.recheck()
    onModelChange()
  })

  const instance = useRef<{ key: string; model: Translator } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const [output, setOutput] = useState<{ text: string; streaming: boolean } | null>(null)

  useEffect(
    () => () => {
      abort.current?.abort()
      instance.current?.model.destroy()
    },
    [],
  )

  async function translate(input: string) {
    const controller = new AbortController()
    abort.current = controller
    let from = source
    try {
      if (from === AUTO) {
        const detectorModel = await LanguageDetector.create()
        const [top] = await detectorModel.detect(input, { signal: controller.signal })
        detectorModel.destroy()
        if (!top?.detectedLanguage || top.detectedLanguage === 'und') {
          toast.add({ title: m.built_in_ai__detect_failed(), type: 'error' })
          return
        }
        from = top.detectedLanguage
        setDetected(from)
      }
      if (from === target) {
        setOutput({ text: input, streaming: false })
        return
      }
      const status = await Translator.availability({ sourceLanguage: from, targetLanguage: target })
      if (status === 'unavailable') {
        toast.add({ title: m.built_in_ai__pair_unavailable(), type: 'error' })
        return
      }
      if (status !== 'available') {
        // Downloading needs a fresh click: show the language pack prompt for the detected pair.
        setSource(from)
        return
      }
      const key = `${from}>${target}`
      if (instance.current?.key !== key) {
        instance.current?.model.destroy()
        instance.current = null
        instance.current = {
          key,
          model: await Translator.create({ sourceLanguage: from, targetLanguage: target }),
        }
      }
      setOutput({ text: '', streaming: true })
      await readText(
        instance.current.model.translateStreaming(input, { signal: controller.signal }),
        (text) => setOutput({ text, streaming: true }),
      )
    } catch (error) {
      if (!isAbort(error)) toast.add({ title: m.built_in_ai__run_failed(), type: 'error' })
    } finally {
      setOutput((o) => o && { ...o, streaming: false })
    }
  }

  const form = useForm({
    defaultValues: { input: '' },
    validators: { onSubmit: Schema },
    onSubmit: ({ value }) => translate(value.input),
  })

  const sourceItems = [
    ...(canDetect ? [{ value: AUTO, label: m.built_in_ai__auto_detect() }] : []),
    ...TRANSLATION_LANGUAGES.map((l) => ({ value: l, label: languageName(l, locale) })),
  ]
  const targetItems = TRANSLATION_LANGUAGES.map((l) => ({
    value: l,
    label: languageName(l, locale),
  }))
  const needsPack =
    pack.progress !== null || pair.status === 'downloadable' || pair.status === 'downloading'

  return (
    <ModelGate
      capability="translator"
      status={isSupported('translator') ? 'available' : 'unsupported'}
      progress={null}
      failed={false}
      onDownload={() => {}}
    >
      <div className="flex flex-col gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void form.handleSubmit()
          }}
        >
          <FieldGroup>
            <div className="flex flex-wrap items-end gap-3">
              <Field className="w-48">
                <FieldLabel htmlFor="translator-source">
                  {m.built_in_ai__source_language()}
                </FieldLabel>
                <Select
                  items={sourceItems}
                  value={chosenSource === AUTO && !canDetect ? source : chosenSource}
                  onValueChange={(l) => {
                    if (!l) return
                    setSource(l)
                    setDetected(null)
                  }}
                >
                  <SelectTrigger id="translator-source" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {sourceItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={m.built_in_ai__swap_languages()}
                disabled={source === AUTO}
                onClick={() => {
                  setSource(target)
                  setTarget(source)
                  setDetected(null)
                }}
              >
                <ArrowLeftRightIcon />
              </Button>
              <Field className="w-48">
                <FieldLabel htmlFor="translator-target">
                  {m.built_in_ai__target_language()}
                </FieldLabel>
                <Select items={targetItems} value={target} onValueChange={(l) => l && setTarget(l)}>
                  <SelectTrigger id="translator-target" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {targetItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {needsPack && (
              <Alert>
                <AlertDescription className="row-span-2 flex flex-col gap-2 self-center">
                  {pack.failed ? m.built_in_ai__download_failed() : m.built_in_ai__pack_needed()}
                  {pack.progress !== null && (
                    <Progress
                      value={Math.round(pack.progress * 100)}
                      aria-label={m.built_in_ai__download_progress()}
                    />
                  )}
                </AlertDescription>
                <AlertAction align="center">
                  <Button
                    size="sm"
                    disabled={pack.progress !== null}
                    onClick={() =>
                      pack.download((monitor) =>
                        Translator.create({
                          sourceLanguage: source,
                          targetLanguage: target,
                          monitor,
                        }),
                      )
                    }
                  >
                    {pack.progress !== null ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <DownloadIcon data-icon="inline-start" />
                    )}
                    {m.built_in_ai__download()}
                  </Button>
                </AlertAction>
              </Alert>
            )}
            {pair.status === 'unavailable' && (
              <Alert variant="destructive">
                <AlertDescription>{m.built_in_ai__pair_unavailable()}</AlertDescription>
              </Alert>
            )}
            <form.Field name="input">
              {(field) => {
                const error = errorText(field.state.meta.errors)
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="translator-input" className="sr-only">
                      {m.built_in_ai__translator_input()}
                    </FieldLabel>
                    <Textarea
                      id="translator-input"
                      rows={6}
                      className="max-h-96"
                      placeholder={m.built_in_ai__translator_placeholder()}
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
                    {chosenSource === AUTO && detected && (
                      <FieldDescription>
                        {m.built_in_ai__detected({ language: languageName(detected, locale) })}
                      </FieldDescription>
                    )}
                  </Field>
                )
              }}
            </form.Field>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <Button
                  type="submit"
                  className="self-start"
                  disabled={submitting || needsPack || pair.status === 'unavailable'}
                >
                  {submitting ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <LanguagesIcon data-icon="inline-start" />
                  )}
                  {m.built_in_ai__translate()}
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
        {output && (
          <OutputPanel
            text={output.text}
            streaming={output.streaming}
            onStop={() => abort.current?.abort()}
          >
            <p className="text-sm whitespace-pre-wrap">{output.text}</p>
          </OutputPanel>
        )}
      </div>
    </ModelGate>
  )
}
