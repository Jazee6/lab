import { expect, test } from 'bun:test'

import { DEFAULT_SETTINGS, parseSettings } from './settings'

test('parseSettings fills defaults for missing or wrong values', () => {
  expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
  expect(parseSettings({ temperature: 'hot', thinking: true })).toEqual({
    ...DEFAULT_SETTINGS,
    thinking: true,
  })
})

test('parseSettings drops a Model that left the catalog and clamps numbers', () => {
  expect(parseSettings({ modelId: 'gone', topK: 1000, temperature: -1 })).toEqual({
    ...DEFAULT_SETTINGS,
    topK: 100,
    temperature: 0,
  })
})
