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
