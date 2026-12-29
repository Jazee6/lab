import { ascii, fourcc, startsWith, u32be } from './bytes'

/** Extensions we accept even when the browser reports no MIME type (HEIC on Windows, JXL…). */
const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|avif|heic|heif|jxl|gif)$/i

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXTENSIONS.test(file.name)
}

/** Formats a source image can be read from. */
export type SourceFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'heic' | 'jxl' | 'gif'

/** Formats a result can be written in. */
export type OutputFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'jxl'

export const OUTPUT_FORMATS: readonly OutputFormat[] = ['jpeg', 'png', 'webp', 'avif', 'jxl']

/** Lossy formats take a quality; PNG is always lossless and JPEG never is. */
export const HAS_LOSSLESS: Record<OutputFormat, boolean> = {
  jpeg: false,
  png: false,
  webp: true,
  avif: true,
  jxl: true,
}

export const MIME: Record<OutputFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  jxl: 'image/jxl',
}

export const EXTENSION: Record<OutputFormat, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  jxl: 'jxl',
}

/** Formats whose containers we can write an ICC profile and EXIF into. */
export const CARRIES_METADATA: Record<OutputFormat, boolean> = {
  jpeg: true,
  png: true,
  webp: true,
  avif: false,
  jxl: false,
}

const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs'])
const AVIF_BRANDS = new Set(['avif', 'avis'])
const JXL_CONTAINER = Uint8Array.of(0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a)

/** The format of an image file, from its leading bytes rather than its name or MIME type. */
export function sniff(b: Uint8Array): SourceFormat | null {
  if (startsWith(b, Uint8Array.of(0xff, 0xd8, 0xff))) return 'jpeg'
  if (startsWith(b, Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))) return 'png'
  if (startsWith(b, ascii('GIF8'))) return 'gif'
  if (startsWith(b, ascii('RIFF')) && startsWith(b, ascii('WEBP'), 8)) return 'webp'
  if (startsWith(b, Uint8Array.of(0xff, 0x0a)) || startsWith(b, JXL_CONTAINER)) return 'jxl'
  if (b.length >= 16 && fourcc(b, 4) === 'ftyp') {
    const size = Math.min(u32be(b, 0), b.length)
    const brands = [fourcc(b, 8)]
    for (let at = 16; at + 4 <= size; at += 4) brands.push(fourcc(b, at))
    // The major brand decides; compatible brands settle a generic one such as mif1.
    if (AVIF_BRANDS.has(brands[0]!)) return 'avif'
    if (HEIC_BRANDS.has(brands[0]!)) return 'heic'
    if (brands.some((x) => AVIF_BRANDS.has(x))) return 'avif'
    if (brands.some((x) => HEIC_BRANDS.has(x))) return 'heic'
  }
  return null
}

/** The format a result takes when the user keeps the original one; HEIC and GIF can't be written. */
export function keepFormat(source: SourceFormat): OutputFormat {
  if (source === 'heic') return 'jpeg'
  if (source === 'gif') return 'png'
  return source
}

/** Whether a GIF, WebP or PNG holds more than one frame; only the first one is kept. */
export function isAnimated(format: SourceFormat, b: Uint8Array): boolean {
  if (format === 'png') return hasPngChunk(b, 'acTL')
  if (format === 'webp') return b.length > 20 && fourcc(b, 12) === 'VP8X' && (b[20]! & 0x02) !== 0
  if (format === 'gif') return gifFrames(b) > 1
  return false
}

function hasPngChunk(b: Uint8Array, type: string): boolean {
  for (let at = 8; at + 8 <= b.length;) {
    const t = fourcc(b, at + 4)
    if (t === type) return true
    if (t === 'IDAT') return false
    at += 12 + u32be(b, at)
  }
  return false
}

/** Counts GIF image descriptors, stopping at the second one. */
function gifFrames(b: Uint8Array): number {
  let at = 13
  if (b[10]! & 0x80) at += 3 * (1 << ((b[10]! & 0x07) + 1))
  let frames = 0
  const skipSubBlocks = () => {
    while (at < b.length && b[at] !== 0) at += b[at]! + 1
    at++
  }
  while (at < b.length) {
    const block = b[at]
    if (block === 0x2c) {
      if (++frames > 1) return frames
      const packed = b[at + 9]!
      at += 10
      if (packed & 0x80) at += 3 * (1 << ((packed & 0x07) + 1))
      at++ // LZW minimum code size
      skipSubBlocks()
    } else if (block === 0x21) {
      at += 2
      skipSubBlocks()
    } else {
      break
    }
  }
  return frames
}

/** The file name a result gets: the original name with the extension of its format. */
export function outputName(name: string, format: OutputFormat): string {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  return `${stem}.${EXTENSION[format]}`
}

/** Unique names for a zip, adding " (2)", " (3)"… before the extension of repeats. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>()
  return names.map((name) => {
    let candidate = name
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ''
    for (let n = 2; seen.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${ext}`
    seen.add(candidate.toLowerCase())
    return candidate
  })
}
