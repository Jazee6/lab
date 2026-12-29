import * as v from 'valibot'

/** Shared by the Board's Durable Object and the page. */

export const MAX_CIPHER_BYTES = 64 * 1024
export const MAX_CLIPS = 50
export const IDLE_MS = 7 * 24 * 60 * 60 * 1000
/** Keep-alive text answered by the Durable Object without waking it. */
export const PING = 'ping'
export const PONG = 'pong'

/** Unpadded base64url length of MAX_CIPHER_BYTES. */
const MAX_CT_CHARS = Math.ceil((MAX_CIPHER_BYTES * 4) / 3)
const base64Url = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]+$/))

const ClientMessageSchema = v.variant('type', [
  /** Must be the first message on a socket; proves the device knows the Board ID. */
  v.object({
    type: v.literal('hello'),
    boardId: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{22}$/)),
  }),
  v.object({
    type: v.literal('add'),
    iv: v.pipe(base64Url, v.length(16)),
    ct: v.pipe(base64Url, v.minLength(22), v.maxLength(MAX_CT_CHARS)),
  }),
  v.object({ type: v.literal('delete'), id: v.pipe(v.string(), v.uuid()) }),
  v.object({ type: v.literal('clear') }),
])

export type ClientMessage = v.InferOutput<typeof ClientMessageSchema>

/** A Clip as the server stores it: ciphertext only. */
export type ClipRecord = { id: string; iv: string; ct: string; at: number }

export type ServerError = 'invalid' | 'rate_limited' | 'unauthorized'

export type ServerMessage =
  | { type: 'snapshot'; clips: ClipRecord[]; devices: number }
  | { type: 'added'; clip: ClipRecord }
  | { type: 'deleted'; id: string }
  | { type: 'cleared' }
  | { type: 'devices'; count: number }
  | { type: 'error'; code: ServerError }

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_CT_CHARS + 100) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const result = v.safeParse(ClientMessageSchema, json)
  return result.success ? result.output : null
}

export type ClipEvent<T> =
  | { type: 'snapshot'; clips: T[] }
  | { type: 'added'; clip: T }
  | { type: 'deleted'; id: string }
  | { type: 'cleared' }

/** Newest first, at most MAX_CLIPS, one per id: the same rules the Durable Object applies. */
export function applyClipEvent<T extends { id: string; at: number }>(
  clips: T[],
  event: ClipEvent<T>,
): T[] {
  switch (event.type) {
    case 'snapshot':
      return normalize(event.clips)
    case 'added':
      return normalize([event.clip, ...clips.filter((c) => c.id !== event.clip.id)])
    case 'deleted':
      return clips.filter((c) => c.id !== event.id)
    case 'cleared':
      return []
  }
}

const normalize = <T extends { id: string; at: number }>(clips: T[]) =>
  clips.toSorted((a, b) => b.at - a.at).slice(0, MAX_CLIPS)
