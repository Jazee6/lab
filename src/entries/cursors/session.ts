import * as Moq from '@moq/net'

import { type CanvasCrypto, openFrame, sealFrame, toBase64Url } from './crypto'
import {
  canvasPrefix,
  type CursorState,
  decodeState,
  encodeState,
  extendTrail,
  HEARTBEAT_MS,
  participantIdOf,
  participantPath,
  SEND_INTERVAL_MS,
  STALE_MS,
  TRACK,
  type TrailPoint,
} from './protocol'

/** Another Participant as this page last heard them; mutated in place on every frame. */
export type Peer = {
  id: string
  state: CursorState
  trail: TrailPoint[]
  /** performance.now() of the last frame. */
  lastAt: number
  /** When the relay announced them; firstFrameMs is how long their first frame took after that. */
  announcedAt: number
  firstFrameMs: number | null
  /** Frame arrival times within the last second, for the rate readout. */
  recent: number[]
  group: number
}

export type RosterEntry = {
  id: string
  color: number
  animal: number
  rate: number
  firstFrameMs: number
  group: number
}

export type CanvasStatus = 'connecting' | 'connected' | 'disconnected' | 'failed'

export type Identity = { id: string; color: number; animal: number }

export const newParticipantId = () => toBase64Url(crypto.getRandomValues(new Uint8Array(8)))

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Joins one Canvas on the MoQ relay (ADR-0009): publishes this Participant's cursor as a
 * broadcast and follows every other Participant's broadcast the relay announces under the
 * Canvas. Framework-free; the React hook wraps it.
 */
export function joinCanvas({
  canvas,
  relayUrl,
  self,
  onStatus,
  websocket = false,
}: {
  canvas: CanvasCrypto
  relayUrl: string
  self: Identity
  onStatus: (status: CanvasStatus) => void
  /** Cloudflare's relay refuses WebSocket upgrades, so the fallback is off unless asked for. */
  websocket?: boolean
}) {
  let closed = false
  const peers = new Map<string, Peer>()
  const origin = new Moq.Origin.Producer()
  const connection = new Moq.Connection({
    url: new URL(relayUrl),
    publish: origin.consume(),
    consume: origin,
    websocket: { enabled: websocket },
  })

  const stopStatus = connection.status.subscribe(onStatus)
  const stopError = connection.error.subscribe((e) => e && onStatus('failed'))

  // Publishing: one broadcast with one track. Frames are sealed asynchronously, so they go
  // through a queue to reach the track in order.
  const myPath = participantPath(canvas.canvasId, self.id)
  const broadcast = origin.createBroadcast(Moq.Path.from(myPath))
  const track = broadcast.createTrack(TRACK)
  broadcast.announce()

  let state: CursorState = { color: self.color, animal: self.animal, x: null, y: null }
  let group: Moq.Group.Producer | undefined
  let groupStartedAt = 0
  let queue = Promise.resolve()
  let lastSentAt = 0
  let pendingSend: ReturnType<typeof setTimeout> | undefined

  const publish = () => {
    const snapshot = state
    lastSentAt = performance.now()
    queue = queue
      .then(async () => {
        const payload = await sealFrame(canvas, myPath, encodeState(snapshot))
        if (closed) return
        const now = performance.now()
        // New groups only on the heartbeat's schedule: the relay drops subscriptions that see
        // a new group start while the previous one is still arriving (moq-rs#238).
        if (!group || now - groupStartedAt >= HEARTBEAT_MS) {
          group?.close()
          group = track.appendGroup()
          groupStartedAt = now
        }
        group.writeFrame({ payload, timestamp: Moq.Time.Timestamp.now() })
      })
      .catch(() => {})
  }

  /** Throttled to SEND_INTERVAL_MS; the latest position always goes out. */
  const move = (x: number | null, y: number | null) => {
    if (closed) return
    state = { ...state, x, y }
    if (pendingSend) return
    const wait = SEND_INTERVAL_MS - (performance.now() - lastSentAt)
    if (wait <= 0) return publish()
    pendingSend = setTimeout(() => {
      pendingSend = undefined
      publish()
    }, wait)
  }

  publish()
  const heartbeat = setInterval(publish, HEARTBEAT_MS)

  // Subscribing: follow each Participant the relay announces under this Canvas.
  const following = new Map<string, Moq.Origin.Requesting>()
  const announced = origin.announced(Moq.Path.Pattern.parse(`${canvasPrefix(canvas.canvasId)}/*`))

  const receive = async (id: string, path: string, payload: Uint8Array, sequence: number) => {
    const plaintext = await openFrame(canvas, path, payload)
    const next = plaintext && decodeState(plaintext)
    const peer = peers.get(id)
    if (!next || !peer || closed) return
    const now = performance.now()
    peer.state = next
    peer.trail = extendTrail(peer.trail, next, now)
    peer.lastAt = now
    peer.firstFrameMs ??= Math.round(now - peer.announcedAt)
    peer.recent.push(now)
    peer.group = sequence
  }

  const follow = async (id: string, path: string, request: Moq.Origin.Requesting) => {
    for (;;) {
      if (closed || following.get(id) !== request) return
      const active = request.active.peek() ?? (await request.active.changed())
      if (!active) continue
      const subscriber = active.track(TRACK).subscribe()
      try {
        for (;;) {
          const g = await subscriber.recvGroup()
          if (!g) break
          for (;;) {
            const frame = await g.readFrame()
            if (!frame) break
            await receive(id, path, frame.payload, g.sequence)
          }
        }
      } catch {
        // A reset group or track; resubscribe below.
      } finally {
        subscriber.close()
      }
      if (request.active.peek() === active) {
        await Promise.race([request.active.changed(), sleep(HEARTBEAT_MS)])
      }
    }
  }

  void (async () => {
    for await (const update of announced) {
      const id = participantIdOf(canvas.canvasId, update.prefix)
      if (!id || id === self.id) continue
      if (update.kind === 'retracted') {
        following.get(id)?.close()
        following.delete(id)
        peers.delete(id)
        continue
      }
      if (following.has(id)) continue
      const request = origin.request(update.prefix)
      following.set(id, request)
      const now = performance.now()
      peers.set(id, {
        id,
        state: { color: 0, animal: 0, x: null, y: null },
        trail: [],
        lastAt: now,
        announcedAt: now,
        firstFrameMs: null,
        recent: [],
        group: -1,
      })
      void follow(id, update.prefix, request)
    }
  })()

  /** Participants heard from recently; hides the ones silent for longer than STALE_MS. */
  const roster = (): RosterEntry[] => {
    const now = performance.now()
    const entries: RosterEntry[] = []
    for (const peer of peers.values()) {
      const stale = now - peer.lastAt > STALE_MS
      if (stale) {
        peer.state = { ...peer.state, x: null, y: null }
        peer.trail = []
      }
      peer.recent = peer.recent.filter((t) => now - t < 1000)
      if (stale || peer.firstFrameMs === null) continue
      entries.push({
        id: peer.id,
        color: peer.state.color,
        animal: peer.state.animal,
        rate: peer.recent.length,
        firstFrameMs: peer.firstFrameMs,
        group: peer.group,
      })
    }
    return entries.toSorted((a, b) => a.id.localeCompare(b.id))
  }

  const close = () => {
    closed = true
    clearTimeout(pendingSend)
    clearInterval(heartbeat)
    stopStatus()
    stopError()
    announced.close()
    for (const request of following.values()) request.close()
    following.clear()
    peers.clear()
    group?.close()
    track.close()
    broadcast.close()
    connection.close()
    origin.close()
  }

  return { peers, move, roster, close }
}
