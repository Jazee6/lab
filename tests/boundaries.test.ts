import { describe, expect, test } from 'bun:test'
import path from 'node:path'

import { Glob } from 'bun'

import type { EntryMeta } from '@/shared/registry/define'

import { importSpecifiers, resolveSpecifier, ROOT, SRC, unguardedServerFns } from './lib/imports'

const rel = (file: string) => path.relative(ROOT, file)
const files = (await Array.fromAsync(new Glob('src/**/*.{ts,tsx}').scan(ROOT)))
  .filter((f) => !f.startsWith('src/paraglide/') && f !== 'src/routeTree.gen.ts')
  .map((f) => path.join(ROOT, f))

type Edge = { from: string; to: string; specifier: string }
const edges: Edge[] = []
for (const file of files) {
  for (const specifier of importSpecifiers(await Bun.file(file).text())) {
    const to = resolveSpecifier(file, specifier)
    if (to) edges.push({ from: file, to, specifier })
  }
}

const inside = (file: string, dir: string) => file.startsWith(path.join(SRC, dir) + path.sep)
const entryOf = (file: string) =>
  inside(file, 'entries') ? path.relative(path.join(SRC, 'entries'), file).split(path.sep)[0] : null
const describeEdge = (e: Edge) => `${rel(e.from)} → ${e.specifier}`

describe('import boundaries', () => {
  test('entries only import themselves, src/shared and the generated messages', () => {
    const bad = edges.filter((e) => {
      const entry = entryOf(e.from)
      if (!entry) return false
      return !(entryOf(e.to) === entry || inside(e.to, 'shared') || inside(e.to, 'paraglide'))
    })
    expect(bad.map(describeEdge)).toEqual([])
  })

  test('src/shared never imports entries or routes', () => {
    const bad = edges.filter(
      (e) => inside(e.from, 'shared') && (inside(e.to, 'entries') || inside(e.to, 'routes')),
    )
    expect(bad.map(describeEdge)).toEqual([])
  })

  test('a route only imports the entry with its own slug; src/server.ts only worker.ts', () => {
    const bad = edges.filter((e) => {
      const target = entryOf(e.to)
      if (!target || entryOf(e.from)) return false
      if (rel(e.from) === path.join('src', 'server.ts')) {
        return !/entries\/[^/]+\/worker(\.ts)?$/.test(e.to)
      }
      if (!inside(e.from, 'routes')) return true
      return path.basename(e.from).replace(/\.tsx?$/, '') !== target
    })
    expect(bad.map(describeEdge)).toEqual([])
  })

  test('routes under /p never import entry.ts, so Private metadata stays out of the client bundle', () => {
    const bad = edges.filter(
      (e) => inside(e.from, path.join('routes', 'p')) && /entries\/[^/]+\/entry(\.ts)?$/.test(e.to),
    )
    expect(bad.map(describeEdge)).toEqual([])
  })

  test('only the registry server functions read the full registry', () => {
    const bad = edges.filter(
      (e) =>
        /registry\.server(\.ts)?$/.test(e.to) &&
        rel(e.from) !== path.join('src', 'shared', 'registry', 'functions.ts'),
    )
    expect(bad.map(describeEdge)).toEqual([])
  })
})

const privateDirs: string[] = []
for (const file of await Array.fromAsync(new Glob('src/entries/*/entry.ts').scan(ROOT))) {
  const meta = (await import(path.join(ROOT, file))).default as EntryMeta
  if (meta.private) privateDirs.push(path.dirname(path.join(ROOT, file)))
}

describe('Private entries', () => {
  test('every server function is guarded by ownerOnly', async () => {
    const bad: string[] = []
    for (const file of files.filter((f) => privateDirs.some((d) => f.startsWith(d + path.sep)))) {
      if (unguardedServerFns(await Bun.file(file).text()) > 0) bad.push(rel(file))
    }
    expect(bad).toEqual([])
  })
})

describe('guard helpers', () => {
  test('find imports of every form', () => {
    const source = [
      "import a from './a'",
      "import type { B } from '@/b'",
      "import { c,\n d } from 'pkg'",
      "export * from '../e'",
      "import './side-effect.css'",
      "const f = await import('./f')",
    ].join('\n')
    expect(importSpecifiers(source)).toEqual([
      './a',
      '@/b',
      'pkg',
      '../e',
      './side-effect.css',
      './f',
    ])
  })

  test('detect server functions without ownerOnly', () => {
    const guarded = "createServerFn({ method: 'POST' }).middleware([ownerOnly]).handler(() => 1)"
    const unguarded = "createServerFn({ method: 'GET' }).handler(() => 1)"
    const other = 'createServerFn().middleware([logging]).handler(() => 1)'
    expect(unguardedServerFns(guarded)).toBe(0)
    expect(unguardedServerFns(unguarded)).toBe(1)
    expect(unguardedServerFns([guarded, unguarded, other].join('\n'))).toBe(2)
  })
})
