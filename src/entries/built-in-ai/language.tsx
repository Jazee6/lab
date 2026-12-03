import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Alert, AlertDescription } from '@/shared/ui/alert'
import { Field, FieldLabel } from '@/shared/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'

import { checkLanguage, isSupported } from './availability'
import type { Capability } from './capabilities'
import { languageName, MODEL_LANGUAGES, pickLanguage, probeLanguages } from './languages'

export type ModelLanguage = {
  /** Supported languages; null while probing. */
  languages: string[] | null
  language: string | undefined
  setLanguage: (language: string) => void
}

/** The languages a Capability's model supports here, and the one in use (the locale when possible). */
export function useModelLanguage(
  capability: Capability,
  candidates: readonly string[] = MODEL_LANGUAGES,
): ModelLanguage {
  const [found, setFound] = useState<string[] | null>(null)
  const [chosen, setChosen] = useState<string>()

  useEffect(() => {
    if (!isSupported(capability)) return
    let alive = true
    void probeLanguages(candidates, (l) => checkLanguage(capability, l)).then(
      (result) => alive && setFound(result),
    )
    return () => {
      alive = false
    }
  }, [capability, candidates])

  const languages = isSupported(capability) ? found : []
  const language =
    chosen && languages?.includes(chosen)
      ? chosen
      : languages
        ? pickLanguage(getLocale(), languages)
        : undefined
  return { languages, language, setLanguage: setChosen }
}

export function LanguageSelect({ id, model }: { id: string; model: ModelLanguage }) {
  const locale = getLocale()
  const languages = model.languages ?? []
  if (languages.length < 2 || !model.language) return null
  return (
    <Field>
      <FieldLabel htmlFor={id}>{m.built_in_ai__language()}</FieldLabel>
      <Select
        items={languages.map((l) => ({ value: l, label: languageName(l, locale) }))}
        value={model.language}
        onValueChange={(l) => l && model.setLanguage(l)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {languages.map((l) => (
              <SelectItem key={l} value={l}>
                {languageName(l, locale)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

/** Says so when the model can't work in the page's language and another one is used instead. */
export function LanguageFallbackAlert({ model }: { model: ModelLanguage }) {
  const locale = getLocale()
  if (!model.languages || !model.language || model.languages.includes(locale)) return null
  return (
    <Alert>
      <AlertDescription>
        {m.built_in_ai__language_fallback({
          wanted: languageName(locale, locale),
          used: languageName(model.language, locale),
        })}
      </AlertDescription>
    </Alert>
  )
}
