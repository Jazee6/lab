import { ascii, be32, concat, fourcc, u32be } from './bytes'
import { toTiff } from './exif'
import type { Metadata } from './metadata'

const SIGNATURE_LENGTH = 8
/** Chunks that hold metadata we replace or drop. sRGB goes too: it would contradict an iCCP. */
const STRIPPED = new Set(['iCCP', 'sRGB', 'eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

type Chunk = { type: string; start: number; end: number; data: Uint8Array }

function chunks(b: Uint8Array): Chunk[] {
  const list: Chunk[] = []
  for (let at = SIGNATURE_LENGTH; at + 12 <= b.length;) {
    const length = u32be(b, at)
    const end = at + 12 + length
    if (end > b.length) break
    list.push({
      type: fourcc(b, at + 4),
      start: at,
      end,
      data: b.subarray(at + 8, at + 8 + length),
    })
    at = end
  }
  return list
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff
  for (const p of parts) for (const v of p) c = CRC_TABLE[(c ^ v) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const t = ascii(type)
  return concat([be32(data.length), t, data, be32(crc32([t, data]))])
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function readPngMeta(b: Uint8Array): Promise<Metadata> {
  let icc: Uint8Array | undefined
  let exif: Uint8Array | undefined
  for (const c of chunks(b)) {
    if (c.type === 'IDAT') break
    if (c.type === 'iCCP' && !icc) {
      // Profile name, NUL, compression method (0 = zlib), then the compressed profile.
      const nul = c.data.indexOf(0)
      if (nul > 0 && c.data[nul + 1] === 0) {
        try {
          icc = await pipe(c.data.subarray(nul + 2), new DecompressionStream('deflate'))
        } catch {
          icc = undefined
        }
      }
    } else if (c.type === 'eXIf' && !exif) {
      exif = c.data.slice()
    }
  }
  // eXIf may also follow IDAT.
  if (!exif)
    exif = chunks(b)
      .find((c) => c.type === 'eXIf')
      ?.data.slice()
  return { icc, exif }
}

/** The PNG with its ICC profile, EXIF and text chunks replaced by the given metadata. */
export async function writePngMeta(b: Uint8Array, meta: Metadata): Promise<Uint8Array> {
  const parts: Uint8Array[] = [b.subarray(0, SIGNATURE_LENGTH)]
  for (const c of chunks(b)) {
    if (STRIPPED.has(c.type)) continue
    parts.push(b.subarray(c.start, c.end))
    // iCCP and eXIf go right after IHDR, well before PLTE and IDAT.
    if (c.type === 'IHDR') {
      if (meta.icc) {
        const compressed = await pipe(meta.icc, new CompressionStream('deflate'))
        parts.push(chunk('iCCP', concat([ascii('ICC Profile'), Uint8Array.of(0, 0), compressed])))
      }
      if (meta.exif) parts.push(chunk('eXIf', toTiff(meta.exif)))
    }
  }
  return concat(parts)
}
