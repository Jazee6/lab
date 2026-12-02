import { expect, test } from 'bun:test'

import { formatBytes, percent } from './format'

test('sizes use decimal units', () => {
  expect(formatBytes(0, 'en')).toBe('0 byte')
  expect(formatBytes(1500, 'en')).toBe('1.5 kB')
  expect(formatBytes(2_000_000_000, 'en')).toBe('2 GB')
})

test('percent reaches 100 only at the end', () => {
  expect(percent(0, 10)).toBe(0)
  expect(percent(9_999, 10_000)).toBe(99)
  expect(percent(10, 10)).toBe(100)
  expect(percent(0, 0)).toBe(100)
})
