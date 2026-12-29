/** Builders for synthetic image files, shared by the tests. */
import { ascii, be16, be32, concat } from './bytes'
import { matrixProfile } from './icc'

/** A TIFF with IFD0 holding Make (ASCII) and Orientation. */
export function tiff(orientation: number, little = true): Uint8Array {
  const b = new Uint8Array(8 + 2 + 2 * 12 + 4)
  const v = new DataView(b.buffer)
  b.set(ascii(little ? 'II' : 'MM'))
  v.setUint16(2, 42, little)
  v.setUint32(4, 8, little)
  v.setUint16(8, 2, little)
  // Make: ASCII, 4 bytes inline.
  v.setUint16(10, 0x010f, little)
  v.setUint16(12, 2, little)
  v.setUint32(14, 4, little)
  b.set(ascii('Lab\0'), 18)
  // Orientation: SHORT, 1 value.
  v.setUint16(22, 0x0112, little)
  v.setUint16(24, 3, little)
  v.setUint32(26, 1, little)
  v.setUint16(30, orientation, little)
  return b
}

/** An ISOBMFF box. */
export function box(type: string, ...body: Uint8Array[]): Uint8Array {
  const data = concat(body)
  return concat([be32(8 + data.length), ascii(type), data])
}

/** An ISOBMFF full box (version and flags first). */
export function fullBox(type: string, version: number, flags: number, ...body: Uint8Array[]) {
  return box(
    type,
    Uint8Array.of(version, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff),
    ...body,
  )
}

export { be16, be32 }

/** An sRGB matrix profile built like our Display P3 one. */
export const srgbProfile = () =>
  matrixProfile('sRGB', [
    [0.64, 0.33],
    [0.3, 0.6],
    [0.15, 0.06],
  ])
