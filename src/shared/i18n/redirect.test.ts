import { describe, expect, test } from 'bun:test'

import { localeFromAcceptLanguage, preferredLocaleRedirect } from './redirect'

function page(path: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Request(`https://lab.test${path}`, {
    method,
    headers: { accept: 'text/html,application/xhtml+xml', ...headers },
  })
}

describe('localeFromAcceptLanguage', () => {
  test.each([
    ['zh-CN,zh;q=0.9,en;q=0.8', 'zh'],
    ['en-US,en;q=0.9,zh;q=0.8', 'en'],
    ['zh-TW', 'zh'],
    ['fr-FR,fr;q=0.9', 'en'],
    ['', 'en'],
  ] as const)('%p → %p', (header, locale) => {
    expect(localeFromAcceptLanguage(header)).toBe(locale)
  })
})

describe('preferredLocaleRedirect', () => {
  const zh = { 'accept-language': 'zh-CN,zh;q=0.9' }

  test('sends a Chinese browser from / to /zh', () => {
    const res = preferredLocaleRedirect(page('/', zh))
    expect(res?.status).toBe(302)
    expect(res?.headers.get('location')).toBe('/zh')
  })
  test('keeps path and query', () => {
    expect(preferredLocaleRedirect(page('/hello?x=1', zh))?.headers.get('location')).toBe(
      '/zh/hello?x=1',
    )
  })
  test('a manual English choice wins over the browser', () => {
    expect(preferredLocaleRedirect(page('/', { ...zh, cookie: 'PARAGLIDE_LOCALE=en' }))).toBeNull()
  })
  test('a manual Chinese choice wins over the browser', () => {
    const res = preferredLocaleRedirect(page('/', { cookie: 'PARAGLIDE_LOCALE=zh' }))
    expect(res?.headers.get('location')).toBe('/zh')
  })
  test('never redirects prefixed URLs', () => {
    expect(preferredLocaleRedirect(page('/zh', { cookie: 'PARAGLIDE_LOCALE=en' }))).toBeNull()
    expect(preferredLocaleRedirect(page('/zh/hello', zh))).toBeNull()
  })
  test('ignores English browsers', () => {
    expect(preferredLocaleRedirect(page('/', { 'accept-language': 'en-US' }))).toBeNull()
  })
  test('ignores non-page requests', () => {
    expect(preferredLocaleRedirect(page('/_serverFn/abc', zh))).toBeNull()
    expect(preferredLocaleRedirect(page('/assets/app.js', zh))).toBeNull()
    expect(preferredLocaleRedirect(page('/', zh, 'POST'))).toBeNull()
    expect(preferredLocaleRedirect(page('/', { ...zh, accept: 'application/json' }))).toBeNull()
  })
})
