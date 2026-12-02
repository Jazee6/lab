import { DurableObject } from 'cloudflare:workers'

import { BOARD_ID_RE, routeIdFor } from './crypto'
import {
  type ClientMessage,
  type ClipRecord,
  IDLE_MS,
  MAX_CLIPS,
  parseClientMessage,
  PING,
  PONG,
  type ServerMessage,
} from './protocol'

/**
 * Worker-level pieces of the clipboard Tool (ADR-0007), wired up in src/server.ts:
 * the WebSocket endpoint and the per-Board Durable Object. The URL carries only the Route ID;
 * a socket may read or write once its first message presents the matching Board ID. The server
 * never sees the Board Key or plaintext.
 */

export const SOCKET_PREFIX = '/_ws/clipboard/'

const rateLimited = async (env: Env, ip: string) =>
  !(await env.RATE_LIMITER.limit({ key: `clipboard:${ip}` })).success

const clientIp = (request: Request) => request.headers.get('cf-connecting-ip') ?? 'unknown'

const routeIdOf = (request: Request) => new URL(request.url).pathname.slice(SOCKET_PREFIX.length)

export async function handleClipboardSocket(request: Request, env: Env): Promise<Response> {
  const routeId = routeIdOf(request)
  if (!BOARD_ID_RE.test(routeId)) return new Response(null, { status: 404 })
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response(null, { status: 426, headers: { upgrade: 'websocket' } })
  }
  if (await rateLimited(env, clientIp(request))) return new Response(null, { status: 429 })
  return env.CLIPBOARD_BOARD.getByName(routeId).fetch(request)
}

type Attachment = { ip: string; routeId: string; authed: boolean }

/** Policy-violation close code, for a socket that fails the hello. */
const UNAUTHORIZED = 1008

export class ClipboardBoard extends DurableObject<Env> {
  #tableReady = false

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
      authed: false,
    } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const message = parseClientMessage(raw)
    if (!message) return send(ws, { type: 'error', code: 'invalid' })
    const attachment = ws.deserializeAttachment() as Attachment
    if (!attachment.authed) return this.#hello(ws, attachment, message)
    if (message.type === 'hello') return
    if (await rateLimited(this.env, attachment.ip)) {
      return send(ws, { type: 'error', code: 'rate_limited' })
    }
    this.#apply(message)
    await this.#touch()
  }

  webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason)
    } catch {
      // Already closed.
    }
    this.#broadcast({ type: 'devices', count: this.#sockets(ws).length })
  }

  webSocketError(ws: WebSocket) {
    this.#broadcast({ type: 'devices', count: this.#sockets(ws).length })
  }

  /** Seven days without activity: the Board is deleted, unless a device is still connected. */
  async alarm() {
    if (this.#sockets().length > 0) return this.#touch()
    await this.ctx.storage.deleteAll()
    this.#tableReady = false
  }

  async #hello(ws: WebSocket, attachment: Attachment, message: ClientMessage) {
    if (message.type !== 'hello' || (await routeIdFor(message.boardId)) !== attachment.routeId) {
      send(ws, { type: 'error', code: 'unauthorized' })
      return ws.close(UNAUTHORIZED, 'unauthorized')
    }
    ws.serializeAttachment({ ...attachment, authed: true } satisfies Attachment)
    await this.#touch()
    const devices = this.#sockets().length
    send(ws, { type: 'snapshot', clips: this.#list(), devices })
    this.#broadcast({ type: 'devices', count: devices }, ws)
  }

  #apply(message: Exclude<ClientMessage, { type: 'hello' }>) {
    const sql = this.#sql()
    switch (message.type) {
      case 'add': {
        const clip: ClipRecord = {
          id: crypto.randomUUID(),
          iv: message.iv,
          ct: message.ct,
          at: Date.now(),
        }
        sql.exec(
          'INSERT INTO clips (id, iv, ct, at) VALUES (?, ?, ?, ?)',
          clip.id,
          clip.iv,
          clip.ct,
          clip.at,
        )
        sql.exec(
          'DELETE FROM clips WHERE id NOT IN (SELECT id FROM clips ORDER BY at DESC LIMIT ?)',
          MAX_CLIPS,
        )
        return this.#broadcast({ type: 'added', clip })
      }
      case 'delete':
        sql.exec('DELETE FROM clips WHERE id = ?', message.id)
        return this.#broadcast({ type: 'deleted', id: message.id })
      case 'clear':
        sql.exec('DELETE FROM clips')
        return this.#broadcast({ type: 'cleared' })
    }
  }

  #list(): ClipRecord[] {
    return this.#sql()
      .exec<ClipRecord>('SELECT id, iv, ct, at FROM clips ORDER BY at DESC LIMIT ?', MAX_CLIPS)
      .toArray()
  }

  #sql() {
    const sql = this.ctx.storage.sql
    if (!this.#tableReady) {
      sql.exec(
        'CREATE TABLE IF NOT EXISTS clips (id TEXT PRIMARY KEY, iv TEXT NOT NULL, ct TEXT NOT NULL, at INTEGER NOT NULL)',
      )
      this.#tableReady = true
    }
    return sql
  }

  #touch() {
    return this.ctx.storage.setAlarm(Date.now() + IDLE_MS)
  }

  /** Open sockets that passed the hello. */
  #sockets(except?: WebSocket) {
    return this.ctx
      .getWebSockets()
      .filter(
        (ws) =>
          ws !== except &&
          ws.readyState === WebSocket.OPEN &&
          (ws.deserializeAttachment() as Attachment).authed,
      )
  }

  #broadcast(message: ServerMessage, except?: WebSocket) {
    for (const ws of this.#sockets(except)) send(ws, message)
  }
}

function send(ws: WebSocket, message: ServerMessage) {
  try {
    ws.send(JSON.stringify(message))
  } catch {
    // The socket closed in the meantime; its close handler updates the others.
  }
}
