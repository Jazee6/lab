import { describe, expect, test } from 'bun:test'

import { applyClipEvent, MAX_CIPHER_BYTES, MAX_CLIPS, parseClientMessage } from './protocol'

const IV = 'AAAAAAAAAAAAAAAA'
const chars = (bytes: number) => Math.ceil((bytes * 4) / 3)
const clip = (id: string, at: number) => ({ id, at })
const addOfSize = (bytes: number) =>
  parseClientMessage(JSON.stringify({ type: 'add', iv: IV, ct: 'A'.repeat(chars(bytes)) }))
const CT = 'A'.repeat(22)

describe('parseClientMessage', () => {
  test('accepts every command', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'add', iv: IV, ct: CT }))).toEqual({
      type: 'add',
      iv: IV,
      ct: CT,
    })
    const id = crypto.randomUUID()
    expect(parseClientMessage(JSON.stringify({ type: 'delete', id }))).toEqual({
      type: 'delete',
      id,
    })
    expect(parseClientMessage('{"type":"clear"}')).toEqual({ type: 'clear' })
    const hello = { type: 'hello' as const, boardId: 'A'.repeat(22) }
    expect(parseClientMessage(JSON.stringify(hello))).toEqual(hello)
    expect(parseClientMessage(JSON.stringify({ ...hello, boardId: 'short' }))).toBeNull()
  })

  test('rejects malformed input', () => {
    for (const raw of [
      'not json',
      '{"type":"drop"}',
      JSON.stringify({ type: 'add', iv: 'short', ct: CT }),
      JSON.stringify({ type: 'add', iv: IV, ct: 'not base64!' + CT }),
      JSON.stringify({ type: 'delete', id: '1' }),
      new ArrayBuffer(8),
    ]) {
      expect(parseClientMessage(raw)).toBeNull()
    }
  })

  test('enforces the ciphertext size limit', () => {
    expect(addOfSize(MAX_CIPHER_BYTES)).not.toBeNull()
    expect(addOfSize(MAX_CIPHER_BYTES + 1)).toBeNull()
  })
})

describe('applyClipEvent', () => {
  test('keeps clips newest first and unique', () => {
    let clips = applyClipEvent([], { type: 'snapshot', clips: [clip('a', 1), clip('b', 2)] })
    expect(clips.map((c) => c.id)).toEqual(['b', 'a'])
    clips = applyClipEvent(clips, { type: 'added', clip: clip('c', 3) })
    clips = applyClipEvent(clips, { type: 'added', clip: clip('c', 3) })
    expect(clips.map((c) => c.id)).toEqual(['c', 'b', 'a'])
    clips = applyClipEvent(clips, { type: 'deleted', id: 'b' })
    expect(clips.map((c) => c.id)).toEqual(['c', 'a'])
    expect(applyClipEvent(clips, { type: 'cleared' })).toEqual([])
  })

  test('drops the oldest beyond the limit', () => {
    const many = Array.from({ length: MAX_CLIPS }, (_, i) => clip(String(i), i))
    const clips = applyClipEvent(many, { type: 'added', clip: clip('new', MAX_CLIPS) })
    expect(clips).toHaveLength(MAX_CLIPS)
    expect(clips[0]?.id).toBe('new')
    expect(clips.some((c) => c.id === '0')).toBe(false)
  })
})
