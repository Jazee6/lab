import { describe, expect, test } from 'bun:test'

import {
  inputKinds,
  type StoredMessage,
  TITLE_MAX,
  titleFrom,
  toInitialPrompts,
} from './conversation'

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

describe('titleFrom', () => {
  test('collapses whitespace', () => {
    expect(titleFrom('  hello\n  world ')).toBe('hello world')
  })
  test('cuts long text with an ellipsis', () => {
    const title = titleFrom('字'.repeat(100))
    expect([...title]).toHaveLength(TITLE_MAX)
    expect(title.endsWith('…')).toBe(true)
  })
})

test('inputKinds lists the attachment kinds used', () => {
  expect(inputKinds(messages)).toEqual(['image', 'audio'])
  expect(inputKinds([messages[1]!])).toEqual([])
})

describe('toInitialPrompts', () => {
  const buffer = new ArrayBuffer(1)
  const values = new Map<string, LanguageModelMessageValue>([['a2', buffer]])

  test('puts the system prompt first and keeps attachments before text', () => {
    expect(toInitialPrompts({ systemPrompt: ' Be brief. ', messages }, values)).toEqual([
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
    expect(toInitialPrompts({ systemPrompt: '  ', messages: [messages[1]!] }, values)).toEqual([
      { role: 'assistant', content: 'A cat.' },
    ])
  })
})
