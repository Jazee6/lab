import { describe, expect, test } from 'bun:test'

import {
  fitStart,
  type LocalMessage,
  replyLimit,
  toChatMessages,
  turnStarts,
  unsupportedKinds,
} from './conversation'
import { findModel } from './models'

const qwen = findModel('qwen3.5-0.8b', 'chat')!
const lfm = findModel('lfm3-1.7b', 'chat')!
const image = new Blob(['i'], { type: 'image/png' })
const audio = new Blob(['a'], { type: 'audio/wav' })
const samples = new Float32Array([0.5])

const messages: LocalMessage[] = [
  {
    id: 'u1',
    role: 'user',
    text: 'Look',
    attachments: [
      { id: 'a1', kind: 'image', name: 'cat.png', blob: image },
      { id: 'a2', kind: 'audio', name: 'note.wav', blob: audio },
    ],
  },
  { id: 'r1', role: 'assistant', text: 'A cat.', reasoning: 'It has whiskers.', attachments: [] },
  { id: 'u2', role: 'user', text: 'Sure?', attachments: [] },
]

test('unsupportedKinds lists what the Model cannot see', () => {
  expect(unsupportedKinds(messages, qwen)).toEqual(['audio'])
  expect(unsupportedKinds(messages, lfm)).toEqual(['image', 'audio'])
  expect(unsupportedKinds(messages.slice(1), lfm)).toEqual([])
})

describe('toChatMessages', () => {
  test('keeps only accepted attachments and drops reasoning', async () => {
    const chat = await toChatMessages(messages, qwen, async () => samples)
    expect(chat).toEqual([
      { role: 'user', text: 'Look', images: [image], audio: [] },
      { role: 'assistant', text: 'A cat.', images: [], audio: [] },
      { role: 'user', text: 'Sure?', images: [], audio: [] },
    ])
  })

  test('a text-only Model gets text only', async () => {
    const chat = await toChatMessages(messages, lfm, async () => samples)
    expect(chat[0]).toEqual({ role: 'user', text: 'Look', images: [], audio: [] })
  })
})

test('turnStarts finds each user message', () => {
  expect(turnStarts([{ role: 'user' }, { role: 'assistant' }, { role: 'user' }])).toEqual([0, 2])
})

/** Five messages of 100 tokens each, counted from `start`. */
const count = async (start: number) => (5 - start) * 100

describe('fitStart', () => {
  // Messages: user, assistant, user, assistant, user; each costs 100 tokens.
  const starts = turnStarts([
    { role: 'user' },
    { role: 'assistant' },
    { role: 'user' },
    { role: 'assistant' },
    { role: 'user' },
  ])

  test('keeps everything when it fits', async () => {
    expect(await fitStart(starts, count, 100, 1000)).toBe(0)
  })

  test('drops whole turns, oldest first, never starting on a reply', async () => {
    expect(await fitStart(starts, count, 100, 450)).toBe(2)
    expect(await fitStart(starts, count, 100, 250)).toBe(4)
  })

  test('gives up when the last turn alone is too long', async () => {
    expect(await fitStart(starts, count, 100, 150)).toBeNull()
  })
})

test('replyLimit leaves at least half the budget for the prompt', () => {
  expect(replyLimit(4096, 4096)).toBe(2048)
  expect(replyLimit(1024, 8192)).toBe(1024)
})
