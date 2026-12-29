import { describe, expect, test } from 'bun:test'

import { newBoardKey } from './crypto'
import { forget, MAX_RECENT, parseRecent, remember } from './recent-boards'

describe('recent boards', () => {
  test('remember moves a Board to the front without duplicates', () => {
    const [a, b] = [newBoardKey(), newBoardKey()]
    let list = remember([], a, 1)
    list = remember(list, b, 2)
    list = remember(list, a, 3)
    expect(list).toEqual([
      { key: a, openedAt: 3 },
      { key: b, openedAt: 2 },
    ])
    expect(forget(list, a)).toEqual([{ key: b, openedAt: 2 }])
  })

  test('keeps at most MAX_RECENT', () => {
    let list = remember([], newBoardKey(), 0)
    for (let i = 1; i <= MAX_RECENT + 3; i++) list = remember(list, newBoardKey(), i)
    expect(list).toHaveLength(MAX_RECENT)
    expect(list[0]?.openedAt).toBe(MAX_RECENT + 3)
  })

  test('parse ignores corrupt storage', () => {
    const key = newBoardKey()
    expect(parseRecent(null)).toEqual([])
    expect(parseRecent('{oops')).toEqual([])
    expect(parseRecent('{"key":1}')).toEqual([])
    expect(
      parseRecent(JSON.stringify([{ key, openedAt: 1 }, { key: 'bad', openedAt: 2 }, null])),
    ).toEqual([{ key, openedAt: 1 }])
  })
})
