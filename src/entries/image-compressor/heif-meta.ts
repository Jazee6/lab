import { concat, fourcc, u16be, u32be } from './bytes'
import type { Metadata, Nclx } from './metadata'

/**
 * Reads the primary image's colour (colr: ICC or nclx) and EXIF from an ISOBMFF file: HEIC, AVIF,
 * or a JPEG XL container (which only has a top-level Exif box). Pure: no DOM, no wasm.
 */

type Box = { type: string; start: number; body: number; end: number }

function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const list: Box[] = []
  for (let at = from; at + 8 <= to;) {
    let size = u32be(b, at)
    const type = fourcc(b, at + 4)
    let body = at + 8
    if (size === 1) {
      if (at + 16 > to) break
      size = u32be(b, at + 8) * 2 ** 32 + u32be(b, at + 12)
      body = at + 16
    } else if (size === 0) {
      size = to - at
    }
    if (size < body - at || at + size > to) break
    list.push({ type, start: at, body, end: at + size })
    at += size
  }
  return list
}

const child = (b: Uint8Array, parent: Box, type: string, skip = 0) =>
  boxes(b, parent.body + skip, parent.end).find((x) => x.type === type)

/** Reads an unsigned big-endian integer of 0, 2, 4 or 8 bytes. */
function uint(b: Uint8Array, at: number, size: number): number {
  if (size === 0) return 0
  if (size === 2) return u16be(b, at)
  if (size === 4) return u32be(b, at)
  return u32be(b, at) * 2 ** 32 + u32be(b, at + 4)
}

function primaryItem(b: Uint8Array, meta: Box): number | null {
  const pitm = child(b, meta, 'pitm', 4)
  if (!pitm) return null
  return b[pitm.body] === 0 ? u16be(b, pitm.body + 4) : u32be(b, pitm.body + 4)
}

/** Item IDs of the given type, from iinf. */
function itemsOfType(b: Uint8Array, meta: Box, wanted: string): number[] {
  const iinf = child(b, meta, 'iinf', 4)
  if (!iinf) return []
  const skip = b[iinf.body] === 0 ? 4 + 2 : 4 + 4
  const ids: number[] = []
  for (const infe of boxes(b, iinf.body + skip, iinf.end)) {
    if (infe.type !== 'infe') continue
    const version = b[infe.body]!
    if (version < 2) continue
    const id = version === 2 ? u16be(b, infe.body + 4) : u32be(b, infe.body + 4)
    const typeAt = infe.body + 4 + (version === 2 ? 2 : 4) + 2
    if (fourcc(b, typeAt) === wanted) ids.push(id)
  }
  return ids
}

/** The bytes of an item, from iloc (file offsets or idat), joining its extents. */
function itemData(b: Uint8Array, meta: Box, id: number): Uint8Array | null {
  const iloc = child(b, meta, 'iloc', 4)
  if (!iloc) return null
  const version = b[iloc.body]!
  let at = iloc.body + 4
  const offsetSize = b[at]! >> 4
  const lengthSize = b[at]! & 0x0f
  const baseOffsetSize = b[at + 1]! >> 4
  const indexSize = version === 1 || version === 2 ? b[at + 1]! & 0x0f : 0
  at += 2
  const count = version < 2 ? u16be(b, at) : u32be(b, at)
  at += version < 2 ? 2 : 4
  for (let i = 0; i < count; i++) {
    const itemId = version < 2 ? u16be(b, at) : u32be(b, at)
    at += version < 2 ? 2 : 4
    let method = 0
    if (version === 1 || version === 2) {
      method = u16be(b, at) & 0x0f
      at += 2
    }
    at += 2 // data_reference_index
    const base = uint(b, at, baseOffsetSize)
    at += baseOffsetSize
    const extentCount = u16be(b, at)
    at += 2
    const extents: { offset: number; length: number }[] = []
    for (let e = 0; e < extentCount; e++) {
      at += indexSize
      const offset = uint(b, at, offsetSize)
      at += offsetSize
      const length = uint(b, at, lengthSize)
      at += lengthSize
      extents.push({ offset, length })
    }
    if (itemId !== id) continue
    let origin = 0
    if (method === 1) {
      const idat = child(b, meta, 'idat', 4)
      if (!idat) return null
      origin = idat.body
    } else if (method !== 0) {
      return null
    }
    const parts: Uint8Array[] = []
    for (const { offset, length } of extents) {
      const start = origin + base + offset
      const end = length === 0 ? b.length : start + length
      if (end > b.length) return null
      parts.push(b.subarray(start, end))
    }
    return parts.length === 1 ? parts[0]! : concat(parts)
  }
  return null
}

/** An Exif item or box: a 4-byte offset to the TIFF header, then the data. */
function exifPayload(data: Uint8Array): Uint8Array | undefined {
  if (data.length < 4) return undefined
  const offset = 4 + u32be(data, 0)
  return offset < data.length ? data.slice(offset) : undefined
}

function primaryColour(b: Uint8Array, meta: Box, id: number): Pick<Metadata, 'icc' | 'nclx'> {
  const iprp = child(b, meta, 'iprp', 4)
  const ipco = iprp && child(b, iprp, 'ipco')
  const ipma = iprp && child(b, iprp, 'ipma')
  if (!ipco || !ipma) return {}
  const properties = boxes(b, ipco.body, ipco.end)
  const version = b[ipma.body]!
  const wide = (b[ipma.body + 3]! & 1) === 1
  let at = ipma.body + 4
  const count = u32be(b, at)
  at += 4
  const found: Pick<Metadata, 'icc' | 'nclx'> = {}
  for (let i = 0; i < count; i++) {
    const itemId = version < 1 ? u16be(b, at) : u32be(b, at)
    at += version < 1 ? 2 : 4
    const n = b[at++]!
    for (let k = 0; k < n; k++) {
      const index = wide ? u16be(b, at) & 0x7fff : b[at]! & 0x7f
      at += wide ? 2 : 1
      if (itemId !== id || index === 0) continue
      const prop = properties[index - 1]
      if (prop?.type !== 'colr') continue
      const kind = fourcc(b, prop.body)
      if ((kind === 'prof' || kind === 'rICC') && !found.icc) {
        found.icc = b.slice(prop.body + 4, prop.end)
      } else if (kind === 'nclx' && !found.nclx && prop.body + 11 <= prop.end) {
        found.nclx = readNclx(b, prop.body + 4)
      }
    }
  }
  return found
}

function readNclx(b: Uint8Array, at: number): Nclx {
  return {
    primaries: u16be(b, at),
    transfer: u16be(b, at + 2),
    matrix: u16be(b, at + 4),
  }
}

export function readHeifMeta(b: Uint8Array): Metadata {
  const top = boxes(b, 0, b.length)
  const meta = top.find((x) => x.type === 'meta')
  // A JPEG XL container keeps EXIF in a top-level box of its own.
  const exifBox = top.find((x) => x.type === 'Exif')
  if (!meta) return { exif: exifBox && exifPayload(b.subarray(exifBox.body, exifBox.end)) }
  const id = primaryItem(b, meta)
  const colour = id === null ? {} : primaryColour(b, meta, id)
  const exifId = itemsOfType(b, meta, 'Exif')[0]
  const exifData = exifId === undefined ? null : itemData(b, meta, exifId)
  return { ...colour, exif: exifData ? exifPayload(exifData) : undefined }
}
