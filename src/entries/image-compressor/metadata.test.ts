import { describe, expect, test } from 'bun:test'

import { ascii, concat, fourcc, u16be, u24le, u32be, u32le } from './bytes'
import { exifOrientation } from './exif'
import { readJpegMeta, writeJpegMeta } from './jpeg-meta'
import { crc32, readPngMeta, writePngMeta } from './png-meta'
import { tiff } from './testing'
import { readWebpMeta, writeWebpMeta } from './webp-meta'

const seg = (marker: number, payload: Uint8Array) =>
  concat([
    Uint8Array.of(0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff),
    payload,
  ])

const pngChunk = (type: string, data: Uint8Array) => {
  const t = ascii(type)
  const length = Uint8Array.of(
    data.length >>> 24,
    data.length >>> 16,
    data.length >>> 8,
    data.length,
  )
  const crc = crc32([t, data])
  return concat([length, t, data, Uint8Array.of(crc >>> 24, crc >>> 16, crc >>> 8, crc)])
}

const chunkTypes = (b: Uint8Array) => {
  const types: string[] = []
  for (let at = 8; at < b.length; at += 12 + u32be(b, at)) {
    const type = fourcc(b, at + 4)
    const data = b.subarray(at + 8, at + 8 + u32be(b, at))
    expect(u32be(b, at + 8 + data.length)).toBe(crc32([ascii(type), data]))
    types.push(type)
  }
  return types
}

const riff = (...chunks: Uint8Array[]) => {
  const payload = concat([ascii('WEBP'), ...chunks])
  return concat([
    ascii('RIFF'),
    Uint8Array.of(payload.length, payload.length >> 8, payload.length >> 16, 0),
    payload,
  ])
}

const webpChunk = (type: string, data: Uint8Array) =>
  concat([
    ascii(type),
    Uint8Array.of(data.length, data.length >> 8, 0, 0),
    data,
    data.length & 1 ? Uint8Array.of(0) : new Uint8Array(),
  ])

const webpTypes = (b: Uint8Array) => {
  const list: string[] = []
  expect(u32le(b, 4)).toBe(b.length - 8)
  for (let at = 12; at < b.length;) {
    const size = u32le(b, at + 4)
    list.push(fourcc(b, at))
    at += 8 + size + (size & 1)
  }
  return list
}

// VP8L: signature, then 14-bit width-1, 14-bit height-1, alpha bit, version.
const vp8l = (width: number, height: number, alpha: boolean) => {
  const bits = (width - 1) | ((height - 1) << 14) | ((alpha ? 1 : 0) << 28)
  return webpChunk(
    'VP8L',
    Uint8Array.of(
      0x2f,
      bits & 0xff,
      (bits >>> 8) & 0xff,
      (bits >>> 16) & 0xff,
      (bits >>> 24) & 0xff,
      9,
    ),
  )
}

const icc = (size: number) => Uint8Array.from({ length: size }, (_, i) => (i * 7) & 0xff)

describe('JPEG', () => {
  const scan = Uint8Array.of(0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9)
  const jpeg = concat([
    Uint8Array.of(0xff, 0xd8),
    seg(0xe0, concat([ascii('JFIF\0'), Uint8Array.of(1, 1, 0, 0, 1, 0, 1, 0, 0)])),
    seg(0xe1, concat([ascii('Exif\0\0'), tiff(6)])),
    seg(0xe1, concat([ascii('http://ns.adobe.com/xap/1.0/\0'), ascii('<x/>')])),
    seg(0xe2, concat([ascii('ICC_PROFILE\0'), Uint8Array.of(1, 1), icc(100)])),
    seg(0xfe, ascii('comment')),
    seg(0xdb, new Uint8Array(65)),
    scan,
  ])

  test('reads ICC and EXIF', () => {
    const meta = readJpegMeta(jpeg)
    expect(meta.icc).toEqual(icc(100))
    expect(exifOrientation(meta.exif!)).toBe(6)
  })

  test('stripping keeps JFIF first, tables and the scan, and drops EXIF, XMP and comments', () => {
    const out = writeJpegMeta(jpeg, { icc: icc(100) })
    expect(u16be(out, 2)).toBe(0xffe0)
    const meta = readJpegMeta(out)
    expect(meta.exif).toBeUndefined()
    expect(meta.icc).toEqual(icc(100))
    expect(new TextDecoder().decode(out)).not.toContain('adobe')
    expect(new TextDecoder().decode(out)).not.toContain('comment')
    expect(out.subarray(out.length - scan.length)).toEqual(scan)
  })

  test('splits a large ICC profile across APP2 segments and joins it back', () => {
    const big = icc(150_000)
    const out = writeJpegMeta(jpeg, { icc: big, exif: tiff(1) })
    expect(readJpegMeta(out).icc).toEqual(big)
    expect(exifOrientation(readJpegMeta(out).exif!)).toBe(1)
  })
})

describe('PNG', () => {
  const ihdr = pngChunk('IHDR', Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0))
  const idat = pngChunk('IDAT', Uint8Array.of(1, 2, 3))
  const iend = pngChunk('IEND', new Uint8Array())
  const signature = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)

  test('writes iCCP and eXIf after IHDR with valid CRCs, and reads them back', async () => {
    const png = concat([
      signature,
      ihdr,
      pngChunk('tEXt', ascii('Comment\0hi')),
      pngChunk('sRGB', Uint8Array.of(0)),
      idat,
      iend,
    ])
    const out = await writePngMeta(png, { icc: icc(3000), exif: tiff(1) })
    expect(chunkTypes(out)).toEqual(['IHDR', 'iCCP', 'eXIf', 'IDAT', 'IEND'])
    const meta = await readPngMeta(out)
    expect(meta.icc).toEqual(icc(3000))
    expect(meta.exif).toEqual(tiff(1))
  })

  test('stripping removes text, time and EXIF', async () => {
    const png = concat([
      signature,
      ihdr,
      pngChunk('eXIf', tiff(6)),
      pngChunk('tIME', new Uint8Array(7)),
      idat,
      iend,
    ])
    const out = await writePngMeta(png, {})
    expect(chunkTypes(out)).toEqual(['IHDR', 'IDAT', 'IEND'])
  })
})

describe('WebP', () => {
  test('a simple lossless file becomes VP8X with ICC, alpha and EXIF flags', () => {
    const out = writeWebpMeta(riff(vp8l(300, 200, true)), { icc: icc(301), exif: tiff(1) })
    expect(webpTypes(out)).toEqual(['VP8X', 'ICCP', 'VP8L', 'EXIF'])
    expect(out[20]).toBe(0x20 | 0x10 | 0x08)
    expect(u24le(out, 24) + 1).toBe(300)
    expect(u24le(out, 27) + 1).toBe(200)
    const meta = readWebpMeta(out)
    expect(meta.icc).toEqual(icc(301))
    expect(meta.exif).toEqual(tiff(1))
  })

  test('stripping an extended file keeps alpha and drops XMP', () => {
    const vp8x = webpChunk('VP8X', Uint8Array.of(0x10 | 0x04, 0, 0, 0, 9, 0, 0, 9, 0, 0))
    const lossy = webpChunk('VP8 ', Uint8Array.of(0, 0, 0, 0x9d, 0x01, 0x2a, 10, 0, 10, 0))
    const webp = riff(
      vp8x,
      webpChunk('ALPH', Uint8Array.of(1, 2)),
      lossy,
      webpChunk('XMP ', ascii('<x/>')),
    )
    const out = writeWebpMeta(webp, {})
    expect(webpTypes(out)).toEqual(['VP8X', 'ALPH', 'VP8 '])
    expect(out[20]).toBe(0x10)
  })

  test('a simple lossy file with nothing to add stays simple', () => {
    const lossy = webpChunk('VP8 ', Uint8Array.of(0, 0, 0, 0x9d, 0x01, 0x2a, 10, 0, 10, 0))
    expect(webpTypes(writeWebpMeta(riff(lossy), {}))).toEqual(['VP8 '])
  })
})
