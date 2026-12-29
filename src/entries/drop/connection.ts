import {
  openSession,
  openSignal,
  randomId,
  safetyCode,
  sdpFingerprint,
  sealSignal,
  type SessionCrypto,
} from './crypto'
import { type Channel, type Transfer, TransferEngine } from './engine'
import type { Selection } from './paths'
import {
  type ClientMessage,
  ICE_REFRESH_MS,
  type IceServer,
  PING,
  PING_MS,
  PONG,
  REPLACED,
  type ServerMessage,
} from './protocol'

/**
 * One Peer's side of a Session: the signaling socket to the Session's Durable Object, the
 * WebRTC peer connection of the current Connection, and the TransferEngine that outlives both.
 */

export type LinkStatus =
  | 'connecting'
  /** Alone in the Session. */
  | 'waiting'
  /** The other Peer is here; the peer connection is being set up. */
  | 'linking'
  | 'connected'
  /** The signaling socket dropped; reconnecting. */
  | 'offline'
  | 'full'
  /** This Peer opened the Session again in another tab. */
  | 'replaced'

export type Route = 'direct' | 'relay'

export type DropState = {
  status: LinkStatus
  route: Route | null
  /** The current Connection's Safety Code, once its data channel is open. */
  safetyCode: string | null
  transfers: Transfer[]
}

type Signal =
  | { c: string; kind: 'description'; description: RTCSessionDescriptionInit }
  | { c: string; kind: 'candidate'; candidate: RTCIceCandidateInit }

type Connection = {
  id: string
  pc: RTCPeerConnection
  channel: RTCDataChannel | null
  candidates: RTCIceCandidateInit[]
  remoteSet: boolean
}

const MAX_BACKOFF_MS = 30_000
/** "disconnected" often recovers by itself; give it this long before starting over. */
const DISCONNECTED_GRACE_MS = 6000
const LOW_WATER_BYTES = 1024 * 1024
const MAX_CHUNK_BYTES = 256 * 1024
const FALLBACK_CHUNK_BYTES = 64 * 1024
const PROGRESS_THROTTLE_MS = 150
const RESTART_RETRY_MS = 5000

const socketUrl = (routeId: string) =>
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/_ws/drop/${routeId}`

/** Stable for this tab, so a reload replaces its old socket instead of finding the Session full. */
function tabPeerId() {
  const key = 'drop:peer-id'
  const existing = sessionStorage.getItem(key)
  if (existing && /^[A-Za-z0-9_-]{22}$/.test(existing)) return existing
  const id = randomId()
  sessionStorage.setItem(key, id)
  return id
}

export class DropClient {
  readonly #sessionKey: string
  readonly #listeners = new Set<() => void>()
  readonly #engine: TransferEngine
  #session: SessionCrypto | null = null
  /** One DTLS certificate per page, so the Safety Code survives reconnects. */
  #certificate: RTCCertificate | null = null
  #peerId = ''
  #socket: WebSocket | null = null
  #socketOpen = false
  #everOpened = false
  #peerPresent = false
  #terminal: 'full' | 'replaced' | null = null
  #conn: Connection | null = null
  #channelOpen = false
  #route: Route | null = null
  #safetyCode: string | null = null
  #running = false
  #generation = 0
  #attempt = 0
  #timers = new Set<ReturnType<typeof setTimeout>>()
  #ping: ReturnType<typeof setInterval> | undefined
  #iceRefresh: ReturnType<typeof setInterval> | undefined
  #signals = Promise.resolve()
  #state: DropState = { status: 'connecting', route: null, safetyCode: null, transfers: [] }
  #progressTimer: ReturnType<typeof setTimeout> | undefined
  #onRateLimited: () => void

  constructor(sessionKey: string, onRateLimited: () => void) {
    this.#sessionKey = sessionKey
    this.#onRateLimited = onRateLimited
    this.#engine = new TransferEngine(randomId(), (urgent) => this.#engineChanged(urgent))
  }

  // React store

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  getState = () => this.#state

  // Lifecycle

  start() {
    if (this.#running) return
    this.#running = true
    this.#peerId = tabPeerId()
    const generation = ++this.#generation
    window.addEventListener('online', this.#wake)
    document.addEventListener('visibilitychange', this.#wake)
    const certificate = RTCPeerConnection.generateCertificate({
      name: 'ECDSA',
      namedCurve: 'P-256',
    } as EcKeyGenParams).catch(() => null)
    void Promise.all([openSession(this.#sessionKey), certificate]).then(([session, cert]) => {
      this.#session = session
      this.#certificate ??= cert
      if (this.#running && generation === this.#generation) this.#connect()
    })
  }

  stop() {
    this.#running = false
    window.removeEventListener('online', this.#wake)
    document.removeEventListener('visibilitychange', this.#wake)
    for (const timer of this.#timers) clearTimeout(timer)
    this.#timers.clear()
    clearInterval(this.#ping)
    clearInterval(this.#iceRefresh)
    clearTimeout(this.#progressTimer)
    this.#closePeer()
    const socket = this.#socket
    this.#socket = null
    this.#socketOpen = false
    socket?.close()
  }

  // Transfers

  send(selection: Selection) {
    return this.#engine.offer(selection)
  }

  accept: TransferEngine['accept'] = (id, sink) => this.#engine.accept(id, sink)
  reject = (id: string) => this.#engine.reject(id)
  cancel = (id: string) => this.#engine.cancel(id)
  dismiss = (id: string) => this.#engine.dismiss(id)

  hasOpenTransfers() {
    return this.#engine.transfers.some((t) => t.status === 'active' || t.status === 'paused')
  }

  // Signaling

  #wake = () => {
    if (
      document.visibilityState === 'visible' &&
      this.#running &&
      !this.#socket &&
      !this.#terminal
    ) {
      this.#connect()
    }
  }

  #later(fn: () => void, ms: number) {
    const timer = setTimeout(() => {
      this.#timers.delete(timer)
      fn()
    }, ms)
    this.#timers.add(timer)
  }

  #connect() {
    const session = this.#session
    if (!session || this.#terminal) return
    const ws = new WebSocket(socketUrl(session.routeId))
    this.#socket = ws
    ws.addEventListener('open', () => {
      if (this.#socket !== ws) return
      this.#attempt = 0
      this.#socketOpen = true
      this.#everOpened = true
      this.#signal({ type: 'hello', sessionId: session.sessionId, peerId: this.#peerId })
      clearInterval(this.#ping)
      this.#ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(PING), PING_MS)
      this.#emit()
    })
    ws.addEventListener('message', (e) => {
      if (this.#socket !== ws || typeof e.data !== 'string' || e.data === PONG) return
      void this.#onServer(JSON.parse(e.data) as ServerMessage)
    })
    ws.addEventListener('close', (e) => {
      if (this.#socket !== ws) return
      clearInterval(this.#ping)
      this.#socket = null
      this.#socketOpen = false
      this.#peerPresent = false
      if (e.code === REPLACED) this.#terminal = 'replaced'
      if (this.#running && !this.#terminal) {
        this.#later(() => this.#connect(), Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.#attempt++))
      }
      this.#emit()
    })
  }

  #signal(message: ClientMessage) {
    const ws = this.#socket
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
  }

  async #onServer(message: ServerMessage) {
    switch (message.type) {
      case 'waiting':
        this.#peerPresent = false
        if (!this.#channelOpen) this.#closePeer()
        return this.#emit()
      case 'ready':
        this.#peerPresent = true
        void this.#startPeer(message.connectionId, message.initiator, message.iceServers)
        return this.#emit()
      case 'peer-left':
        this.#peerPresent = false
        // A Connection that's still up survives the other Peer's signaling hiccup.
        if (!this.#channelOpen) this.#closePeer()
        return this.#emit()
      case 'signal': {
        const session = this.#session
        if (!session) return
        // Decryption is async; chaining keeps descriptions ahead of their candidates.
        this.#signals = this.#signals
          .then(async () => {
            const opened = await openSignal<Signal>(session, message)
            // The server could reflect this Peer's own messages back; they're dropped.
            if (opened && opened.from !== this.#peerId) await this.#onSignal(opened.data)
          })
          .catch(() => {})
        return
      }
      case 'ice':
        return this.#conn?.pc.setConfiguration({
          ...this.#conn.pc.getConfiguration(),
          iceServers: message.iceServers,
        })
      case 'error':
        if (message.code === 'full') {
          this.#terminal = 'full'
          this.#emit()
        }
        if (message.code === 'rate_limited') this.#onRateLimited()
    }
  }

  async #sendSignal(data: Signal) {
    const session = this.#session
    if (!session) return
    const sealed = await sealSignal(session, this.#peerId, data)
    this.#signal({ type: 'signal', ...sealed })
  }

  // Peer connection

  async #startPeer(id: string, initiator: boolean, iceServers: IceServer[]) {
    this.#closePeer()
    const certificates = this.#certificate ? [this.#certificate] : undefined
    const pc = new RTCPeerConnection({ iceServers, certificates })
    const conn: Connection = { id, pc, channel: null, candidates: [], remoteSet: false }
    this.#conn = conn
    let grace: ReturnType<typeof setTimeout> | undefined

    pc.addEventListener('icecandidate', (e) => {
      if (e.candidate && this.#conn === conn) {
        void this.#sendSignal({ c: id, kind: 'candidate', candidate: e.candidate.toJSON() })
      }
    })
    pc.addEventListener('connectionstatechange', () => {
      if (this.#conn !== conn) return
      clearTimeout(grace)
      if (pc.connectionState === 'failed') this.#restart()
      if (pc.connectionState === 'disconnected') {
        grace = setTimeout(() => {
          if (this.#conn === conn && pc.connectionState !== 'connected') this.#restart()
        }, DISCONNECTED_GRACE_MS)
      }
    })

    if (initiator) {
      this.#useChannel(conn, pc.createDataChannel('drop', { ordered: true }))
      await pc.setLocalDescription()
      if (this.#conn !== conn || !pc.localDescription) return
      await this.#sendSignal({
        c: id,
        kind: 'description',
        description: pc.localDescription.toJSON(),
      })
    } else {
      pc.addEventListener('datachannel', (e) => this.#useChannel(conn, e.channel))
    }
  }

  async #onSignal(signal: Signal) {
    const conn = this.#conn
    if (!conn || signal.c !== conn.id) return
    const { pc } = conn
    if (signal.kind === 'candidate') {
      if (conn.remoteSet) await pc.addIceCandidate(signal.candidate).catch(() => {})
      else conn.candidates.push(signal.candidate)
      return
    }
    await pc.setRemoteDescription(signal.description)
    conn.remoteSet = true
    for (const candidate of conn.candidates.splice(0)) {
      await pc.addIceCandidate(candidate).catch(() => {})
    }
    if (signal.description.type === 'offer') {
      await pc.setLocalDescription()
      if (this.#conn !== conn || !pc.localDescription) return
      await this.#sendSignal({
        c: conn.id,
        kind: 'description',
        description: pc.localDescription.toJSON(),
      })
    }
  }

  #useChannel(conn: Connection, dc: RTCDataChannel) {
    conn.channel = dc
    dc.binaryType = 'arraybuffer'
    dc.bufferedAmountLowThreshold = LOW_WATER_BYTES
    dc.addEventListener('open', () => {
      if (this.#conn !== conn) return
      this.#channelOpen = true
      this.#engine.attach(channelOf(conn.pc, dc))
      void this.#detectRoute(conn)
      void this.#deriveSafetyCode(conn)
      clearInterval(this.#iceRefresh)
      this.#iceRefresh = setInterval(() => this.#signal({ type: 'ice' }), ICE_REFRESH_MS)
      this.#emit()
    })
    dc.addEventListener('message', (e) => {
      if (this.#conn === conn) this.#engine.receive(e.data as string | ArrayBuffer)
    })
    dc.addEventListener('close', () => {
      if (this.#conn !== conn) return
      this.#closePeer()
      if (this.#peerPresent) this.#restart()
      this.#emit()
    })
  }

  async #detectRoute(conn: Connection) {
    try {
      const stats = await conn.pc.getStats()
      let pairId: string | undefined
      stats.forEach((r) => {
        if (r.type === 'transport' && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId
      })
      const pair = pairId ? stats.get(pairId) : undefined
      const local = pair ? stats.get(pair.localCandidateId) : undefined
      if (this.#conn !== conn || !local) return
      this.#route = local.candidateType === 'relay' ? 'relay' : 'direct'
      this.#emit()
    } catch {
      // Route stays unknown.
    }
  }

  async #deriveSafetyCode(conn: Connection) {
    const local = sdpFingerprint(conn.pc.localDescription?.sdp ?? '')
    const remote = sdpFingerprint(conn.pc.remoteDescription?.sdp ?? '')
    if (!local || !remote) return
    const code = await safetyCode(local, remote)
    if (this.#conn !== conn) return
    this.#safetyCode = code
    this.#emit()
  }

  /** Asks the Durable Object for a fresh Connection; both Peers get a new `ready`. */
  #restart() {
    this.#closePeer()
    this.#signal({ type: 'restart' })
    // The Durable Object drops restarts that come too soon after the last Connection; ask again.
    this.#later(() => {
      if (this.#running && this.#peerPresent && !this.#conn) this.#restart()
    }, RESTART_RETRY_MS)
    this.#emit()
  }

  #closePeer() {
    const conn = this.#conn
    if (!conn) return
    this.#conn = null
    this.#channelOpen = false
    this.#route = null
    this.#safetyCode = null
    clearInterval(this.#iceRefresh)
    this.#engine.detach()
    conn.channel?.close()
    conn.pc.close()
  }

  // State

  #engineChanged(urgent: boolean) {
    if (urgent) return this.#emit()
    this.#progressTimer ??= setTimeout(() => {
      this.#progressTimer = undefined
      this.#emit()
    }, PROGRESS_THROTTLE_MS)
  }

  #status(): LinkStatus {
    if (this.#terminal) return this.#terminal
    if (this.#channelOpen && this.#engine.linked) return 'connected'
    if (!this.#socketOpen) return this.#everOpened ? 'offline' : 'connecting'
    return this.#peerPresent || this.#channelOpen ? 'linking' : 'waiting'
  }

  #emit() {
    clearTimeout(this.#progressTimer)
    this.#progressTimer = undefined
    this.#state = {
      status: this.#status(),
      route: this.#route,
      safetyCode: this.#safetyCode,
      transfers: this.#engine.transfers.map((t) => ({ ...t })),
    }
    for (const listener of this.#listeners) listener()
  }
}

function channelOf(pc: RTCPeerConnection, dc: RTCDataChannel): Channel {
  const max = pc.sctp?.maxMessageSize
  const chunkSize =
    max && Number.isFinite(max) ? Math.min(max, MAX_CHUNK_BYTES) : FALLBACK_CHUNK_BYTES
  return {
    send: (data) => dc.send(data as string & ArrayBuffer),
    get bufferedAmount() {
      return dc.bufferedAmount
    },
    drained: () =>
      new Promise<void>((resolve) => {
        if (dc.readyState !== 'open' || dc.bufferedAmount <= dc.bufferedAmountLowThreshold) {
          return resolve()
        }
        const done = () => {
          dc.removeEventListener('bufferedamountlow', done)
          dc.removeEventListener('close', done)
          resolve()
        }
        dc.addEventListener('bufferedamountlow', done)
        dc.addEventListener('close', done)
      }),
    chunkSize,
  }
}
