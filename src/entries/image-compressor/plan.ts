import { CARRIES_METADATA, type OutputFormat, type SourceFormat } from './formats'
import type { ColourKind } from './icc'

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
