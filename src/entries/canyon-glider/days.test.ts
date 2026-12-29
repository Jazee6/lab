import { expect, test } from 'bun:test'

import { CALLSIGN_SIZES, callsignText } from './callsign'
import { isOpen, oldestKept, parseSeed, randomSeed, utcDay } from './days'

const at = (time: string) => Date.parse(time)

test('days follow UTC', () => {
  expect(utcDay(at('2026-12-29T23:59:59Z'))).toBe('2026-12-29')
  expect(utcDay(at('2026-12-30T07:00:00+08:00'))).toBe('2026-12-29')
})

test('a Leaderboard stays open ten minutes past midnight', () => {
  expect(isOpen('2026-12-29', at('2026-12-29T12:00:00Z'))).toBe(true)
  expect(isOpen('2026-12-29', at('2026-12-30T00:09:00Z'))).toBe(true)
  expect(isOpen('2026-12-29', at('2026-12-30T00:11:00Z'))).toBe(false)
  expect(isOpen('2026-12-30', at('2026-12-29T23:59:00Z'))).toBe(false)
})

test('Leaderboards are kept for 30 days', () => {
  expect(oldestKept(at('2026-12-31T12:00:00Z'))).toBe('2026-12-01')
})

test('seeds from the URL are checked', () => {
  expect(parseSeed(randomSeed())).toBeDefined()
  expect(parseSeed('2026-12-29')).toBe('2026-12-29')
  expect(parseSeed('A b')).toBeUndefined()
  expect(parseSeed('x'.repeat(25))).toBeUndefined()
  expect(parseSeed(5)).toBeUndefined()
})

test('every Callsign reads well in both languages', () => {
  const seen = { en: new Set<string>(), zh: new Set<string>() }
  for (let a = 0; a < CALLSIGN_SIZES[0]; a++) {
    for (let b = 0; b < CALLSIGN_SIZES[1]; b++) {
      seen.en.add(callsignText([a, b], 'en'))
      seen.zh.add(callsignText([a, b], 'zh'))
    }
  }
  expect(seen.en.size).toBe(CALLSIGN_SIZES[0] * CALLSIGN_SIZES[1])
  expect(seen.zh.size).toBe(seen.en.size)
  expect(callsignText([8, 8], 'en')).toBe('Coral Falcon')
  expect(callsignText([8, 8], 'zh')).toBe('珊瑚猎隼')
})
