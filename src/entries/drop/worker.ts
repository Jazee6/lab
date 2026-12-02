import { DurableObject } from 'cloudflare:workers'

import { routeIdFor, SESSION_ID_RE } from './crypto'
import {
  type ClientMessage,
  type IceServer,
  parseClientMessage,
  PING,
  PONG,
  REPLACED,
  type ServerMessage,
  STALE_MS,
  STUN_ONLY,
  TURN_TTL_S,
  usableIceServers,
} from './protocol'

/**
 * Worker-level pieces of the drop Tool (ADR-0008), wired up in src/server.ts: the WebSocket
 * endpoint and the per-Session Durable Object. The DO stores nothing; it admits at most two
 * Peers, forwards their sealed signaling and hands out short-lived TURN credentials once both
 * are present. Files never pass through it.
 */

export const SOCKET_PREFIX = '/_ws/drop/'

/** Optional secrets: without them Peers fall back to STUN only. */
type TurnEnv = { TURN_KEY_ID?: string; TURN_KEY_API_TOKEN?: string }

const rateLimited = async (env: Env, ip: string) =>
  !(await env.RATE_LIMITER.limit({ key: `drop:${ip}` })).success

const clientIp = (request: Request) => request.headers.get('cf-connecting-ip') ?? 'unknown'

const routeIdOf = (request: Request) => new URL(request.url).pathname.slice(SOCKET_PREFIX.length)

export async function handleDropSocket(request: Request, env: Env): Promise<Response> {
  const routeId = routeIdOf(request)
  if (!SESSION_ID_RE.test(routeId)) return new Response(null, { status: 404 })
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response(null, { status: 426, headers: { upgrade: 'websocket' } })
  }
  if (await rateLimited(env, clientIp(request))) return new Response(null, { status: 429 })
  return env.DROP_SESSION.getByName(routeId).fetch(request)
}

async function turnServers(env: Env): Promise<IceServer[]> {
  const { TURN_KEY_ID, TURN_KEY_API_TOKEN } = env as Env & TurnEnv
  if (!TURN_KEY_ID || !TURN_KEY_API_TOKEN) return STUN_ONLY
  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${TURN_KEY_API_TOKEN}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ ttl: TURN_TTL_S }),
      },
    )
    if (!response.ok) return STUN_ONLY
    const { iceServers } = (await response.json()) as { iceServers?: IceServer[] }
    return iceServers ? usableIceServers(iceServers) : STUN_ONLY
  } catch {
    // TURN is a fallback: a failure here must not block a direct connection.
    return STUN_ONLY
  }
}

type Attachment = { ip: string; routeId: string; peerId: string | null; joinedAt: number }

/** Policy-violation close code, for a socket that fails the hello or finds the Session full. */
const POLICY = 1008
const MAX_PEERS = 2
/** Signals per socket per minute; ICE trickling sends a few dozen per connection. */
const MAX_SIGNALS = 300
/** Concurrent restart requests from both Peers collapse into one new connection. */
const RESTART_DEBOUNCE_MS = 3000

export class DropSession extends DurableObject<Env> {
  #signals = new WeakMap<WebSocket, { since: number; count: number }>()
  #lastReady = 0

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
  }

  async fetch(request: Request): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({
      ip: clientIp(request),
      routeId: routeIdOf(request),
      peerId: null,
      joinedAt: Date.now(),
    } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const message = parseClientMessage(raw)
    if (!message) return send(ws, { type: 'error', code: 'invalid' })
    const attachment = ws.deserializeAttachment() as Attachment
    if (!attachment.peerId) return this.#hello(ws, attachment, message)
    switch (message.type) {
      case 'hello':
        return
      case 'signal': {
        if (!this.#allowSignal(ws)) return send(ws, { type: 'error', code: 'rate_limited' })
        const other = this.#peers(ws)[0]
        if (other) send(other, { type: 'signal', iv: message.iv, ct: message.ct })
        return
      }
      case 'restart':
        if (Date.now() - this.#lastReady < RESTART_DEBOUNCE_MS) return
        if (this.#peers().length < MAX_PEERS) return
        if (await rateLimited(this.env, attachment.ip)) {
          return send(ws, { type: 'error', code: 'rate_limited' })
        }
        return this.#ready()
      case 'ice':
        if (this.#peers().length < MAX_PEERS) return
        if (await rateLimited(this.env, attachment.ip)) {
          return send(ws, { type: 'error', code: 'rate_limited' })
        }
        return send(ws, { type: 'ice', iceServers: await turnServers(this.env) })
    }
  }

  webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason)
    } catch {
      // Already closed.
    }
    this.#left(ws)
  }

  webSocketError(ws: WebSocket) {
    this.#left(ws)
  }

  async #hello(ws: WebSocket, attachment: Attachment, message: ClientMessage) {
    if (message.type !== 'hello' || (await routeIdFor(message.sessionId)) !== attachment.routeId) {
      send(ws, { type: 'error', code: 'unauthorized' })
      return ws.close(POLICY, 'unauthorized')
    }
    // A reload or a network switch can leave this Peer's old socket open; it gives way.
    for (const other of this.#peers(ws)) {
      if (peerIdOf(other) === message.peerId || this.#stale(other))
        other.close(REPLACED, 'replaced')
    }
    const others = this.#peers(ws)
    if (others.length >= MAX_PEERS) {
      send(ws, { type: 'error', code: 'full' })
      return ws.close(POLICY, 'full')
    }
    ws.serializeAttachment({ ...attachment, peerId: message.peerId } satisfies Attachment)
    if (others.length === 0) return send(ws, { type: 'waiting' })
    await this.#ready()
  }

  /** Both Peers start a fresh peer connection; the one with the smaller Peer ID offers. */
  async #ready() {
    const pair = this.#peers()
    if (pair.length !== MAX_PEERS) return
    this.#lastReady = Date.now()
    const iceServers = await turnServers(this.env)
    const connectionId = crypto.randomUUID()
    const initiator = pair.map(peerIdOf).toSorted()[0]
    for (const ws of pair) {
      send(ws, { type: 'ready', connectionId, initiator: peerIdOf(ws) === initiator, iceServers })
    }
  }

  #left(ws: WebSocket) {
    // When a Peer replaced its own socket the pair is still complete: nothing to tell.
    const remaining = this.#peers(ws)
    if (remaining.length < MAX_PEERS) {
      for (const other of remaining) send(other, { type: 'peer-left' })
    }
  }

  #stale(ws: WebSocket) {
    const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0
    const joinedAt = (ws.deserializeAttachment() as Attachment).joinedAt
    return Date.now() - Math.max(pinged, joinedAt) > STALE_MS
  }

  #allowSignal(ws: WebSocket) {
    const now = Date.now()
    const window = this.#signals.get(ws)
    if (!window || now - window.since > 60_000) {
      this.#signals.set(ws, { since: now, count: 1 })
      return true
    }
    window.count++
    return window.count <= MAX_SIGNALS
  }

  /** Open sockets that passed the hello. */
  #peers(except?: WebSocket) {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN && peerIdOf(ws) !== null)
  }
}

const peerIdOf = (ws: WebSocket) => (ws.deserializeAttachment() as Attachment).peerId

function send(ws: WebSocket, message: ServerMessage) {
  try {
    ws.send(JSON.stringify(message))
  } catch {
    // The socket closed in the meantime; its close handler tells the other Peer.
  }
}
