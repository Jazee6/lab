import { describe, expect, test } from 'bun:test'

import { type StoredMessage, toInitialPrompts } from './conversation'

const image = new Blob(['x'], { type: 'image/png' })
const audio = new Blob(['y'], { type: 'audio/wav' })

const messages: StoredMessage[] = [
  {
    id: 'm1',
    role: 'user',
    text: 'What is this?',
    attachments: [{ id: 'a1', kind: 'image', name: 'cat.png', blob: image }],
  },
  { id: 'm2', role: 'assistant', text: 'A cat.', attachments: [] },
  {
    id: 'm3',
    role: 'user',
    text: '',
    attachments: [{ id: 'a2', kind: 'audio', name: 'note.wav', blob: audio }],
  },
]

describe('toInitialPrompts', () => {
  const buffer = new ArrayBuffer(1)
  const values = new Map<string, LanguageModelMessageValue>([['a2', buffer]])

  test('puts the system prompt first and keeps attachments before text', () => {
    expect(toInitialPrompts(' Be brief. ', messages, values)).toEqual([
      { role: 'system', content: 'Be brief.' },
      {
        role: 'user',
        content: [
          { type: 'image', value: image },
          { type: 'text', value: 'What is this?' },
        ],
      },
      { role: 'assistant', content: 'A cat.' },
      { role: 'user', content: [{ type: 'audio', value: buffer }] },
    ])
  })

  test('omits an empty system prompt', () => {
    expect(toInitialPrompts('  ', [messages[1]!], values)).toEqual([
      { role: 'assistant', content: 'A cat.' },
    ])
  })
})
