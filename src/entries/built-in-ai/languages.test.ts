import { describe, expect, test } from 'bun:test'

import { pickLanguage, probeLanguages } from './languages'

describe('pickLanguage', () => {
  test('prefers the requested language', () => {
    expect(pickLanguage('ja', ['en', 'ja'])).toBe('ja')
  })
  test('falls back to English', () => {
    expect(pickLanguage('zh', ['ja', 'en'])).toBe('en')
  })
  test('falls back to the first supported language without English', () => {
    expect(pickLanguage('zh', ['ja', 'fr'])).toBe('ja')
  })
  test('is undefined when nothing is supported', () => {
    expect(pickLanguage('zh', [])).toBeUndefined()
  })
})

describe('probeLanguages', () => {
  test('drops unavailable and failing languages, keeping order', async () => {
    const result = await probeLanguages(['en', 'zh', 'ja', 'fr'], async (l) => {
      if (l === 'fr') throw new Error('boom')
      return l === 'zh' ? 'unavailable' : 'downloadable'
    })
    expect(result).toEqual(['en', 'ja'])
  })
})
