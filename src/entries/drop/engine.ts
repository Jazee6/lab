import { safeName, safePath, type Selection } from './paths'
import { type Control, type FileMeta, locate, parseControl, totalSize } from './wire'

/**
 * The Transfer state machine of one Peer, independent of WebRTC so it can be tested with a fake
 * channel. A channel is attached for each Connection; when it goes away, running Transfers pause
 * and resume from the receiver's position on the next Connection with the same page. A different
 * page on the other side (a reload) fails everything that was still open.
 */

export type Direction = 'in' | 'out'

export type TransferStatus =
  /** Waiting for the receiver to accept. */
  | 'offered'
  | 'active'
  /** The Connection dropped; waits for the next one. */
  | 'paused'
  | 'done'
  | 'rejected'
  | 'canceled'
  | 'failed'

export type Transfer = {
  id: string
  direction: Direction
  kind: 'file' | 'folder'
  name: string
  files: FileMeta[]
  size: number
  /** Bytes the receiver has stored. */
  position: number
  status: TransferStatus
  /** Incoming, received in memory: what the user still has to save. */
  result?: Blob
}

export const isOpen = (t: Pick<Transfer, 'status'>) =>
  t.status === 'offered' || t.status === 'active' || t.status === 'paused'

/** Where an accepted incoming Transfer is written. */
export type Sink = {
  /** Bytes of file `index`, in order. */
  write(index: number, data: Uint8Array): Promise<void>
  /** File `index` is complete; it may have had no bytes at all. */
  endFile(index: number): Promise<void>
  /** Everything is written; a Blob when the user still has to save it. */
  finish(): Promise<Blob | null>
  abort(): Promise<void>
}

export type Channel = {
  send(data: string | ArrayBuffer): void
  readonly bufferedAmount: number
  /** Resolves once bufferedAmount is low again, or the channel closed. */
  drained(): Promise<void>
  /** Largest binary message to send. */
  readonly chunkSize: number
}

/** Unacknowledged bytes in flight; also bounds what a slow disk must buffer. */
export const WINDOW_BYTES = 16 * 1024 * 1024
export const HIGH_WATER_BYTES = 4 * 1024 * 1024
export const ACK_EVERY_BYTES = 1024 * 1024

type Outgoing = { t: Transfer; sources: File[]; next: number | null }
type Incoming = { t: Transfer; sink: Sink | null; cursor: number; acked: number }

export class TransferEngine {
  readonly #instanceId: string
  readonly #onChange: (urgent: boolean) => void
  #channel: Channel | null = null
  /** The other page has said hello on the current channel. */
  #linked = false
  #remoteInstance: string | null = null
  #transfers: Transfer[] = []
  #out = new Map<string, Outgoing>()
  #in = new Map<string, Incoming>()
  /** The incoming Transfer that binary messages currently belong to. */
  #current: Incoming | null = null
  #queue = Promise.resolve()
  #pumping = false
  #waiters: (() => void)[] = []
  /** Cancels and rejections made while disconnected, told once the other page is back. */
  #notices: Control[] = []

  constructor(instanceId: string, onChange: (urgent: boolean) => void) {
    this.#instanceId = instanceId
    this.#onChange = onChange
  }

  get transfers(): readonly Transfer[] {
    return this.#transfers
  }

  get linked() {
    return this.#linked
  }

  attach(channel: Channel) {
    this.detach()
    this.#channel = channel
    this.#send({ type: 'hello', instanceId: this.#instanceId })
  }

  detach() {
    if (!this.#channel) return
    this.#channel = null
    this.#linked = false
    this.#current = null
    for (const t of this.#transfers) if (t.status === 'active') t.status = 'paused'
    this.#wake()
    this.#onChange(true)
  }

  receive(data: string | ArrayBuffer) {
    const channel = this.#channel
    this.#queue = this.#queue
      .then(() => (channel === this.#channel ? this.#handle(data) : undefined))
      .catch(() => {})
  }

  /** Offers a selection as a new outgoing Transfer; false when not connected. */
  offer(selection: Selection): boolean {
    if (!this.#linked) return false
    const files: FileMeta[] = selection.files.map(({ file, path }) => ({
      path,
      size: file.size,
      type: file.type,
      lastModified: file.lastModified,
    }))
    const t: Transfer = {
      id: crypto.randomUUID(),
      direction: 'out',
      kind: selection.kind,
      name: selection.name,
      files,
      size: totalSize(files),
      position: 0,
      status: 'offered',
    }
    this.#add(t)
    this.#out.set(t.id, { t, sources: selection.files.map((f) => f.file), next: null })
    this.#send({ type: 'offer', id: t.id, kind: t.kind, name: t.name, files })
    return true
  }

  /** Accepts an incoming offer once its Sink is ready. */
  async accept(id: string, sink: Sink) {
    const job = this.#in.get(id)
    if (!job || job.t.status !== 'offered' || !this.#linked) {
      await sink.abort()
      return
    }
    job.sink = sink
    job.t.status = 'active'
    this.#onChange(true)
    if (job.t.size === 0) return this.#complete(job)
    this.#send({ type: 'accept', id, position: 0 })
  }

  reject(id: string) {
    const job = this.#in.get(id)
    if (!job || job.t.status !== 'offered') return
    job.t.status = 'rejected'
    this.#notify({ type: 'reject', id })
    this.#onChange(true)
  }

  cancel(id: string) {
    const t = this.#transfers.find((x) => x.id === id)
    if (!t || !isOpen(t)) return
    this.#end(t, 'canceled')
    this.#notify({ type: 'cancel', id })
  }

  /** Forgets a finished Transfer (and its in-memory result). */
  dismiss(id: string) {
    const t = this.#transfers.find((x) => x.id === id)
    if (!t || isOpen(t)) return
    this.#transfers = this.#transfers.filter((x) => x !== t)
    this.#out.delete(id)
    this.#in.delete(id)
    this.#onChange(true)
  }

  /** Fails every open Transfer, e.g. when this page is about to go away. */
  failAll() {
    for (const t of this.#transfers) if (isOpen(t)) this.#end(t, 'failed')
  }

  async #handle(data: string | ArrayBuffer) {
    if (typeof data !== 'string') return this.#bytes(new Uint8Array(data))
    const message = parseControl(data)
    if (!message) return
    if (message.type === 'hello') return this.#hello(message.instanceId)
    if (!this.#linked) return
    switch (message.type) {
      case 'offer':
        return this.#offered(message)
      case 'accept':
        return this.#accepted(message.id, message.position)
      case 'reject':
      case 'cancel': {
        const t = this.#transfers.find((x) => x.id === message.id)
        if (t && isOpen(t)) this.#end(t, message.type === 'reject' ? 'rejected' : 'canceled')
        return
      }
      case 'begin': {
        const job = this.#in.get(message.id)
        if (!job || job.t.status !== 'active') {
          this.#current = null
          return this.#send({ type: 'cancel', id: message.id })
        }
        if (message.position !== job.t.position) {
          // Stale bytes: ignore them and ask again from where this side really is.
          this.#current = null
          return this.#send({ type: 'accept', id: job.t.id, position: job.t.position })
        }
        this.#current = job
        return
      }
      case 'ack': {
        const job = this.#out.get(message.id)
        if (!job || message.position > job.t.size) return
        job.t.position = Math.max(job.t.position, message.position)
        this.#onChange(false)
        return this.#wake()
      }
      case 'done': {
        const job = this.#out.get(message.id)
        if (!job || !isOpen(job.t)) return
        job.t.position = job.t.size
        job.t.status = 'done'
        this.#onChange(true)
        return this.#wake()
      }
    }
  }

  #hello(instanceId: string) {
    if (this.#remoteInstance !== null && this.#remoteInstance !== instanceId) {
      // The other side reloaded: what it was sending or receiving is gone.
      this.failAll()
    }
    this.#remoteInstance = instanceId
    this.#linked = true
    for (const notice of this.#notices.splice(0)) this.#send(notice)
    for (const job of this.#in.values()) {
      if (job.t.status !== 'paused') continue
      job.t.status = 'active'
      this.#send({ type: 'accept', id: job.t.id, position: job.t.position })
    }
    this.#onChange(true)
  }

  #offered(message: Extract<Control, { type: 'offer' }>) {
    if (this.#transfers.some((t) => t.id === message.id)) return
    const name = safeName(message.name)
    const valid =
      name !== null &&
      (message.kind === 'folder'
        ? message.files.every((f) => safePath(f.path) !== null)
        : message.files.length === 1)
    if (!valid) return this.#send({ type: 'reject', id: message.id })
    const t: Transfer = {
      id: message.id,
      direction: 'in',
      kind: message.kind,
      name,
      files: message.files,
      size: totalSize(message.files),
      position: 0,
      status: 'offered',
    }
    this.#add(t)
    this.#in.set(t.id, { t, sink: null, cursor: 0, acked: 0 })
  }

  #accepted(id: string, position: number) {
    const job = this.#out.get(id)
    if (!job || !isOpen(job.t) || position > job.t.size) {
      return this.#send({ type: 'cancel', id })
    }
    job.t.status = 'active'
    job.t.position = position
    job.next = position
    this.#onChange(true)
    this.#wake()
    void this.#pump()
  }

  async #pump() {
    if (this.#pumping) return
    this.#pumping = true
    try {
      for (;;) {
        const channel = this.#channel
        if (!channel || !this.#linked) return
        const job = [...this.#out.values()].find((j) => j.t.status === 'active' && j.next !== null)
        if (!job) return
        const from = job.next ?? 0
        job.next = null
        this.#send({ type: 'begin', id: job.t.id, position: from })
        await this.#stream(job, channel, from)
      }
    } finally {
      this.#pumping = false
    }
  }

  async #stream(job: Outgoing, channel: Channel, from: number) {
    let position = from
    const still = () => channel === this.#channel && job.t.status === 'active' && job.next === null
    while (position < job.t.size && still()) {
      if (position - job.t.position >= WINDOW_BYTES) {
        await this.#changed()
        continue
      }
      if (channel.bufferedAmount > HIGH_WATER_BYTES) {
        await Promise.race([channel.drained(), this.#changed()])
        continue
      }
      const { index, offset } = locate(job.t.files, position)
      const file = job.sources[index]
      if (!file) break
      let data: ArrayBuffer
      try {
        data = await file
          .slice(offset, Math.min(file.size, offset + channel.chunkSize))
          .arrayBuffer()
      } catch {
        // The file changed or vanished on disk since it was picked.
        this.#end(job.t, 'failed')
        this.#send({ type: 'cancel', id: job.t.id })
        return
      }
      if (!still()) return
      channel.send(data)
      position += data.byteLength
    }
  }

  async #bytes(data: Uint8Array) {
    const job = this.#current
    if (!job || job.t.status !== 'active' || !job.sink) return
    const { t, sink } = job
    let consumed = 0
    try {
      while (consumed < data.length) {
        if (t.status !== 'active') return
        const { index, offset } = locate(t.files, t.position)
        const file = t.files[index]
        if (!file) throw new Error('more bytes than offered')
        await this.#endFilesBefore(job, sink, index)
        const n = Math.min(data.length - consumed, file.size - offset)
        await sink.write(index, data.subarray(consumed, consumed + n))
        consumed += n
        t.position += n
      }
    } catch {
      this.#end(t, 'failed')
      this.#send({ type: 'cancel', id: t.id })
      return
    }
    if (t.status !== 'active') return
    if (t.position === t.size) return this.#complete(job)
    if (t.position - job.acked >= ACK_EVERY_BYTES) {
      job.acked = t.position
      this.#send({ type: 'ack', id: t.id, position: t.position })
    }
    this.#onChange(false)
  }

  async #endFilesBefore(job: Incoming, sink: Sink, index: number) {
    while (job.cursor < index) await sink.endFile(job.cursor++)
  }

  async #complete(job: Incoming) {
    const { t, sink } = job
    if (!sink) return
    try {
      await this.#endFilesBefore(job, sink, t.files.length)
      const result = await sink.finish()
      if (result) t.result = result
    } catch {
      this.#end(t, 'failed')
      this.#send({ type: 'cancel', id: t.id })
      return
    }
    if (this.#current === job) this.#current = null
    t.status = 'done'
    this.#send({ type: 'ack', id: t.id, position: t.size })
    this.#send({ type: 'done', id: t.id })
    this.#onChange(true)
  }

  #end(t: Transfer, status: 'canceled' | 'rejected' | 'failed') {
    t.status = status
    const job = this.#in.get(t.id)
    if (job?.sink) void job.sink.abort().catch(() => {})
    if (job && this.#current === job) this.#current = null
    this.#wake()
    this.#onChange(true)
  }

  #add(t: Transfer) {
    this.#transfers = [t, ...this.#transfers]
    this.#onChange(true)
  }

  #notify(message: Control) {
    if (this.#linked) this.#send(message)
    else this.#notices.push(message)
  }

  #send(message: Control) {
    try {
      this.#channel?.send(JSON.stringify(message))
    } catch {
      // The channel closed; detach() follows.
    }
  }

  #changed() {
    return new Promise<void>((resolve) => this.#waiters.push(resolve))
  }

  #wake() {
    const waiters = this.#waiters
    this.#waiters = []
    for (const resolve of waiters) resolve()
  }
}
