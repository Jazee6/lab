import { describe, expect, test } from 'bun:test'

import { type Control, locate, parseControl, totalSize } from './wire'

const id = crypto.randomUUID()

describe('control messages', () => {
  test('accepts offers and positions', () => {
    const offer: Control = {
      type: 'offer',
      id,
      kind: 'folder',
      name: 'photos',
      files: [{ path: 'a/b.jpg', size: 3, type: 'image/jpeg', lastModified: 1 }],
    }
    expect(parseControl(JSON.stringify(offer))).toEqual(offer)
    expect(parseControl(JSON.stringify({ type: 'accept', id, position: 5 }))).toEqual({
      type: 'accept',
      id,
      position: 5,
    })
  })

  test('rejects malformed ones', () => {
    expect(parseControl('{')).toBeNull()
    expect(parseControl(JSON.stringify({ type: 'accept', id, position: -1 }))).toBeNull()
    expect(parseControl(JSON.stringify({ type: 'accept', id: 'x', position: 1 }))).toBeNull()
    expect(
      parseControl(JSON.stringify({ type: 'offer', id, kind: 'file', name: 'a', files: [] })),
    ).toBeNull()
  })
})

describe('positions', () => {
  const files = [{ size: 3 }, { size: 0 }, { size: 2 }]

  test('map to a file and an offset, skipping empty files', () => {
    expect(totalSize(files)).toBe(5)
    expect(locate(files, 0)).toEqual({ index: 0, offset: 0 })
    expect(locate(files, 2)).toEqual({ index: 0, offset: 2 })
    expect(locate(files, 3)).toEqual({ index: 2, offset: 0 })
    expect(locate(files, 4)).toEqual({ index: 2, offset: 1 })
    expect(locate(files, 5)).toEqual({ index: 3, offset: 0 })
  })
})
