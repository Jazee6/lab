import { ascii, be16, be32, concat, fourcc, u32be } from './bytes'
import type { Metadata, Nclx } from './metadata'

/**
 * How a source image's colours are described, which decides whether its pixels can be kept as they
 * are (with a profile written back) or must be converted to sRGB first.
 * - srgb: untagged, or tagged as sRGB by nclx; nothing to write back.
 * - icc: carries an ICC profile, written back unchanged.
 * - p3: nclx says Display P3; our own Display P3 profile is written back.
 * - other: anything else (BT.2020, PQ, HLG…); converted to sRGB.
 */
export type ColourKind = 'srgb' | 'icc' | 'p3' | 'other'

/** ITU-T H.273 code points. */
const PRIMARIES_BT709 = 1
const PRIMARIES_UNSPECIFIED = 2
const PRIMARIES_P3_D65 = 12
const TRANSFER_UNSPECIFIED = 2
const SRGB_LIKE_TRANSFERS = new Set([1, 6, 13, 14, 15])

export function colourKind(meta: Pick<Metadata, 'icc' | 'nclx'>): ColourKind {
  if (meta.icc) {
    // CMYK and grey profiles can't be written into an RGB result: let the browser convert.
    if (profileSpace(meta.icc) !== 'RGB ') return 'other'
    // An embedded sRGB profile changes nothing; dropping it loses nothing.
    return isSrgbProfile(meta.icc) ? 'srgb' : 'icc'
  }
  if (!meta.nclx) return 'srgb'
  const { primaries, transfer } = meta.nclx
  const srgbLikeTransfer = transfer === TRANSFER_UNSPECIFIED || SRGB_LIKE_TRANSFERS.has(transfer)
  if (!srgbLikeTransfer) return 'other'
  if (primaries === PRIMARIES_BT709 || primaries === PRIMARIES_UNSPECIFIED) return 'srgb'
  if (primaries === PRIMARIES_P3_D65) return 'p3'
  return 'other'
}

/** Whether nclx is that of Display P3; exported for tests. */
export const isP3 = (nclx: Nclx) => colourKind({ nclx }) === 'p3'

type Vec3 = [number, number, number]
type Mat3 = [Vec3, Vec3, Vec3]

const mul = (m: Mat3, v: Vec3): Vec3 => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
]

const mulM = (a: Mat3, b: Mat3): Mat3 =>
  [0, 1, 2].map((r) =>
    [0, 1, 2].map((c) => a[r]![0] * b[0][c]! + a[r]![1] * b[1][c]! + a[r]![2] * b[2][c]!),
  ) as Mat3

function invert(m: Mat3): Mat3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m
  const A = e * i - f * h
  const B = -(d * i - f * g)
  const C = d * h - e * g
  const det = a * A + b * B + c * C
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ]
}

const xyz = (x: number, y: number): Vec3 => [x / y, 1, (1 - x - y) / y]
const D65 = xyz(0.3127, 0.329)
/** The ICC profile connection space white. */
export const D50: Vec3 = [0.9642, 1, 0.8249]

const BRADFORD: Mat3 = [
  [0.8951, 0.2664, -0.1614],
  [-0.7502, 1.7135, 0.0367],
  [0.0389, -0.0685, 1.0296],
]

/** Bradford chromatic adaptation from one white to another. */
function adaptation(from: Vec3, to: Vec3): Mat3 {
  const s = mul(BRADFORD, from)
  const d = mul(BRADFORD, to)
  const scale: Mat3 = [
    [d[0] / s[0], 0, 0],
    [0, d[1] / s[1], 0],
    [0, 0, d[2] / s[2]],
  ]
  return mulM(invert(BRADFORD), mulM(scale, BRADFORD))
}

/** RGB → XYZ (D50-adapted) columns for the given primaries and a D65 white. */
export function colorants(primaries: [number, number][]): { matrix: Mat3; chad: Mat3 } {
  const p = primaries.map(([x, y]) => xyz(x, y))
  const m: Mat3 = [
    [p[0]![0], p[1]![0], p[2]![0]],
    [p[0]![1], p[1]![1], p[2]![1]],
    [p[0]![2], p[1]![2], p[2]![2]],
  ]
  const s = mul(invert(m), D65)
  const rgbToXyz: Mat3 = m.map((row) => [row[0] * s[0], row[1] * s[1], row[2] * s[2]]) as Mat3
  const chad = adaptation(D65, D50)
  return { matrix: mulM(chad, rgbToXyz), chad }
}

const s15f16 = (v: number) => be32(Math.round(v * 65536) | 0)
const xyzType = (v: Vec3) => concat([ascii('XYZ '), new Uint8Array(4), ...v.map(s15f16)])

/** A single-record (en-US) multiLocalizedUnicode tag. */
function mluc(text: string): Uint8Array {
  const utf16 = concat([...text].map((c) => be16(c.charCodeAt(0))))
  return concat([
    ascii('mluc'),
    new Uint8Array(4),
    be32(1),
    be32(12),
    ascii('enUS'),
    be32(utf16.length),
    be32(28),
    utf16,
  ])
}

/** The sRGB transfer curve as a parametric curve (type 3). */
const SRGB_TRC = concat([
  ascii('para'),
  new Uint8Array(4),
  be16(3),
  new Uint8Array(2),
  ...[2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045].map(s15f16),
])

const pad4 = (b: Uint8Array) => (b.length % 4 ? concat([b, new Uint8Array(4 - (b.length % 4))]) : b)

/** An ICC v4 display profile for the given primaries, a D65 white and the sRGB curve. */
export function matrixProfile(description: string, primaries: [number, number][]): Uint8Array {
  const { matrix, chad } = colorants(primaries)
  const column = (i: number): Vec3 => [matrix[0][i]!, matrix[1][i]!, matrix[2][i]!]
  const tags: [string, Uint8Array][] = [
    ['desc', mluc(description)],
    ['cprt', mluc('No copyright, use freely')],
    ['wtpt', xyzType(D50)],
    ['chad', concat([ascii('sf32'), new Uint8Array(4), ...chad.flat().map(s15f16)])],
    ['rXYZ', xyzType(column(0))],
    ['gXYZ', xyzType(column(1))],
    ['bXYZ', xyzType(column(2))],
    ['rTRC', SRGB_TRC],
    ['gTRC', SRGB_TRC],
    ['bTRC', SRGB_TRC],
  ]
  const table: Uint8Array[] = [be32(tags.length)]
  const data: Uint8Array[] = []
  // Tags with the same data (the three curves) share one copy.
  const placed = new Map<Uint8Array, number>()
  let offset = 128 + 4 + tags.length * 12
  for (const [sig, bytes] of tags) {
    let at = placed.get(bytes)
    if (at === undefined) {
      at = offset
      placed.set(bytes, at)
      const padded = pad4(bytes)
      data.push(padded)
      offset += padded.length
    }
    table.push(concat([ascii(sig), be32(at), be32(bytes.length)]))
  }
  const header = concat([
    be32(offset),
    new Uint8Array(4), // preferred CMM
    Uint8Array.of(4, 0x30, 0, 0), // version 4.3
    ascii('mntr'),
    ascii('RGB '),
    ascii('XYZ '),
    Uint8Array.of(0x07, 0xea, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0), // 2026-01-01 00:00:00
    ascii('acsp'),
    new Uint8Array(4), // platform
    new Uint8Array(4), // flags
    new Uint8Array(4), // manufacturer
    new Uint8Array(4), // model
    new Uint8Array(8), // attributes
    be32(0), // perceptual intent
    ...D50.map(s15f16),
    new Uint8Array(4), // creator
    new Uint8Array(16), // profile ID (not computed)
    new Uint8Array(28), // reserved
  ])
  return concat([header, ...table, ...data])
}

let p3: Uint8Array | undefined

/** Our own Display P3 profile (P3 primaries, D65 white, sRGB curve), written for nclx-only P3 images. */
export function displayP3Profile(): Uint8Array {
  p3 ??= matrixProfile('Display P3', P3_PRIMARIES)
  return p3
}

/** The data colour space in an ICC header ('RGB ', 'CMYK', 'GRAY'…), or null if it's too short. */
export function profileSpace(icc: Uint8Array): string | null {
  return icc.length >= 128 ? fourcc(icc, 16) : null
}

/** An XYZ tag's three values, or null when the tag is missing or malformed. */
function xyzTag(icc: Uint8Array, signature: string): Vec3 | null {
  if (icc.length < 132) return null
  const count = u32be(icc, 128)
  for (let i = 0; i < count; i++) {
    const at = 132 + i * 12
    if (at + 12 > icc.length) return null
    if (fourcc(icc, at) !== signature) continue
    const offset = u32be(icc, at + 4)
    if (offset + 20 > icc.length || fourcc(icc, offset) !== 'XYZ ') return null
    const view = new DataView(icc.buffer, icc.byteOffset + offset + 8, 12)
    return [0, 4, 8].map((k) => view.getInt32(k) / 65536) as Vec3
  }
  return null
}

const COLORANT_TOLERANCE = 0.003

const SRGB_PRIMARIES: [number, number][] = [
  [0.64, 0.33],
  [0.3, 0.6],
  [0.15, 0.06],
]
const P3_PRIMARIES: [number, number][] = [
  [0.68, 0.32],
  [0.265, 0.69],
  [0.15, 0.06],
]
let srgbColorants: Mat3 | undefined
let p3Colorants: Mat3 | undefined

/** Whether a matrix profile has the sRGB (BT.709) primaries, as camera and editor profiles do. */
export function isSrgbProfile(icc: Uint8Array): boolean {
  srgbColorants ??= colorants(SRGB_PRIMARIES).matrix
  return hasColorants(icc, srgbColorants)
}

/** Whether a matrix profile has the Display P3 primaries, as iPhone photos do. */
export function isP3Profile(icc: Uint8Array): boolean {
  p3Colorants ??= colorants(P3_PRIMARIES).matrix
  return hasColorants(icc, p3Colorants)
}

function hasColorants(icc: Uint8Array, expected: Mat3): boolean {
  return ['rXYZ', 'gXYZ', 'bXYZ'].every((signature, column) => {
    const value = xyzTag(icc, signature)
    return (
      value !== null &&
      value.every((v, row) => Math.abs(v - expected[row]![column]!) <= COLORANT_TOLERANCE)
    )
  })
}
