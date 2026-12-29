import { describe, expect, test } from 'bun:test'

import { fourcc, u32be } from './bytes'
import { colorants, colourKind, D50, displayP3Profile, isP3Profile, isSrgbProfile } from './icc'
import { srgbProfile } from './testing'

describe('colourKind', () => {
  test('an RGB profile wins over nclx; an sRGB one counts as untagged', () => {
    expect(colourKind({ icc: displayP3Profile() })).toBe('icc')
    expect(colourKind({ icc: srgbProfile() })).toBe('srgb')
    expect(isSrgbProfile(displayP3Profile())).toBe(false)
  })

  test('CMYK and grey profiles must be converted', () => {
    const cmyk = displayP3Profile().slice()
    cmyk.set([0x43, 0x4d, 0x59, 0x4b], 16)
    expect(colourKind({ icc: cmyk })).toBe('other')
    const gray = displayP3Profile().slice()
    gray.set([0x47, 0x52, 0x41, 0x59], 16)
    expect(colourKind({ icc: gray })).toBe('other')
  })

  test('an unreadable profile is converted rather than written back', () => {
    expect(
      colourKind({ icc: new Uint8Array(1), nclx: { primaries: 9, transfer: 16, matrix: 9 } }),
    ).toBe('other')
  })

  test('classifies nclx', () => {
    expect(colourKind({})).toBe('srgb')
    expect(colourKind({ nclx: { primaries: 1, transfer: 13, matrix: 6 } })).toBe('srgb')
    expect(colourKind({ nclx: { primaries: 2, transfer: 2, matrix: 2 } })).toBe('srgb')
    expect(colourKind({ nclx: { primaries: 12, transfer: 13, matrix: 6 } })).toBe('p3')
    expect(colourKind({ nclx: { primaries: 9, transfer: 16, matrix: 9 } })).toBe('other')
    expect(colourKind({ nclx: { primaries: 12, transfer: 18, matrix: 6 } })).toBe('other')
  })
})

describe('Display P3 profile', () => {
  const p3 = displayP3Profile()

  test('has a consistent header and tag table', () => {
    expect(u32be(p3, 0)).toBe(p3.length)
    expect(fourcc(p3, 36)).toBe('acsp')
    expect(fourcc(p3, 12)).toBe('mntr')
    expect(fourcc(p3, 16)).toBe('RGB ')
    const count = u32be(p3, 128)
    const tags = new Map<string, [number, number]>()
    for (let i = 0; i < count; i++) {
      const at = 132 + i * 12
      const [offset, size] = [u32be(p3, at + 4), u32be(p3, at + 8)]
      expect(offset % 4).toBe(0)
      expect(offset + size).toBeLessThanOrEqual(p3.length)
      tags.set(fourcc(p3, at), [offset, size])
    }
    expect([...tags.keys()].toSorted()).toEqual(
      ['bTRC', 'bXYZ', 'chad', 'cprt', 'desc', 'gTRC', 'gXYZ', 'rTRC', 'rXYZ', 'wtpt'].toSorted(),
    )
    expect(tags.get('rTRC')).toEqual(tags.get('bTRC')!)
    expect(fourcc(p3, tags.get('desc')![0])).toBe('mluc')
    expect(fourcc(p3, tags.get('rTRC')![0])).toBe('para')
    expect(p3.length).toBeLessThan(1024)
    expect(
      new TextDecoder('utf-16be').decode(
        p3.subarray(tags.get('desc')![0] + 28, tags.get('desc')![0] + tags.get('desc')![1]),
      ),
    ).toBe('Display P3')
  })

  test('colorants match the published Display P3 values and add up to D50', () => {
    const { matrix } = colorants([
      [0.68, 0.32],
      [0.265, 0.69],
      [0.15, 0.06],
    ])
    // Column sums are the white point.
    for (let row = 0; row < 3; row++) {
      expect(matrix[row]!.reduce((a, b) => a + b, 0)).toBeCloseTo(D50[row]!, 3)
    }
    expect(matrix[0][0]).toBeCloseTo(0.5151, 3)
    expect(matrix[1][1]).toBeCloseTo(0.6922, 3)
    expect(matrix[2][2]).toBeCloseTo(0.7841, 3)
  })
})

describe('isP3Profile', () => {
  test('tells our Display P3 profile from an sRGB one', () => {
    expect(isP3Profile(displayP3Profile())).toBe(true)
    expect(isP3Profile(srgbProfile())).toBe(false)
    expect(isSrgbProfile(displayP3Profile())).toBe(false)
  })
})
