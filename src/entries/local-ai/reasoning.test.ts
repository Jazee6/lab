import { describe, expect, test } from 'bun:test'

import { splitReasoning } from './reasoning'

describe('think-tag', () => {
  test('a thinking reply starts inside the reasoning', () => {
    expect(splitReasoning('Let me see', 'think-tag', true)).toEqual({
      reasoning: 'Let me see',
      text: '',
      thinking: true,
    })
  })

  test('splits at </think> and drops end tokens', () => {
    expect(splitReasoning('hmm\n</think>\n\nHello!<|im_end|>', 'think-tag', true)).toEqual({
      reasoning: 'hmm',
      text: 'Hello!',
      thinking: false,
    })
  })

  test('hides a closing tag split across chunks', () => {
    expect(splitReasoning('hmm</thi', 'think-tag', true).reasoning).toBe('hmm')
  })

  test('without thinking everything is the reply', () => {
    expect(splitReasoning('Hi there', 'think-tag', false)).toEqual({
      reasoning: '',
      text: 'Hi there',
      thinking: false,
    })
  })

  test('tolerates an opening tag the Model writes itself', () => {
    expect(splitReasoning('<think>a</think>b', 'think-tag', false)).toEqual({
      reasoning: 'a',
      text: 'b',
      thinking: false,
    })
  })
})

describe('channel', () => {
  test('reads the thought channel', () => {
    expect(
      splitReasoning('<|channel>thought\nPlan<channel|>Answer<turn|>', 'channel', true),
    ).toEqual({ reasoning: 'Plan', text: 'Answer', thinking: false })
  })

  test('is still thinking before the channel closes', () => {
    expect(splitReasoning('<|channel>thought\nPla', 'channel', true)).toEqual({
      reasoning: 'Pla',
      text: '',
      thinking: true,
    })
  })

  test('holds back a channel marker that has only started', () => {
    expect(splitReasoning('<|chan', 'channel', true).text).toBe('')
  })

  test('a reply without a channel is plain text', () => {
    expect(splitReasoning('Answer<eos>', 'channel', false)).toEqual({
      reasoning: '',
      text: 'Answer',
      thinking: false,
    })
  })
})
