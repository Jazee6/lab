import { describe, expect, test } from 'bun:test'

import { LOCALE_COOKIE } from './options'
import { localeRedirectTarget, localeScript } from './redirect'

function target(href: string, languages: string[], cookie = '') {
  const url = new URL(href, 'https://lab.test')
  return localeRedirectTarget(url, cookie, languages, LOCALE_COOKIE)
}

describe('localeRedirectTarget', () => {
  const zh = ['zh-CN', 'zh', 'en']

  test('sends a Chinese browser from / to /zh', () => {
    expect(target('/', zh)).toBe('/zh')
  })
  test('keeps path, query and fragment', () => {
    expect(target('/drop?x=1#key', zh)).toBe('/zh/drop?x=1#key')
  })
  test('the first of en/zh in the language list wins', () => {
    expect(target('/', ['fr', 'zh-TW', 'en'])).toBe('/zh')
    expect(target('/', ['en-US', 'zh-CN'])).toBeNull()
    expect(target('/', ['fr-FR'])).toBeNull()
    expect(target('/', [])).toBeNull()
  })
  test('a manual choice wins over the browser', () => {
    expect(target('/', zh, `theme=dark; ${LOCALE_COOKIE}=en`)).toBeNull()
    expect(target('/hello', ['en'], `${LOCALE_COOKIE}=zh`)).toBe('/zh/hello')
  })
  test('never redirects prefixed URLs', () => {
    expect(target('/zh', ['en'], `${LOCALE_COOKIE}=en`)).toBeNull()
    expect(target('/zh/hello', zh)).toBeNull()
  })
})

describe('localeScript', () => {
  test('is self-contained and calls location.replace with the target', () => {
    const calls: string[] = []
    const location = {
      pathname: '/drop',
      search: '',
      hash: '#k',
      replace: (u: string) => calls.push(u),
    }
    const run = new Function('location', 'document', 'navigator', localeScript)
    run(location, { cookie: '' }, { languages: ['zh-CN'] })
    expect(calls).toEqual(['/zh/drop#k'])
  })
})
