import { expect, test } from 'bun:test'

import { encodeWav, joinClips, splitText } from './speech'

test('keeps short text whole', () => {
  expect(splitText('Hello there. How are you?', 300)).toEqual(['Hello there. How are you?'])
})

test('packs sentences into pieces under the limit', () => {
  const pieces = splitText('One two three. Four five six. Seven eight nine.', 30)
  expect(pieces).toEqual(['One two three. Four five six.', 'Seven eight nine.'])
  expect(pieces.every((p) => p.length <= 30)).toBe(true)
})

test('cuts an overlong sentence at a comma or space', () => {
  const pieces = splitText('alpha beta gamma, delta epsilon zeta eta theta', 20)
  expect(pieces.every((p) => p.length <= 20)).toBe(true)
  expect(pieces.join(' ')).toBe('alpha beta gamma, delta epsilon zeta eta theta')
})

test('joins clips with silence between them', () => {
  const out = joinClips([new Float32Array([1, 1]), new Float32Array([2])], 2, 1)
  expect([...out]).toEqual([1, 1, 0, 0, 2])
})

test('writes a WAV header and 16-bit samples', async () => {
  const wav = encodeWav(new Float32Array([0, 1, -1]), 44_100)
  const view = new DataView(await wav.arrayBuffer())
  expect(wav.size).toBe(50)
  expect(view.getUint32(24, true)).toBe(44_100)
  expect(view.getInt16(46, true)).toBe(0x7fff)
  expect(view.getInt16(48, true)).toBe(-0x8000)
})
