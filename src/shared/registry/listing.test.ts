import { expect, test } from 'bun:test'

import { defineEntry, type EntryMeta } from './define'
import { listEntries } from './listing'

const base = {
  kind: 'experiment',
  private: false,
  unlisted: false,
  icon: 'send',
  title: { en: 'T', zh: 'T' },
  summary: { en: 'S', zh: 'S' },
} as const

const entries: EntryMeta[] = [
  defineEntry({ ...base, slug: 'old', createdAt: '2026-01-01' }),
  defineEntry({ ...base, slug: 'new', createdAt: '2026-06-01' }),
  defineEntry({ ...base, slug: 'secret', private: true, createdAt: '2026-03-01' }),
  defineEntry({ ...base, slug: 'hidden', unlisted: true, createdAt: '2026-03-01' }),
]

test('visitors see public, listed entries, newest first', () => {
  expect(listEntries(entries, { isOwner: false }).map((e) => e.slug)).toEqual(['new', 'old'])
})

test('the Owner also sees Private entries, never Unlisted ones', () => {
  const list = listEntries(entries, { isOwner: true })
  expect(list.map((e) => e.slug)).toEqual(['new', 'secret', 'old'])
  expect(list.find((e) => e.slug === 'secret')?.path).toBe('/p/secret')
})

test('list items do not carry fields the client does not need', () => {
  const [item] = listEntries(entries, { isOwner: false })
  expect(Object.keys(item ?? {}).toSorted()).toEqual(
    ['icon', 'kind', 'path', 'private', 'slug', 'summary', 'title'].toSorted(),
  )
})
