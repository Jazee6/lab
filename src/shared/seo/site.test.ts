import { describe, expect, test } from 'bun:test'

import { localizeUrl } from '@/paraglide/runtime.js'

import { LOCALES, localizedPath } from './site'

describe('localizedPath', () => {
  test.each(['/', '/qr-code', '/p', '/p/notes'])('matches the router for %s', (path) => {
    for (const locale of LOCALES) {
      const url = localizeUrl(new URL(path, 'https://lab.vuiki.com'), { locale })
      // Same fix-up as the router's output rewrite (src/router.tsx).
      const expected = url.pathname === '/zh/' ? '/zh' : url.pathname
      expect(localizedPath(path, locale)).toBe(expected)
    }
  })
})
