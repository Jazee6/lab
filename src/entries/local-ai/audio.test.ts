import { expect, test } from 'bun:test'

import { joinSpeech, splitSpeech } from './audio'

const RATE = 100

test('keeps a short recording whole', () => {
  expect(splitSpeech(new Float32Array(10 * RATE).fill(0.5), RATE)).toHaveLength(1)
})

test('cuts a long recording at the pause near each piece end', () => {
  const samples = new Float32Array(60 * RATE).fill(0.5)
  // A pause at 26 s, inside the window before the 28 s limit.
  samples.fill(0, 26 * RATE, 26 * RATE + 10)
  const pieces = splitSpeech(samples, RATE)
  expect(pieces[0]!.length).toBeGreaterThanOrEqual(26 * RATE)
  expect(pieces[0]!.length).toBeLessThanOrEqual(26 * RATE + 10)
  expect(pieces.every((p) => p.length <= 28 * RATE)).toBe(true)
  expect(pieces.reduce((n, p) => n + p.length, 0)).toBe(samples.length)
})

test('joins with spaces, but not between Chinese characters', () => {
  expect(joinSpeech(['Hello there.', ' How are you? '])).toBe('Hello there. How are you?')
  expect(joinSpeech(['今天天气', '很好。'])).toBe('今天天气很好。')
  expect(joinSpeech(['第二天早上,', '城市又恢复了'])).toBe('第二天早上,城市又恢复了')
  expect(joinSpeech(['他说', '"你好"'])).toBe('他说"你好"')
  expect(joinSpeech(['用 WebGPU', '运行', '', 'models'])).toBe('用 WebGPU 运行 models')
})
