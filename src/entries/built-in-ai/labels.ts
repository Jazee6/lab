import { m } from '@/paraglide/messages.js'

/** Labels for the option values of the writing Capabilities, keyed by the API's own value. */
export const OPTION_LABEL: Record<string, () => string> = {
  formal: m.built_in_ai__opt_formal,
  neutral: m.built_in_ai__opt_neutral,
  casual: m.built_in_ai__opt_casual,
  'more-formal': m.built_in_ai__opt_more_formal,
  'more-casual': m.built_in_ai__opt_more_casual,
  'as-is': m.built_in_ai__opt_as_is,
  markdown: m.built_in_ai__opt_markdown,
  'plain-text': m.built_in_ai__opt_plain_text,
  short: m.built_in_ai__opt_short,
  medium: m.built_in_ai__opt_medium,
  long: m.built_in_ai__opt_long,
  shorter: m.built_in_ai__opt_shorter,
  longer: m.built_in_ai__opt_longer,
  'key-points': m.built_in_ai__opt_key_points,
  tldr: m.built_in_ai__opt_tldr,
  teaser: m.built_in_ai__opt_teaser,
  headline: m.built_in_ai__opt_headline,
}

export const CORRECTION_LABEL: Record<CorrectionType, () => string> = {
  spelling: m.built_in_ai__correction_spelling,
  punctuation: m.built_in_ai__correction_punctuation,
  capitalization: m.built_in_ai__correction_capitalization,
  preposition: m.built_in_ai__correction_preposition,
  'missing-words': m.built_in_ai__correction_missing_words,
  grammar: m.built_in_ai__correction_grammar,
}

/** Field errors from valibot carry a code as their message; this maps it to text. */
export function errorText(errors: readonly unknown[]): string | undefined {
  const code = errors
    .map((e) => (typeof e === 'string' ? e : (e as { message?: string } | undefined)?.message))
    .find(Boolean)
  return code === 'required' ? m.built_in_ai__error_required() : code
}
