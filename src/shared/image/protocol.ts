import type { OutputFormat, SourceFormat } from './formats'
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

export type CodecRequest =
  | { id: number; kind: 'process'; file: Blob; settings: Settings; thumbnail: boolean }
  /** A PNG of any supported image (or result), for showing what the browser can't. */
  | { id: number; kind: 'preview'; file: Blob }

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
  | { id: number; ok: false; error: CodecError; message?: string }
