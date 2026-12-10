import { describe, expect, test } from 'bun:test'

import { ascii, concat } from './bytes'
import { exifOrientation, toTiff, uprightExif, withoutPreviews } from './exif'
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

/**
 * A little-endian TIFF: IFD0 (Orientation, ExifIFD pointer) → IFD1 with a JPEG thumbnail; the Exif
 * IFD holds a MakerNote. Each payload is a recognisable run of bytes.
 */
function tiffWithPreviews(): { tiff: Uint8Array; thumbnail: Uint8Array; note: Uint8Array } {
  const thumbnail = Uint8Array.from({ length: 40 }, (_, i) => 0xa0 + (i % 16))
  const note = Uint8Array.from({ length: 24 }, (_, i) => 0x50 + i)
  // Layout: header 8 | IFD0 at 8 (2 entries) | Exif IFD at 38 (1 entry) | IFD1 at 56 (2 entries)
  // | MakerNote at 86 | thumbnail at 110.
  const b = new Uint8Array(110 + thumbnail.length)
  const v = new DataView(b.buffer)
  b.set(ascii('II'))
  v.setUint16(2, 42, true)
  v.setUint32(4, 8, true)
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    v.setUint16(at, tag, true)
    v.setUint16(at + 2, type, true)
    v.setUint32(at + 4, count, true)
    if (type === 3) v.setUint16(at + 8, value, true)
    else v.setUint32(at + 8, value, true)
  }
  v.setUint16(8, 2, true)
  entry(10, 0x0112, 3, 1, 6)
  entry(22, 0x8769, 4, 1, 38)
  v.setUint32(34, 56, true)
  v.setUint16(38, 1, true)
  entry(40, 0x927c, 7, note.length, 86)
  v.setUint32(52, 0, true)
  v.setUint16(56, 2, true)
  entry(58, 0x0201, 4, 1, 110)
  entry(70, 0x0202, 4, 1, thumbnail.length)
  v.setUint32(82, 0, true)
  b.set(note, 86)
  b.set(thumbnail, 110)
  return { tiff: b, thumbnail, note }
}

const contains = (haystack: Uint8Array, needle: Uint8Array) =>
  haystack.some((_, i) => needle.every((x, j) => haystack[i + j] === x))

describe('withoutPreviews', () => {
  test('overwrites the IFD1 thumbnail, and the MakerNote when asked, keeping the rest', () => {
    const { tiff: original, thumbnail, note } = tiffWithPreviews()
    expect(contains(original, thumbnail)).toBe(true)
    const stripped = withoutPreviews(concat([ascii('Exif\0\0'), original]), { makerNote: true })
    expect(contains(stripped, thumbnail)).toBe(false)
    expect(contains(stripped, note)).toBe(false)
    expect(new DataView(stripped.buffer).getUint32(34, true)).toBe(0)
    expect(exifOrientation(stripped)).toBe(6)
    expect(contains(original, thumbnail)).toBe(true)
    const kept = withoutPreviews(original, { makerNote: false })
    expect(contains(kept, thumbnail)).toBe(false)
    expect(contains(kept, note)).toBe(true)
  })

  test('leaves EXIF without previews and broken data alone', () => {
    expect(withoutPreviews(tiff(3), { makerNote: true })).toEqual(tiff(3))
    expect(withoutPreviews(new Uint8Array(4), { makerNote: true })).toEqual(new Uint8Array(4))
  })
})
