/// <reference lib="webworker" />
import { exifOrientation, uprightExif, withoutPreviews } from './exif'
/**
 * Decodes, resizes and encodes images off the main thread (ADR-0013). Every codec is a dynamic
 * import, so a worker only fetches the wasm of the formats it actually meets. Named codec.worker.ts
 * because an Entry's worker.ts is its Cloudflare side.
 */
import {
  CARRIES_METADATA,
  isAnimated,
  keepFormat,
  MIME,
  type OutputFormat,
  sniff,
  type SourceFormat,
} from './formats'
import { type ColourKind, colourKind, displayP3Profile } from './icc'
import { type Metadata, readMeta, writeMeta } from './metadata'
import { canKeepOriginal, colourPlan, workingPlan, type WorkingSpace } from './plan'
import type {
  CodecRequest,
  CodecResponse,
  Decoded,
  DecodeNote,
  Note,
  ProcessResult,
} from './protocol'
import { encodePlan, fitWithin, type Settings } from './settings'

declare const self: DedicatedWorkerGlobalScope

class Unsupported extends Error {}

const THUMBNAIL_EDGE = 160

/** Pixel buffers move to the other side instead of being copied: a large photo is hundreds of MB. */
const transferables = (response: CodecResponse): Transferable[] =>
  response.ok && response.kind === 'decode' ? [response.decoded.image.data.buffer] : []

self.addEventListener('message', (event: MessageEvent<CodecRequest>) => {
  void handle(event.data).then(
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
    (response) => self.postMessage(response, transferables(response)),
    (error: unknown) => {
      const response: CodecResponse = {
        id: event.data.id,
        ok: false,
        error: error instanceof Unsupported ? 'unsupported' : 'failed',
        message: error instanceof Error ? error.message : String(error),
      }
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
      self.postMessage(response)
    },
  )
})

async function handle(request: CodecRequest): Promise<CodecResponse> {
  if (request.kind === 'encode') {
    return { id: request.id, ok: true, kind: 'encode', result: await encodeEdited(request) }
  }
  const bytes = new Uint8Array(await request.file.arrayBuffer())
  const source = sniff(bytes)
  if (!source) throw new Unsupported('Unknown image format')
  const meta = await readMeta(source, bytes)
  if (request.kind === 'decode') {
    const decoded = await decodeForEditing(bytes, source, meta, request.maxEdge)
    return { id: request.id, ok: true, kind: 'decode', decoded }
  }
  if (request.kind === 'preview') {
    return { id: request.id, ok: true, kind: 'preview', blob: await preview(bytes, source, meta) }
  }
  const { result, image } = await processImage(bytes, source, meta, request.settings)
  const thumbnail = request.thumbnail ? await makeThumbnail(image) : undefined
  return { id: request.id, ok: true, kind: 'process', source, result, thumbnail }
}

async function processImage(
  bytes: Uint8Array,
  source: SourceFormat,
  meta: Metadata,
  settings: Settings,
): Promise<{ result: ProcessResult; image: ImageData }> {
  const target: OutputFormat = settings.format === 'original' ? keepFormat(source) : settings.format
  const kind = colourKind(meta)
  const plan = colourPlan(kind, target)
  const notes: Note[] = []
  if (isAnimated(source, bytes)) notes.push('first-frame')
  if (plan.decode === 'srgb' && plan.converted) notes.push('srgb')

  const decoded = await decode(bytes, source, meta, kind, plan.decode)
  const size = fitWithin(decoded.width, decoded.height, settings.maxEdge)
  const resized = size.width !== decoded.width || size.height !== decoded.height
  const image = resized ? await resize(decoded, size) : decoded

  let output = await encode(image, target, settings)
  // Embedded previews show the image before resizing; they're dropped with the rest of the noise.
  const exif =
    settings.keepMetadata && meta.exif
      ? withoutPreviews(uprightExif(meta.exif), { makerNote: false })
      : undefined
  if (settings.keepMetadata && meta.exif && (target === 'avif' || target === 'jxl')) {
    notes.push('metadata-dropped')
  }
  const icc =
    plan.decode === 'raw' ? (plan.profile === 'source' ? meta.icc : displayP3Profile()) : undefined
  if (icc || exif) output = await writeMeta(target, output, { icc, exif })

  const orientation = meta.exif ? exifOrientation(meta.exif) : 1
  const keepable = canKeepOriginal({
    source,
    target,
    resized,
    keepMetadata: settings.keepMetadata,
    orientation,
  })
  // An animated original would keep frames the result dropped.
  if (keepable && !notes.includes('first-frame')) {
    const original = settings.keepMetadata
      ? bytes
      : await writeMeta(target, bytes, { icc: meta.icc })
    if (original.length <= output.length) {
      output = original
      notes.push('original')
    }
  }

  return {
    result: {
      blob: new Blob([output as BlobPart], { type: MIME[target] }),
      format: target,
      width: image.width,
      height: image.height,
      notes,
    },
    image,
  }
}

async function decodeForEditing(
  bytes: Uint8Array,
  source: SourceFormat,
  meta: Metadata,
  maxEdge: number,
): Promise<Decoded> {
  const kind = colourKind(meta)
  const plan = workingPlan(kind, meta.icc)
  const notes: DecodeNote[] = []
  if (isAnimated(source, bytes)) notes.push('first-frame')
  if (plan.converted) notes.push('srgb')
  let image = await decode(bytes, source, meta, kind, plan.decode)
  const size = fitWithin(image.width, image.height, maxEdge)
  if (size.width !== image.width || size.height !== image.height) {
    image = await resize(image, size)
    notes.push('downscaled')
  }
  return {
    source,
    image,
    space: plan.space,
    icc: plan.icc,
    // A MakerNote preview would show what a Redaction hides.
    exif: meta.exif ? withoutPreviews(uprightExif(meta.exif), { makerNote: true }) : undefined,
    notes,
  }
}

async function encodeEdited(request: {
  image: ImageData
  source: SourceFormat
  space: WorkingSpace
  icc?: Uint8Array
  exif?: Uint8Array
  settings: Settings
}): Promise<ProcessResult> {
  const { settings } = request
  const target: OutputFormat =
    settings.format === 'original' ? keepFormat(request.source) : settings.format
  const notes: Note[] = []
  let image = request.image
  const size = fitWithin(image.width, image.height, settings.maxEdge)
  if (size.width !== image.width || size.height !== image.height) image = await resize(image, size)
  let icc: Uint8Array | undefined
  if (request.space === 'p3') {
    const profile = request.icc ?? displayP3Profile()
    if (CARRIES_METADATA[target]) icc = profile
    else {
      image = await toSrgb(image, profile)
      notes.push('srgb')
    }
  }
  const exif = settings.keepMetadata ? request.exif : undefined
  if (exif && !CARRIES_METADATA[target]) notes.push('metadata-dropped')
  let output = await encode(image, target, settings)
  if (icc || exif) output = await writeMeta(target, output, { icc, exif })
  return {
    blob: new Blob([output as BlobPart], { type: MIME[target] }),
    format: target,
    width: image.width,
    height: image.height,
    notes,
  }
}

/** Pixels in the space of an RGB profile, converted to sRGB by the browser through a tagged PNG. */
async function toSrgb(image: ImageData, icc: Uint8Array): Promise<ImageData> {
  const png = await writeMeta('png', await encode(image, 'png', null), { icc })
  return decodeNative(new Blob([png as BlobPart], { type: 'image/png' }), 'srgb')
}

/** Any source as a PNG the browser can show, with its colour profile kept. */
async function preview(bytes: Uint8Array, source: SourceFormat, meta: Metadata): Promise<Blob> {
  const kind = colourKind(meta)
  const plan = colourPlan(kind, 'png')
  const image = await decode(bytes, source, meta, kind, plan.decode)
  let png = await encode(image, 'png', null)
  if (plan.decode === 'raw') {
    png = await writeMeta('png', png, {
      icc: plan.profile === 'source' ? meta.icc : displayP3Profile(),
    })
  }
  return new Blob([png as BlobPart], { type: 'image/png' })
}

// Decoding

async function decode(
  bytes: Uint8Array,
  source: SourceFormat,
  meta: Metadata,
  kind: ColourKind,
  mode: 'raw' | 'srgb',
): Promise<ImageData> {
  if (source === 'heic') {
    const raw = await decodeHeic(bytes)
    if (mode === 'raw' || kind === 'srgb') return raw
    // libheif doesn't convert colour; let the browser do it by wrapping the pixels in a tagged PNG.
    const icc = meta.icc ?? (kind === 'p3' ? displayP3Profile() : undefined)
    return icc ? toSrgb(raw, icc) : raw
  }
  const blob = new Blob([bytes as BlobPart])
  try {
    return await decodeNative(blob, mode)
  } catch {
    return decodeWasm(bytes, source)
  }
}

async function decodeNative(blob: Blob, mode: 'raw' | 'srgb'): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob, {
    colorSpaceConversion: mode === 'raw' ? 'none' : 'default',
    imageOrientation: 'from-image',
    premultiplyAlpha: 'none',
  })
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No 2D context')
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

/** For formats the browser can't decode (JPEG XL in most, AVIF in old ones); pixels are sRGB. */
async function decodeWasm(bytes: Uint8Array, source: SourceFormat): Promise<ImageData> {
  const buffer = bytes.slice().buffer
  let image: ImageData | null = null
  switch (source) {
    case 'jxl':
      image = await (await import('@jsquash/jxl/decode')).default(buffer)
      break
    case 'avif':
      image = await (await import('@jsquash/avif/decode')).default(buffer)
      break
    case 'webp':
      image = await (await import('@jsquash/webp/decode')).default(buffer)
      break
    case 'jpeg':
      image = await (await import('@jsquash/jpeg/decode')).default(buffer)
      break
    case 'png':
      image = await (await import('@jsquash/png/decode')).default(buffer)
      break
    default:
      break
  }
  if (!image) throw new Unsupported(`Can't decode ${source}`)
  return image
}

type HeifModule = {
  heif_context_alloc(): unknown
  heif_context_free(context: unknown): void
  heif_context_read_from_memory(context: unknown, data: Uint8Array): { code: unknown }
  heif_js_context_get_primary_image_handle(context: unknown): { code?: number } | null
  heif_image_handle_release(handle: unknown): void
  heif_js_decode_image2(
    handle: unknown,
    colorspace: unknown,
    chroma: unknown,
  ): {
    code?: number
    image: unknown
    width: number
    height: number
    channels: { id: unknown; stride: number; data: Uint8Array; width: number; height: number }[]
  }
  heif_image_release(image: unknown): void
  heif_error_code: { heif_error_Ok: unknown }
  heif_colorspace: { heif_colorspace_RGB: unknown }
  heif_chroma: { heif_chroma_interleaved_RGBA: unknown }
  heif_channel: { heif_channel_interleaved: unknown }
}

let heif: Promise<HeifModule> | undefined

function loadHeif(): Promise<HeifModule> {
  heif ??= (async () => {
    const [{ default: factory }, { default: wasmUrl }] = await Promise.all([
      import('libheif-js/libheif-wasm/libheif.js'),
      import('libheif-js/libheif-wasm/libheif.wasm?url'),
    ])
    // Fetched here, so Emscripten doesn't fall back to a synchronous XHR inside the worker.
    const wasmBinary = await (await fetch(wasmUrl)).arrayBuffer()
    return new Promise<HeifModule>((resolve, reject) => {
      let module: HeifModule | undefined
      module = (factory as unknown as (options: object) => HeifModule)({
        wasmBinary,
        // May run before the factory returns; wait until module is assigned.
        onRuntimeInitialized: () => queueMicrotask(() => resolve(module!)),
        onAbort: (reason: unknown) => reject(new Error(String(reason))),
      })
    })
  })()
  return heif
}

/** The primary image, RGBA in its own colour space, with its rotation and mirroring applied. */
async function decodeHeic(bytes: Uint8Array): Promise<ImageData> {
  const lib = await loadHeif()
  const context = lib.heif_context_alloc()
  try {
    // Error codes are embind enum values, not numbers.
    const read = lib.heif_context_read_from_memory(context, bytes)
    if (read.code !== lib.heif_error_code.heif_error_Ok) {
      throw new Unsupported('Unreadable HEIC')
    }
    const image = lib.heif_js_context_get_primary_image_handle(context)
    if (!image || image.code) throw new Unsupported('No primary image')
    try {
      const decoded = lib.heif_js_decode_image2(
        image,
        lib.heif_colorspace.heif_colorspace_RGB,
        lib.heif_chroma.heif_chroma_interleaved_RGBA,
      )
      if (!decoded || decoded.code) throw new Unsupported('Undecodable HEIC')
      try {
        const channel = decoded.channels.find(
          (c) => c.id === lib.heif_channel.heif_channel_interleaved,
        )
        if (!channel) throw new Error('No interleaved channel')
        const { width, height } = decoded
        const pixels = new Uint8ClampedArray(width * height * 4)
        for (let y = 0; y < height; y++) {
          pixels.set(
            channel.data.subarray(y * channel.stride, y * channel.stride + width * 4),
            y * width * 4,
          )
        }
        return new ImageData(pixels, width, height)
      } finally {
        lib.heif_image_release(decoded.image)
      }
    } finally {
      lib.heif_image_handle_release(image)
    }
  } finally {
    lib.heif_context_free(context)
  }
}

// Resizing and encoding

async function resize(image: ImageData, size: { width: number; height: number }) {
  const { default: resizeImage } = await import('@jsquash/resize')
  return resizeImage(image, { ...size, method: 'lanczos3', premultiply: true, linearRGB: true })
}

/** JPEG has no alpha: transparent areas become white instead of whatever colour they hid. */
function flatten(image: ImageData): ImageData {
  const src = image.data
  let opaque = true
  for (let i = 3; i < src.length; i += 4) {
    if (src[i] !== 255) {
      opaque = false
      break
    }
  }
  if (opaque) return image
  const out = new Uint8ClampedArray(src.length)
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3]! / 255
    out[i] = src[i]! * a + 255 * (1 - a)
    out[i + 1] = src[i + 1]! * a + 255 * (1 - a)
    out[i + 2] = src[i + 2]! * a + 255 * (1 - a)
    out[i + 3] = 255
  }
  return new ImageData(out, image.width, image.height)
}

/** Encodes with the settings' plan for the format; null settings means a fast lossless PNG. */
async function encode(
  image: ImageData,
  format: OutputFormat,
  settings: Settings | null,
): Promise<Uint8Array> {
  if (!settings) {
    const { default: encodePng } = await import('@jsquash/png/encode')
    return new Uint8Array(await encodePng(image))
  }
  const plan = encodePlan(settings, format)
  switch (plan.format) {
    case 'png': {
      const { default: optimise } = await import('@jsquash/oxipng/optimise')
      return new Uint8Array(await optimise(image, { level: plan.level, optimiseAlpha: true }))
    }
    case 'jpeg': {
      const { default: encodeJpeg } = await import('@jsquash/jpeg/encode')
      return new Uint8Array(await encodeJpeg(flatten(image), { quality: plan.quality }))
    }
    case 'webp': {
      const { default: encodeWebp } = await import('@jsquash/webp/encode')
      return new Uint8Array(
        await encodeWebp(image, {
          quality: plan.quality,
          lossless: plan.lossless ? 1 : 0,
          method: 4,
          use_sharp_yuv: 1,
        }),
      )
    }
    case 'avif': {
      const { default: encodeAvif } = await import('@jsquash/avif/encode')
      return new Uint8Array(
        await encodeAvif(image, { quality: plan.quality, lossless: plan.lossless, speed: 6 }),
      )
    }
    case 'jxl': {
      const { default: encodeJxl } = await import('@jsquash/jxl/encode')
      return new Uint8Array(
        await encodeJxl(image, { quality: plan.quality, lossless: plan.lossless, effort: 7 }),
      )
    }
  }
}

async function makeThumbnail(image: ImageData): Promise<Blob | undefined> {
  try {
    const scale = Math.min(1, THUMBNAIL_EDGE / Math.max(image.width, image.height))
    const width = Math.max(1, Math.round(image.width * scale))
    const height = Math.max(1, Math.round(image.height * scale))
    const bitmap = await createImageBitmap(image, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high',
    })
    const canvas = new OffscreenCanvas(width, height)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    return await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })
  } catch {
    return undefined
  }
}
