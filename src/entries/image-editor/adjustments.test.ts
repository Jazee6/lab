import { describe, expect, test } from 'bun:test'

import { currentLook, isNeutral, lookValues, NEUTRAL } from './adjustments'

describe('Looks', () => {
  test('a Look is recognised only while its values are untouched', () => {
    const mono = lookValues('mono')
    expect(mono.saturation).toBe(-100)
    expect(currentLook(mono)).toBe('mono')
    expect(currentLook({ ...mono, exposure: 5 })).toBeNull()
    expect(currentLook(NEUTRAL)).toBeNull()
    expect(isNeutral(NEUTRAL)).toBe(true)
  })
})
