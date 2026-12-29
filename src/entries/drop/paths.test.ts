import { describe, expect, test } from 'bun:test'

import { groupPicked, safeName, safePath } from './paths'

describe('safe paths', () => {
  test('keep ordinary names', () => {
    expect(safeName('report 2026.pdf')).toBe('report 2026.pdf')
    expect(safePath('photos/2026/a.jpg')).toEqual(['photos', '2026', 'a.jpg'])
  })

  test('refuse paths that climb out or are absolute', () => {
    expect(safePath('../etc/passwd')).toBeNull()
    expect(safePath('a/../../b')).toBeNull()
    expect(safePath('/etc/passwd')).toBeNull()
    expect(safePath('a//b')).toBeNull()
    expect(safePath('a\\..\\b')).toBeNull()
    expect(safePath('./a')).toBeNull()
    expect(safePath('')).toBeNull()
  })

  test('replace characters file systems reject', () => {
    expect(safeName('a:b*c?.txt')).toBe('a_b_c_.txt')
    expect(safeName('a/b')).toBe('a_b')
    expect(safeName('name. ')).toBe('name')
    expect(safeName('..')).toBeNull()
    expect(safeName('\x00')).toBe('_')
  })
})

const file = (name: string) => new File(['x'], name)

describe('grouping', () => {
  test('each top-level folder is one Transfer, each loose file another', () => {
    const groups = groupPicked([
      { file: file('a.txt'), path: 'a.txt' },
      { file: file('b.jpg'), path: 'photos/b.jpg' },
      { file: file('c.jpg'), path: 'photos/2026/c.jpg' },
      { file: file('d.txt'), path: 'd.txt' },
    ])
    expect(groups.map((g) => [g.kind, g.name, g.files.map((f) => f.path)])).toEqual([
      ['folder', 'photos', ['b.jpg', '2026/c.jpg']],
      ['file', 'a.txt', ['a.txt']],
      ['file', 'd.txt', ['d.txt']],
    ])
  })
})
