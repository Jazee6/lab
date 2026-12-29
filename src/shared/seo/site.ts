export const SITE_URL = 'https://lab.vuiki.com'
export const SITE_NAME = 'Lab'

export const LOCALES = ['en', 'zh'] as const
export type Locale = (typeof LOCALES)[number]

/** BCP 47 tags for hreflang and JSON-LD; the Chinese content is Simplified Chinese. */
export const LANGUAGE_TAG: Record<Locale, string> = { en: 'en', zh: 'zh-Hans' }
export const OG_LOCALE: Record<Locale, string> = { en: 'en_US', zh: 'zh_CN' }

/**
 * The URL path a page has in `locale`, in the form the site serves with a 200 (no trailing slash,
 * Chinese homepage at /zh). Kept free of the Paraglide runtime so build scripts can use it too;
 * a test pins it to the router's own localization.
 */
export function localizedPath(path: string, locale: Locale): string {
  if (locale === 'en') return path
  return path === '/' ? '/zh' : `/zh${path}`
}

export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path}`
}

/** Social card rendered at build time for a page; `key` is an Entry's slug or "home". */
export function ogImageUrl(key: string, locale: Locale): string {
  return absoluteUrl(`/og/${key}.${locale}.png`)
}
