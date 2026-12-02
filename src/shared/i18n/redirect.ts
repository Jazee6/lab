import { LOCALE_COOKIE } from './options'

type Location = { pathname: string; search: string; hash: string }

/**
 * Where a Chinese-preferring visitor of an unprefixed page should go: its /zh twin, or null.
 * A manual choice (the locale cookie) wins over the browser's language list; /zh URLs never move.
 *
 * Pages are prerendered static files the Worker never sees, so this runs in the browser before
 * first paint (see localeScript). It must stay self-contained: no imports, no outer variables.
 */
export function localeRedirectTarget(
  location: Location,
  cookie: string,
  languages: readonly string[],
  cookieName: string,
): string | null {
  const path = location.pathname
  if (path === '/zh' || path.startsWith('/zh/')) return null
  let locale: string | undefined
  for (const part of cookie.split(';')) {
    const [key, value] = part.trim().split('=')
    if (key === cookieName && (value === 'en' || value === 'zh')) locale = value
  }
  if (!locale) {
    for (const tag of languages) {
      const base = tag.toLowerCase().split('-')[0]
      if (base === 'zh' || base === 'en') {
        locale = base
        break
      }
    }
  }
  if (locale !== 'zh') return null
  return (path === '/' ? '/zh' : `/zh${path}`) + location.search + location.hash
}

/** Inline head script; keeps the URL fragment, which holds the Clipboard and Drop keys. */
export const localeScript = `(() => {
  const target = (${localeRedirectTarget.toString()})(location, document.cookie, navigator.languages ?? [navigator.language], ${JSON.stringify(LOCALE_COOKIE)})
  if (target) location.replace(target)
})()`
