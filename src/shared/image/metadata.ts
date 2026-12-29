import type { OutputFormat, SourceFormat } from './formats'
import { readHeifMeta } from './heif-meta'
import { readJpegMeta, writeJpegMeta } from './jpeg-meta'
import { readPngMeta, writePngMeta } from './png-meta'
import { readWebpMeta, writeWebpMeta } from './webp-meta'

/** ITU-T H.273 colour description, as an nclx colr box carries it. */
export type Nclx = { primaries: number; transfer: number; matrix: number }

/** What we carry over from a source image: its colour description and its EXIF (as TIFF). */
export type Metadata = { icc?: Uint8Array; nclx?: Nclx; exif?: Uint8Array }

export async function readMeta(format: SourceFormat, b: Uint8Array): Promise<Metadata> {
  switch (format) {
    case 'jpeg':
      return readJpegMeta(b)
    case 'png':
      return readPngMeta(b)
    case 'webp':
      return readWebpMeta(b)
    case 'avif':
    case 'heic':
    case 'jxl':
      return readHeifMeta(b)
    case 'gif':
      return {}
  }
}

/** Replaces the ICC profile and EXIF of a JPEG, PNG or WebP; other formats are returned as they are. */
export async function writeMeta(
  format: OutputFormat,
  b: Uint8Array,
  meta: Pick<Metadata, 'icc' | 'exif'>,
): Promise<Uint8Array> {
  switch (format) {
    case 'jpeg':
      return writeJpegMeta(b, meta)
    case 'png':
      return writePngMeta(b, meta)
    case 'webp':
      return writeWebpMeta(b, meta)
    default:
      return b
  }
}
