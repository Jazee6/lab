import { describe, expect, test } from 'bun:test'
import path from 'node:path'

import { Glob } from 'bun'
import { getTableName, is } from 'drizzle-orm'
import { SQLiteTable } from 'drizzle-orm/sqlite-core'

import { type EntryMeta, slugToSnake } from '@/shared/registry/define'
import { entryIcons } from '@/shared/registry/icons'

import { ROOT } from './lib/imports'

const exists = (p: string) => Bun.file(path.join(ROOT, p)).exists()
const dirs = (
  await Array.fromAsync(
    new Glob('*/').scan({ cwd: path.join(ROOT, 'src/entries'), onlyFiles: false }),
  )
)
  .map((d) => d.replace(/\/$/, ''))
  .toSorted()

const messages = {
  en: (await Bun.file(path.join(ROOT, 'messages/en.json')).json()) as Record<string, string>,
  zh: (await Bun.file(path.join(ROOT, 'messages/zh.json')).json()) as Record<string, string>,
}
const keys = (locale: 'en' | 'zh', filter: (key: string) => boolean) =>
  Object.keys(messages[locale])
    .filter((k) => k !== '$schema' && filter(k))
    .toSorted()

const entries = new Map<string, EntryMeta>()
for (const dir of dirs) {
  entries.set(dir, (await import(path.join(ROOT, 'src/entries', dir, 'entry.ts'))).default)
}

describe.each(dirs)('entry %s', (dir) => {
  const entry = entries.get(dir) as EntryMeta
  const prefix = `${slugToSnake(dir)}__`

  test('slug matches its directory and is URL-safe', () => {
    expect(entry.slug).toBe(dir)
    expect(entry.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(['p', 'zh']).not.toContain(entry.slug)
  })

  test('route file sits where its visibility says', async () => {
    expect(await exists(`src/routes/p/${dir}.tsx`)).toBe(entry.private)
    expect(await exists(`src/routes/${dir}.tsx`)).toBe(!entry.private)
  })

  test('title and summary are bilingual, createdAt is a date', () => {
    for (const text of [entry.title, entry.summary]) {
      expect(text.en.trim()).not.toBe('')
      expect(text.zh.trim()).not.toBe('')
    }
    expect(entry.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('icon is a known Lucide icon', () => {
    expect(Object.keys(entryIcons)).toContain(entry.icon)
  })

  test('seo overrides, when given, are bilingual', () => {
    for (const text of [entry.seo?.title, entry.seo?.description]) {
      if (!text) continue
      expect(text.en.trim()).not.toBe('')
      expect(text.zh.trim()).not.toBe('')
    }
  })

  test.if(entry.kind === 'tool')('a Tool is listed, tested and fully bilingual', async () => {
    expect(entry.unlisted).toBe(false)
    const tests = await Array.fromAsync(
      new Glob('**/*.test.{ts,tsx}').scan(path.join(ROOT, 'src/entries', dir)),
    )
    expect(tests.length).toBeGreaterThan(0)
    expect(keys('zh', (k) => k.startsWith(prefix))).toEqual(keys('en', (k) => k.startsWith(prefix)))
  })

  test('tables are prefixed with the slug', async () => {
    if (!(await exists(`src/entries/${dir}/schema.ts`))) return
    const schema = await import(path.join(ROOT, 'src/entries', dir, 'schema.ts'))
    for (const value of Object.values(schema)) {
      if (is(value, SQLiteTable)) expect(getTableName(value)).toStartWith(`${slugToSnake(dir)}_`)
    }
  })
})

const isShell = (k: string) => !k.includes('__')

describe('messages', () => {
  test('shell messages exist in both languages', () => {
    expect(keys('zh', isShell)).toEqual(keys('en', isShell))
  })

  test('entry messages use the prefix of an existing entry', () => {
    const prefixes = dirs.map((d) => `${slugToSnake(d)}__`)
    const orphans = [...keys('en', (k) => !isShell(k)), ...keys('zh', (k) => !isShell(k))].filter(
      (k) => !prefixes.some((p) => k.startsWith(p)),
    )
    expect(orphans).toEqual([])
  })
})
