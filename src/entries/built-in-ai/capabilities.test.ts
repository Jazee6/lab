import { expect, test } from 'bun:test'

import { parseCapability } from './capabilities'

test('parseCapability accepts known Capabilities only', () => {
  expect(parseCapability('writer')).toBe('writer')
  expect(parseCapability('language-detector')).toBe('language-detector')
  expect(parseCapability('tool')).toBeUndefined()
  expect(parseCapability(undefined)).toBeUndefined()
})
