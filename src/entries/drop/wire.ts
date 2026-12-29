import * as v from 'valibot'

/**
 * Peer-to-peer messages on the data channel. Control messages are JSON text; file bytes are
 * binary messages that always belong to the sender's current Transfer, announced by `begin`.
 * Positions count bytes across all files of a Transfer, in order.
 */

const MAX_CONTROL_CHARS = 1024 * 1024
const MAX_FILES = 10_000
const id = v.pipe(v.string(), v.uuid())
const byteCount = v.pipe(v.number(), v.integer(), v.minValue(0))

const FileMetaSchema = v.object({
  path: v.pipe(v.string(), v.minLength(1), v.maxLength(4096)),
  size: byteCount,
  type: v.pipe(v.string(), v.maxLength(256)),
  lastModified: byteCount,
})

export type FileMeta = v.InferOutput<typeof FileMetaSchema>

const ControlSchema = v.variant('type', [
  /** First message on every channel: tells whether the other page is the one from before. */
  v.object({ type: v.literal('hello'), instanceId: v.pipe(v.string(), v.maxLength(64)) }),
  v.object({
    type: v.literal('offer'),
    id,
    kind: v.picklist(['file', 'folder']),
    name: v.pipe(v.string(), v.minLength(1), v.maxLength(255)),
    files: v.pipe(v.array(FileMetaSchema), v.minLength(1), v.maxLength(MAX_FILES)),
  }),
  /** Start, or after a reconnect resume, sending from this position. */
  v.object({ type: v.literal('accept'), id, position: byteCount }),
  v.object({ type: v.literal('reject'), id }),
  v.object({ type: v.literal('cancel'), id }),
  /** The bytes that follow continue this Transfer at this position. */
  v.object({ type: v.literal('begin'), id, position: byteCount }),
  /** The receiver has stored everything before this position. */
  v.object({ type: v.literal('ack'), id, position: byteCount }),
  /** The receiver has stored the whole Transfer. */
  v.object({ type: v.literal('done'), id }),
])

export type Control = v.InferOutput<typeof ControlSchema>

export function parseControl(raw: string): Control | null {
  if (raw.length > MAX_CONTROL_CHARS) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const result = v.safeParse(ControlSchema, json)
  return result.success ? result.output : null
}

export const totalSize = (files: readonly { size: number }[]) =>
  files.reduce((sum, f) => sum + f.size, 0)

/** The file a position falls in and the offset inside it; positions past the end clamp to it. */
export function locate(files: readonly { size: number }[], position: number) {
  let start = 0
  for (let index = 0; index < files.length; index++) {
    const size = files[index]?.size ?? 0
    if (position < start + size) return { index, offset: position - start }
    start += size
  }
  return { index: files.length, offset: 0 }
}
