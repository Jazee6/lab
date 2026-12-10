import { describe, expect, test } from 'bun:test'

import { formatBytes, formatChange, percentChange } from './size'

describe('formatBytes', () => {
  test('uses decimal units with one decimal below 100', () => {
    expect(formatBytes(999, 'en')).toBe('999 B')
    expect(formatBytes(1500, 'en')).toBe('1.5 KB')
    expect(formatBytes(123_456_789, 'en')).toBe('123 MB')
  })
})

describe('percentChange', () => {
  test('rounds to a signed whole percentage, and is 0 without a size before', () => {
    expect(percentChange(1000, 370)).toBe(-63)
    expect(percentChange(1000, 1040)).toBe(4)
    expect(percentChange(0, 10)).toBe(0)
    expect(formatChange(1000, 370, 'en')).toBe('-63%')
    expect(formatChange(1000, 1000, 'en')).toBe('0%')
  })
})
