import { describe, expect, test } from 'bun:test'

import { type BaseMessage, inputKinds, TITLE_MAX, titleFrom } from './conversation'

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
  const blob = new Blob(['x'])
  const messages: BaseMessage[] = [
    {
      id: 'm1',
      role: 'user',
      text: '',
      attachments: [{ id: 'a1', kind: 'audio', name: 'a', blob }],
    },
    {
      id: 'm2',
      role: 'user',
      text: '',
      attachments: [{ id: 'a2', kind: 'image', name: 'b', blob }],
    },
    { id: 'm3', role: 'assistant', text: 'ok', attachments: [] },
  ]
  expect(inputKinds(messages)).toEqual(['image', 'audio'])
  expect(inputKinds([messages[2]!])).toEqual([])
})
