import { describe, expect, test } from 'bun:test'

import { ascii, be16, be32, concat } from './bytes'
import { readHeifMeta } from './heif-meta'
import { box, fullBox, tiff } from './testing'

const profile = Uint8Array.from({ length: 64 }, (_, i) => i)

const infe = (id: number, type: string) =>
  fullBox('infe', 2, 0, be16(id), be16(0), ascii(type), Uint8Array.of(0))

/** A HEIF with a primary image item (1) and an Exif item (2) whose data sits in mdat or idat. */
function heif({ colr, exifIn }: { colr: Uint8Array; exifIn: 'mdat' | 'idat' }) {
  const exifPayload = concat([be32(6), ascii('Exif\0\0'), tiff(6)])
  const iinf = fullBox('iinf', 0, 0, be16(2), infe(1, 'hvc1'), infe(2, 'Exif'))
  const pitm = fullBox('pitm', 0, 0, be16(1))
  const iprp = box(
    'iprp',
    box('ipco', box('ispe', new Uint8Array(12)), colr),
    // Item 1 → properties 1 and 2 (essential bit set on 2).
    fullBox('ipma', 0, 0, be32(1), be16(1), Uint8Array.of(2, 0x01, 0x82)),
  )
  const idat = exifIn === 'idat' ? box('idat', exifPayload) : new Uint8Array()
  // iloc v1: offset 4 bytes, length 4 bytes, no base offset, construction method per item.
  const iloc = (offset: number) =>
    fullBox(
      'iloc',
      1,
      0,
      Uint8Array.of(0x44, 0x00),
      be16(1),
      be16(2),
      be16(exifIn === 'idat' ? 1 : 0),
      be16(0),
      be16(1),
      be32(offset),
      be32(exifPayload.length),
    )
  const ftyp = box('ftyp', ascii('heic'), be32(0), ascii('mif1'), ascii('heic'))
  const build = (offset: number) =>
    concat([
      ftyp,
      fullBox('meta', 0, 0, box('hdlr', new Uint8Array(20)), pitm, iloc(offset), iinf, iprp, idat),
    ])
  // The mdat offset depends on the meta box size, which doesn't depend on the offset value.
  const head = build(0)
  const file = exifIn === 'mdat' ? concat([build(head.length + 8), box('mdat', exifPayload)]) : head
  return file
}

describe('HEIF metadata', () => {
  test('reads an ICC profile and EXIF stored in mdat', () => {
    const meta = readHeifMeta(heif({ colr: box('colr', ascii('prof'), profile), exifIn: 'mdat' }))
    expect(meta.icc).toEqual(profile)
    expect(meta.exif).toEqual(tiff(6))
  })

  test('reads nclx and EXIF stored in idat', () => {
    const nclx = box('colr', ascii('nclx'), be16(12), be16(13), be16(6), Uint8Array.of(0x80))
    const meta = readHeifMeta(heif({ colr: nclx, exifIn: 'idat' }))
    expect(meta.icc).toBeUndefined()
    expect(meta.nclx).toEqual({ primaries: 12, transfer: 13, matrix: 6 })
    expect(meta.exif).toEqual(tiff(6))
  })

  test('reads EXIF from a JPEG XL container', () => {
    const jxl = concat([
      box('JXL ', Uint8Array.of(0x0d, 0x0a, 0x87, 0x0a)),
      box('ftyp', ascii('jxl '), be32(0), ascii('jxl ')),
      box('Exif', be32(0), tiff(3)),
      box('jxlc', Uint8Array.of(0xff, 0x0a)),
    ])
    expect(readHeifMeta(jxl).exif).toEqual(tiff(3))
  })

  test('garbage yields nothing instead of throwing', () => {
    expect(readHeifMeta(Uint8Array.of(0, 0, 0, 200, 1, 2, 3))).toEqual({ exif: undefined })
  })
})
