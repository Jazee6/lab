import { ascii, concat, fourcc, le24, le32, u16le, u24le, u32le } from './bytes'
import { toTiff } from './exif'
import type { Metadata } from './metadata'

type Chunk = { type: string; data: Uint8Array }

const FLAG_ICC = 0x20
const FLAG_ALPHA = 0x10
const FLAG_EXIF = 0x08

function chunks(b: Uint8Array): Chunk[] {
  const list: Chunk[] = []
  const end = Math.min(b.length, 8 + u32le(b, 4))
  for (let at = 12; at + 8 <= end;) {
    const size = u32le(b, at + 4)
    list.push({ type: fourcc(b, at), data: b.subarray(at + 8, at + 8 + size) })
    at += 8 + size + (size & 1)
  }
  return list
}

export function readWebpMeta(b: Uint8Array): Metadata {
  let icc: Uint8Array | undefined
  let exif: Uint8Array | undefined
  for (const c of chunks(b)) {
    if (c.type === 'ICCP' && !icc) icc = c.data.slice()
    if (c.type === 'EXIF' && !exif) exif = toTiff(c.data).slice()
  }
  return { icc, exif }
}

/** Canvas size and whether the image has alpha, from VP8X or the bitstream itself. */
function describe(list: Chunk[]): { width: number; height: number; alpha: boolean } | null {
  const vp8x = list.find((c) => c.type === 'VP8X')
  const alphaChunk = list.some((c) => c.type === 'ALPH')
  if (vp8x && vp8x.data.length >= 10) {
    return {
      width: u24le(vp8x.data, 4) + 1,
      height: u24le(vp8x.data, 7) + 1,
      alpha: alphaChunk || (vp8x.data[0]! & FLAG_ALPHA) !== 0,
    }
  }
  const vp8 = list.find((c) => c.type === 'VP8 ')
  if (vp8 && vp8.data.length >= 10) {
    // Frame tag (3 bytes), start code (3 bytes), then 14-bit width and height.
    return {
      width: u16le(vp8.data, 6) & 0x3fff,
      height: u16le(vp8.data, 8) & 0x3fff,
      alpha: alphaChunk,
    }
  }
  const vp8l = list.find((c) => c.type === 'VP8L')
  if (vp8l && vp8l.data.length >= 5 && vp8l.data[0] === 0x2f) {
    const bits = u32le(vp8l.data, 1)
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
      alpha: ((bits >>> 28) & 1) === 1,
    }
  }
  return null
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const parts = [ascii(type), le32(data.length), data]
  if (data.length & 1) parts.push(Uint8Array.of(0))
  return concat(parts)
}

/**
 * The still WebP with its ICC profile and EXIF replaced by the given ones (XMP is dropped). Adding
 * either turns a simple file into the extended (VP8X) layout.
 */
export function writeWebpMeta(b: Uint8Array, meta: Metadata): Uint8Array {
  const list = chunks(b)
  const info = describe(list)
  if (!info) return b
  const image = list.filter((c) => c.type === 'ALPH' || c.type === 'VP8 ' || c.type === 'VP8L')
  const needsExtended = Boolean(meta.icc || meta.exif) || image.some((c) => c.type === 'ALPH')
  const body: Uint8Array[] = []
  if (needsExtended) {
    let flags = 0
    if (meta.icc) flags |= FLAG_ICC
    if (info.alpha) flags |= FLAG_ALPHA
    if (meta.exif) flags |= FLAG_EXIF
    const vp8x = concat([
      Uint8Array.of(flags, 0, 0, 0),
      le24(info.width - 1),
      le24(info.height - 1),
    ])
    body.push(chunk('VP8X', vp8x))
    if (meta.icc) body.push(chunk('ICCP', meta.icc))
  }
  for (const c of image) body.push(chunk(c.type, c.data))
  if (meta.exif) body.push(chunk('EXIF', toTiff(meta.exif)))
  const payload = concat([ascii('WEBP'), ...body])
  return concat([ascii('RIFF'), le32(payload.length), payload])
}
