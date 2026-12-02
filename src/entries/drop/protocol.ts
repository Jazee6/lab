import * as v from 'valibot'

/** Signaling messages between a Peer and the Session's Durable Object (ADR-0008). */

/** Keep-alive text answered by the Durable Object without waking it. */
export const PING = 'ping'
export const PONG = 'pong'
export const PING_MS = 25_000
/** A socket that hasn't pinged for this long is treated as gone. */
export const STALE_MS = 70_000
/** TURN credentials expire after this; Peers refresh them well before. */
export const TURN_TTL_S = 60 * 60
export const ICE_REFRESH_MS = 40 * 60 * 1000
/** Close code for a socket whose Peer connected again elsewhere (a reload, or a duplicated tab). */
export const REPLACED = 4001

const MAX_SIGNAL_CHARS = 64 * 1024
const id22 = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{22}$/))
const base64Url = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]+$/))

const ClientMessageSchema = v.variant('type', [
  /** Must be the first message on a socket; proves the Peer knows the Session ID. */
  v.object({ type: v.literal('hello'), sessionId: id22, peerId: id22 }),
  /** Sealed signaling for the other Peer; the server only forwards it. */
  v.object({
    type: v.literal('signal'),
    iv: v.pipe(base64Url, v.length(16)),
    ct: v.pipe(base64Url, v.maxLength(MAX_SIGNAL_CHARS)),
  }),
  /** The peer connection failed; ask for a fresh one. */
  v.object({ type: v.literal('restart') }),
  /** Fresh TURN credentials for the running connection. */
  v.object({ type: v.literal('ice') }),
])

export type ClientMessage = v.InferOutput<typeof ClientMessageSchema>

export type IceServer = { urls: string | string[]; username?: string; credential?: string }

export type ServerError = 'invalid' | 'rate_limited' | 'unauthorized' | 'full'

export type ServerMessage =
  /** Alone in the Session. */
  | { type: 'waiting' }
  /** Both Peers are here: build a new peer connection; the initiator makes the offer. */
  | { type: 'ready'; connectionId: string; initiator: boolean; iceServers: IceServer[] }
  | { type: 'peer-left' }
  | { type: 'signal'; iv: string; ct: string }
  | { type: 'ice'; iceServers: IceServer[] }
  | { type: 'error'; code: ServerError }

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_SIGNAL_CHARS + 100) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const result = v.safeParse(ClientMessageSchema, json)
  return result.success ? result.output : null
}

/** Browsers time out on port 53, which the TURN API lists as an alternate. */
export function usableIceServers(servers: IceServer[]): IceServer[] {
  return servers
    .map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) }))
    .filter((s) => s.urls.length > 0)
}

export const STUN_ONLY: IceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478'] }]
