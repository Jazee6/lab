import { LOCALE_COOKIE } from './options'

type Locale = 'en' | 'zh'

function readCookie(header: string | null, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return undefined
}

/** The highest-weighted of en/zh in Accept-Language; ties and absence fall back to en. */
export function localeFromAcceptLanguage(header: string | null): Locale {
  let en = 0
  let zh = 0
  for (const part of header?.split(',') ?? []) {
    const [tag = '', ...params] = part.trim().toLowerCase().split(';')
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
    const weight = q ? Number(q.slice(2)) || 0 : 1
    const base = tag.split('-')[0]
    if (base === 'zh') zh = Math.max(zh, weight)
    if (base === 'en') en = Math.max(en, weight)
  }
  return zh > en ? 'zh' : 'en'
}

/** A manual choice (cookie) wins over the browser preference. */
export function preferredLocale(request: Request): Locale {
  const cookie = readCookie(request.headers.get('cookie'), LOCALE_COOKIE)
  if (cookie === 'en' || cookie === 'zh') return cookie
  return localeFromAcceptLanguage(request.headers.get('accept-language'))
}

/**
 * Sends Chinese-preferring visitors of an unprefixed page to its /zh twin.
 * Only page navigations are redirected; prefixed URLs, server functions and files never are.
 */
export function preferredLocaleRedirect(request: Request): Response | null {
  if (request.method !== 'GET') return null
  if (!request.headers.get('accept')?.includes('text/html')) return null
  const url = new URL(request.url)
  const path = url.pathname
  if (path === '/zh' || path.startsWith('/zh/')) return null
  if (path.startsWith('/_')) return null
  if (/\.[a-z0-9]+$/i.test(path)) return null
  if (preferredLocale(request) !== 'zh') return null
  const target = (path === '/' ? '/zh' : `/zh${path}`) + url.search
  return new Response(null, {
    status: 302,
    headers: { location: target, vary: 'Accept-Language, Cookie' },
  })
}
