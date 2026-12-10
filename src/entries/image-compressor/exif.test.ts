import { describe, expect, test } from 'bun:test'

import { ascii, concat } from './bytes'
import { exifOrientation, toTiff, uprightExif } from './exif'
import { tiff } from './testing'

describe('EXIF orientation', () => {
  test('reads both byte orders', () => {
    expect(exifOrientation(tiff(6))).toBe(6)
    expect(exifOrientation(tiff(8, false))).toBe(8)
  })

  test('accepts the Exif\\0\\0 prefix', () => {
    const prefixed = concat([ascii('Exif\0\0'), tiff(3)])
    expect(exifOrientation(prefixed)).toBe(3)
    expect(toTiff(prefixed)).toEqual(tiff(3))
  })

  test('falls back to upright for missing or broken data', () => {
    expect(exifOrientation(new Uint8Array(4))).toBe(1)
    expect(exifOrientation(tiff(42))).toBe(1)
  })

  test('uprightExif rewrites only the Orientation, on a copy', () => {
    const original = tiff(6, false)
    const upright = uprightExif(original)
    expect(exifOrientation(upright)).toBe(1)
    expect(exifOrientation(original)).toBe(6)
    expect(upright.length).toBe(original.length)
    expect(upright.subarray(18, 22)).toEqual(ascii('Lab\0'))
  })
})
