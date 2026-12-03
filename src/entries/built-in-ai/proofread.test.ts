import { describe, expect, test } from 'bun:test'

import { applyAll, toSegments } from './proofread'

const fix = (startIndex: number, endIndex: number, correction: string): ProofreadCorrection => ({
  startIndex,
  endIndex,
  correction,
})

describe('toSegments', () => {
  test('splits text around corrections, in index order', () => {
    const input = 'I has a apple'
    const segments = toSegments(input, [fix(6, 7, 'an'), fix(2, 5, 'have')])
    expect(segments).toEqual([
      { kind: 'text', text: 'I ' },
      { kind: 'correction', original: 'has', correction: 'have', types: [] },
      { kind: 'text', text: ' ' },
      { kind: 'correction', original: 'a', correction: 'an', types: [] },
      { kind: 'text', text: ' apple' },
    ])
    expect(applyAll(segments)).toBe('I have an apple')
  })

  test('supports insertions', () => {
    expect(applyAll(toSegments('Hello world', [fix(5, 5, ',')]))).toBe('Hello, world')
  })

  test('ignores overlapping and out-of-range corrections', () => {
    const segments = toSegments('abcdef', [fix(1, 4, 'X'), fix(2, 3, 'Y'), fix(5, 99, 'Z')])
    expect(applyAll(segments)).toBe('aXef')
  })

  test('returns no segments for empty input', () => {
    expect(toSegments('', [])).toEqual([])
  })
})
