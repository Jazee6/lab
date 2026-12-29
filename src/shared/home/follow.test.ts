import { expect, test } from 'bun:test'

import { followedRow } from './follow'

/** Ten 100px rows starting 400px down a 1500px page, seen through a 700px window. */
const at = (scrolled: number) =>
  followedRow(
    Array.from({ length: 10 }, (_, i) => ({
      top: 400 + i * 100 - scrolled,
      bottom: 500 + i * 100 - scrolled,
    })),
    { top: 300, bottom: 700, scrolled, scrollable: 800 },
  )

test('nothing is followed at the top or on a page that does not scroll', () => {
  expect(at(0)).toBeNull()
  expect(
    followedRow([{ top: 0, bottom: 10 }], { top: 0, bottom: 700, scrolled: 0, scrollable: 0 }),
  ).toBeNull()
})

test('scrolling visits every row in order, ending on the last', () => {
  const visited = new Set(Array.from({ length: 80 }, (_, i) => at((i + 1) * 10)))
  expect([...visited]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
})
