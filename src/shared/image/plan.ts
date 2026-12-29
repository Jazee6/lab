import { CARRIES_METADATA, type OutputFormat, type SourceFormat } from './formats'
import { type ColourKind, isP3Profile } from './icc'

/**
 * How to decode for a target format, and which profile to write afterwards:
 * - raw: keep the source's own colour space and write its profile (or our Display P3) back.
 * - srgb: let the decoder convert to sRGB; converted says whether that loses a wider gamut.
 */
export type ColourPlan =
  { decode: 'raw'; profile: 'source' | 'p3' } | { decode: 'srgb'; converted: boolean }

export function colourPlan(kind: ColourKind, target: OutputFormat): ColourPlan {
  if (kind === 'srgb') return { decode: 'srgb', converted: false }
  if (CARRIES_METADATA[target] && kind !== 'other') {
    return { decode: 'raw', profile: kind === 'icc' ? 'source' : 'p3' }
  }
  return { decode: 'srgb', converted: true }
}

/**
 * Whether the original file (with its EXIF and XMP stripped, unless kept) may stand in for a larger
 * result. Only for the same format at the same size, and only where we can strip its metadata. A
 * rotated original whose EXIF we'd strip would show sideways, so it's re-encoded instead.
 */
export function canKeepOriginal(input: {
  source: SourceFormat
  target: OutputFormat
  resized: boolean
  keepMetadata: boolean
  orientation: number
}): boolean {
  if (input.source !== input.target || input.resized) return false
  if (!CARRIES_METADATA[input.target]) return false
  return input.keepMetadata || input.orientation === 1
}

/**
 * The colour space an edited image is worked on, shown and tagged in: sRGB, or Display P3 for
 * P3-tagged sources (an ICC profile with P3 primaries, or nclx). Pixels in any other space are
 * converted to sRGB when the image is opened, since a canvas can't show them as they are.
 */
export type WorkingSpace = 'srgb' | 'p3'

export type WorkingPlan = {
  decode: 'raw' | 'srgb'
  space: WorkingSpace
  /** The source's own P3 profile, written back on export; absent means our own one. */
  icc?: Uint8Array
  /** A wider gamut was lost on the way to sRGB. */
  converted: boolean
}

export function workingPlan(kind: ColourKind, icc: Uint8Array | undefined): WorkingPlan {
  if (kind === 'p3') return { decode: 'raw', space: 'p3', converted: false }
  if (kind === 'icc' && icc && isP3Profile(icc)) {
    return { decode: 'raw', space: 'p3', icc, converted: false }
  }
  return { decode: 'srgb', space: 'srgb', converted: kind !== 'srgb' }
}
