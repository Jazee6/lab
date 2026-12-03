/** Languages the built-in language model may support; which ones it does is probed at runtime. */
export const MODEL_LANGUAGES = ['en', 'zh', 'ja', 'es', 'de', 'fr'] as const

/** Languages offered by the Translator; each pair's availability is checked when chosen. */
export const TRANSLATION_LANGUAGES = [
  'en',
  'zh',
  'zh-Hant',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'ru',
  'ar',
  'hi',
  'vi',
  'th',
  'id',
  'tr',
  'nl',
  'pl',
  'uk',
] as const

/** The preferred language when supported, else English, else whatever is supported. */
export function pickLanguage(preferred: string, supported: readonly string[]): string | undefined {
  if (supported.includes(preferred)) return preferred
  if (supported.includes('en')) return 'en'
  return supported[0]
}

/** Keeps the candidates whose check doesn't say "unavailable" (or throw), in order. */
export async function probeLanguages(
  candidates: readonly string[],
  check: (language: string) => Promise<Availability>,
): Promise<string[]> {
  const results = await Promise.all(
    candidates.map((language) =>
      Promise.resolve()
        .then(() => check(language))
        .catch((): Availability => 'unavailable'),
    ),
  )
  return candidates.filter((_, i) => results[i] !== 'unavailable')
}

export function languageName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}
