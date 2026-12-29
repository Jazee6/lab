import { describe, expect, test } from 'bun:test'

import { newSessionKey } from './crypto'
import { forget, MAX_RECENT, parseRecent, remember } from './recent-sessions'

describe('recent sessions', () => {
  test('parse only valid entries', () => {
    const key = newSessionKey()
    const raw = JSON.stringify([{ key, openedAt: 1 }, { key: 'bad', openedAt: 2 }, null])
    expect(parseRecent(raw)).toEqual([{ key, openedAt: 1 }])
    expect(parseRecent('nope')).toEqual([])
    expect(parseRecent(null)).toEqual([])
  })

  test('remember moves to the front, dedupes and caps', () => {
    const keys = Array.from({ length: MAX_RECENT + 2 }, newSessionKey)
    let list = keys.reduce((l, k, i) => remember(l, k, i), parseRecent(null))
    expect(list).toHaveLength(MAX_RECENT)
    list = remember(list, keys.at(-3) as string, 100)
    expect(list[0]?.key).toBe(keys.at(-3) as string)
    expect(list.filter((s) => s.key === keys.at(-3))).toHaveLength(1)
    expect(forget(list, keys.at(-3) as string).some((s) => s.key === keys.at(-3))).toBe(false)
  })
})
