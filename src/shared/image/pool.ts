import type { CodecRequest, CodecResponse } from './protocol'

type Request = CodecRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never

type Job = {
  request: Request
  /** Buffers handed to the worker rather than copied. */
  transfer: Transferable[]
  /** Checked when a worker frees up; a stale job is skipped instead of run. */
  stale: () => boolean
  resolve: (response: CodecResponse | null) => void
}

type Slot = { worker: Worker; job: Job | null; id: number }

/**
 * A few codec workers sharing one queue. Workers start on first use and stay until dispose(). Jobs
 * that went stale while queued (settings changed again) resolve with null without running.
 */
export class CodecPool {
  private slots: Slot[] = []
  private queue: Job[] = []
  private nextId = 1

  constructor(private readonly size: number) {}

  run(
    request: Request,
    stale: () => boolean = () => false,
    transfer: Transferable[] = [],
  ): Promise<CodecResponse | null> {
    return new Promise((resolve) => {
      this.queue.push({ request, transfer, stale, resolve })
      this.pump()
    })
  }

  dispose(): void {
    for (const slot of this.slots) {
      slot.worker.terminate()
      slot.job?.resolve(null)
    }
    for (const job of this.queue) job.resolve(null)
    this.slots = []
    this.queue = []
  }

  private pump(): void {
    while (this.queue.length > 0) {
      const slot = this.slots.find((s) => !s.job) ?? this.spawn()
      if (!slot) return
      const job = this.queue.shift()!
      if (job.stale()) {
        job.resolve(null)
        continue
      }
      slot.job = job
      slot.id = this.nextId++
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
      slot.worker.postMessage({ ...job.request, id: slot.id } as CodecRequest, job.transfer)
    }
  }

  private spawn(): Slot | null {
    if (this.slots.length >= this.size) return null
    const worker = new Worker(new URL('./codec.worker.ts', import.meta.url), { type: 'module' })
    const slot: Slot = { worker, job: null, id: 0 }
    worker.addEventListener('message', (event: MessageEvent<CodecResponse>) => {
      if (event.data.id !== slot.id) return
      this.finish(slot, event.data)
    })
    worker.addEventListener('error', () => {
      // A crashed worker (out of memory on a huge image, say) is replaced on the next job.
      const job = slot.job
      worker.terminate()
      this.slots = this.slots.filter((s) => s !== slot)
      job?.resolve({ id: slot.id, ok: false, error: 'failed' })
      this.pump()
    })
    this.slots.push(slot)
    return slot
  }

  private finish(slot: Slot, response: CodecResponse): void {
    const job = slot.job
    slot.job = null
    job?.resolve(response)
    this.pump()
  }
}

/** Half the cores, between 1 and 4: encoders are memory-hungry and the page must stay responsive. */
export function poolSize(): number {
  const cores = typeof navigator === 'undefined' ? 2 : navigator.hardwareConcurrency || 2
  return Math.min(4, Math.max(1, Math.floor(cores / 2)))
}
