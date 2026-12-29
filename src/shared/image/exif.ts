import { ascii, startsWith } from './bytes'

const EXIF_HEADER = ascii('Exif\0\0')
const ORIENTATION = 0x0112

/** EXIF as a bare TIFF structure, dropping the "Exif\0\0" prefix some containers keep. */
export function toTiff(exif: Uint8Array): Uint8Array {
  return startsWith(exif, EXIF_HEADER) ? exif.subarray(EXIF_HEADER.length) : exif
}

function reader(tiff: Uint8Array) {
  const little = tiff[0] === 0x49 && tiff[1] === 0x49
  const big = tiff[0] === 0x4d && tiff[1] === 0x4d
  if (!little && !big) return null
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)
  return {
    view,
    u16: (at: number) => view.getUint16(at, little),
    u32: (at: number) => view.getUint32(at, little),
    setU16: (at: number, v: number) => view.setUint16(at, v, little),
  }
}

/** Byte offset of IFD0's Orientation value, or null when there is none. */
function orientationAt(tiff: Uint8Array): number | null {
  const r = reader(tiff)
  if (!r || tiff.length < 8) return null
  const ifd = r.u32(4)
  if (ifd + 2 > tiff.length) return null
  const count = r.u16(ifd)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > tiff.length) return null
    // Orientation is a single SHORT, stored in the first two bytes of the value field.
    if (r.u16(entry) === ORIENTATION && r.u16(entry + 2) === 3) return entry + 8
  }
  return null
}

/** The EXIF Orientation (1–8), or 1 when it's missing or unreadable. */
export function exifOrientation(exif: Uint8Array): number {
  const tiff = toTiff(exif)
  const at = orientationAt(tiff)
  if (at === null) return 1
  const value = reader(tiff)!.u16(at)
  return value >= 1 && value <= 8 ? value : 1
}

const EXIF_IFD = 0x8769
const MAKER_NOTE = 0x927c
const STRIP_OFFSETS = 0x0111
const STRIP_BYTE_COUNTS = 0x0117
const THUMBNAIL_OFFSET = 0x0201
const THUMBNAIL_LENGTH = 0x0202
/** Bytes per value of TIFF field types 1–12; 0 for unknown types. */
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]

type Field = {
  tag: number
  type: number
  count: number
  /** Where the value (or its offset) sits. */ at: number
}

/** The entries of the IFD at offset, and where its next-IFD pointer sits; null when out of range. */
function readIfd(tiff: Uint8Array, offset: number) {
  const r = reader(tiff)
  if (!r || offset < 8 || offset + 2 > tiff.length) return null
  const count = r.u16(offset)
  const next = offset + 2 + count * 12
  if (next + 4 > tiff.length) return null
  const fields: Field[] = []
  for (let i = 0; i < count; i++) {
    const entry = offset + 2 + i * 12
    fields.push({
      tag: r.u16(entry),
      type: r.u16(entry + 2),
      count: r.u32(entry + 4),
      at: entry + 8,
    })
  }
  return { r, fields, next }
}

/** The numbers of a SHORT or LONG field. */
function values(tiff: Uint8Array, field: Field): number[] {
  const r = reader(tiff)!
  const size = TYPE_SIZE[field.type] ?? 0
  if (size !== 2 && size !== 4) return []
  const inline = size * field.count <= 4
  const start = inline ? field.at : r.u32(field.at)
  const out: number[] = []
  for (let i = 0; i < field.count && start + (i + 1) * size <= tiff.length; i++) {
    out.push(size === 2 ? r.u16(start + i * 2) : r.u32(start + i * 4))
  }
  return out
}

/** Zeroes length bytes at offset, clamped to the buffer. */
function wipe(tiff: Uint8Array, offset: number, length: number): void {
  if (offset < 8 || offset >= tiff.length) return
  tiff.fill(0, offset, Math.min(tiff.length, offset + length))
}

/**
 * A copy of the EXIF with its embedded previews overwritten: the IFD1 thumbnail (JPEG or strips)
 * and, when asked, the MakerNote, where many cameras keep a larger one. Unlinking them is not enough, since the
 * picture would still sit in the bytes; they show the image as it was before cropping or Redaction.
 */
export function withoutPreviews(
  exif: Uint8Array,
  {
    makerNote,
  }: {
    /** Also wipe the MakerNote, losing the camera's own shooting details. */ makerNote: boolean
  },
): Uint8Array {
  const tiff = toTiff(exif).slice()
  const r = reader(tiff)
  if (!r || tiff.length < 8) return tiff
  const ifd0 = readIfd(tiff, r.u32(4))
  if (!ifd0) return tiff

  const exifIfd = ifd0.fields.find((f) => f.tag === EXIF_IFD)
  const sub = exifIfd ? readIfd(tiff, values(tiff, exifIfd)[0] ?? 0) : null
  const note = makerNote ? sub?.fields.find((f) => f.tag === MAKER_NOTE) : undefined
  if (note) {
    const length = note.count * (TYPE_SIZE[note.type] ?? 1)
    if (length > 4) wipe(tiff, r.u32(note.at), length)
    else tiff.fill(0, note.at, note.at + 4)
  }

  const ifd1 = readIfd(tiff, r.u32(ifd0.next))
  if (ifd1) {
    const field = (tag: number) => ifd1.fields.find((f) => f.tag === tag)
    const jpegAt = field(THUMBNAIL_OFFSET)
    const jpegLength = field(THUMBNAIL_LENGTH)
    if (jpegAt && jpegLength)
      wipe(tiff, values(tiff, jpegAt)[0] ?? 0, values(tiff, jpegLength)[0] ?? 0)
    const strips = field(STRIP_OFFSETS)
    const counts = field(STRIP_BYTE_COUNTS)
    if (strips && counts) {
      const lengths = values(tiff, counts)
      values(tiff, strips).forEach((at, i) => wipe(tiff, at, lengths[i] ?? 0))
    }
    wipe(tiff, r.u32(ifd0.next), ifd1.next + 4 - r.u32(ifd0.next))
  }
  // No IFD after IFD0 any more.
  tiff.fill(0, ifd0.next, ifd0.next + 4)
  return tiff
}

/**
 * A copy of the EXIF (as bare TIFF) whose Orientation says "upright". Decoding already turned the
 * pixels, so keeping the old value would turn them a second time.
 */
export function uprightExif(exif: Uint8Array): Uint8Array {
  const tiff = toTiff(exif).slice()
  const at = orientationAt(tiff)
  if (at !== null) reader(tiff)!.setU16(at, 1)
  return tiff
}
