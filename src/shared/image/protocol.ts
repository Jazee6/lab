import type { OutputFormat, SourceFormat } from './formats'
import type { WorkingSpace } from './plan'
import type { Settings } from './settings'

/**
 * Something worth telling about a result:
 * - original: re-encoding came out larger, so the original file (minus metadata) was kept.
 * - srgb: converted to sRGB, since the result can't carry the image's profile (AVIF and JPEG XL
 *   carry none; CMYK and grey profiles don't fit an RGB result).
 * - metadata-dropped: EXIF was asked for but AVIF and JPEG XL results can't carry it.
 * - first-frame: an animation was reduced to its first frame.
 */
export type Note = 'original' | 'srgb' | 'metadata-dropped' | 'first-frame'

export type ProcessResult = {
  blob: Blob
  format: OutputFormat
  width: number
  height: number
  notes: Note[]
}

/**
 * Something worth telling about an image opened for editing:
 * - first-frame: an animation was reduced to its first frame.
 * - srgb: its colours were converted to sRGB, losing a wider gamut.
 * - downscaled: it was larger than the GPU can hold, so it was shrunk to fit.
 */
export type DecodeNote = 'first-frame' | 'srgb' | 'downscaled'

/** An image opened for editing: upright pixels in its working space, and what to write back. */
export type Decoded = {
  source: SourceFormat
  image: ImageData
  space: WorkingSpace
  /** The source's Display P3 profile, if it carried one. */
  icc?: Uint8Array
  /** Upright, with embedded previews removed. */
  exif?: Uint8Array
  notes: DecodeNote[]
}

export type CodecRequest =
  | { id: number; kind: 'process'; file: Blob; settings: Settings; thumbnail: boolean }
  /** A PNG of any supported image (or result), for showing what the browser can't. */
  | { id: number; kind: 'preview'; file: Blob }
  /** Opens an image for editing, shrinking it to maxEdge if it's larger. */
  | { id: number; kind: 'decode'; file: Blob; maxEdge: number }
  /** Encodes an edited image; space, icc and exif come from its Decoded. */
  | {
      id: number
      kind: 'encode'
      image: ImageData
      source: SourceFormat
      space: WorkingSpace
      icc?: Uint8Array
      exif?: Uint8Array
      settings: Settings
    }

export type CodecError = 'unsupported' | 'failed'

export type CodecResponse =
  | {
      id: number
      ok: true
      kind: 'process'
      source: SourceFormat
      result: ProcessResult
      thumbnail?: Blob
    }
  | { id: number; ok: true; kind: 'preview'; blob: Blob }
  | { id: number; ok: true; kind: 'decode'; decoded: Decoded }
  | { id: number; ok: true; kind: 'encode'; result: ProcessResult }
  | { id: number; ok: false; error: CodecError; message?: string }
