import { ascii, be16, concat, startsWith, u16be } from './bytes'
import { toTiff } from './exif'
import type { Metadata } from './metadata'

const ICC_HEADER = ascii('ICC_PROFILE\0')
const EXIF_HEADER = ascii('Exif\0\0')
const XMP_HEADER = ascii('http://ns.adobe.com/xap/1.0/\0')
const APP0 = 0xe0
const APP1 = 0xe1
const APP2 = 0xe2
const APP13 = 0xed
const COM = 0xfe
const SOS = 0xda
const EOI = 0xd9
/** ICC data per APP2 segment: 65535 − 2 (length) − 14 (header, sequence number, count). */
const ICC_CHUNK = 65519

type Segment = { marker: number; start: number; end: number; data: Uint8Array }

/** Marker segments before the scan, plus where the scan starts. */
function segments(b: Uint8Array): { list: Segment[]; scan: number } {
  const list: Segment[] = []
  let at = 2
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) break
    let markerAt = at + 1
    while (b[markerAt] === 0xff) markerAt++
    const marker = b[markerAt]!
    if (marker === SOS || marker === EOI) return { list, scan: markerAt - 1 }
    // Standalone markers carry no length.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at = markerAt + 1
      continue
    }
    const length = u16be(b, markerAt + 1)
    const end = markerAt + 1 + length
    list.push({ marker, start: at, end, data: b.subarray(markerAt + 3, end) })
    at = end
  }
  return { list, scan: at }
}

export function readJpegMeta(b: Uint8Array): Metadata {
  const { list } = segments(b)
  const iccChunks: { index: number; data: Uint8Array }[] = []
  let exif: Uint8Array | undefined
  for (const s of list) {
    if (s.marker === APP1 && !exif && startsWith(s.data, EXIF_HEADER)) {
      exif = s.data.slice(EXIF_HEADER.length)
    } else if (s.marker === APP2 && startsWith(s.data, ICC_HEADER)) {
      iccChunks.push({ index: s.data[12]!, data: s.data.subarray(14) })
    }
  }
  const icc = iccChunks.length
    ? concat(iccChunks.toSorted((x, y) => x.index - y.index).map((c) => c.data))
    : undefined
  return { icc, exif }
}

function segment(marker: number, payload: Uint8Array): Uint8Array {
  return concat([Uint8Array.of(0xff, marker), be16(payload.length + 2), payload])
}

/**
 * The JPEG with its EXIF, XMP, IPTC, comments and ICC profile replaced by the given ones. Other
 * segments (JFIF, Adobe, tables) stay as they are.
 */
export function writeJpegMeta(b: Uint8Array, meta: Metadata): Uint8Array {
  const { list, scan } = segments(b)
  const kept: Uint8Array[] = []
  const leading: Uint8Array[] = []
  for (const s of list) {
    const strip =
      (s.marker === APP1 && (startsWith(s.data, EXIF_HEADER) || startsWith(s.data, XMP_HEADER))) ||
      (s.marker === APP2 && startsWith(s.data, ICC_HEADER)) ||
      s.marker === APP13 ||
      s.marker === COM
    if (strip) continue
    // JFIF must stay the first segment; everything we add goes right after it.
    ;(s.marker === APP0 && kept.length === 0 ? leading : kept).push(b.subarray(s.start, s.end))
  }
  const added: Uint8Array[] = []
  if (meta.exif) {
    const payload = concat([EXIF_HEADER, toTiff(meta.exif)])
    if (payload.length + 2 <= 0xffff) added.push(segment(APP1, payload))
  }
  if (meta.icc) {
    const count = Math.ceil(meta.icc.length / ICC_CHUNK)
    if (count <= 255) {
      for (let i = 0; i < count; i++) {
        const chunk = meta.icc.subarray(i * ICC_CHUNK, (i + 1) * ICC_CHUNK)
        added.push(segment(APP2, concat([ICC_HEADER, Uint8Array.of(i + 1, count), chunk])))
      }
    }
  }
  return concat([b.subarray(0, 2), ...leading, ...added, ...kept, b.subarray(scan)])
}
