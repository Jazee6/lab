import type { ChatMessage } from './conversation'
import type { Build, Model } from './models'
import type {
  ErrorCode,
  GenerateOptions,
  GenerateResult,
  OcrMode,
  OcrResult,
  PaintResult,
  Request,
  Response,
  SpeakResult,
  TranscribeResult,
} from './protocol'

export class EngineError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
  }
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (error: EngineError) => void
  onProgress?: (loaded: number, total: number) => void
  onDelta?: (raw: string) => void
}

type Outgoing = Exclude<Request, { type: 'stop' }>
/** A request before the engine numbers it. */
type Draft = Outgoing extends infer R ? (R extends Outgoing ? Omit<R, 'id'> : never) : never

/** The page's side of the inference worker: one worker, one loaded Model at a time. */
class Engine {
  private worker: Worker | null = null
  private next = 1
  private pending = new Map<number, Pending>()

  private start(): Worker {
    if (this.worker) return this.worker
    const worker = new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', (event: MessageEvent<Response>) => {
      const message = event.data
      const pending = this.pending.get(message.id)
      if (!pending) return
      if (message.type === 'progress') pending.onProgress?.(message.loaded, message.total)
      else if (message.type === 'delta') pending.onDelta?.(message.raw)
      else {
        this.pending.delete(message.id)
        if (message.type === 'result') pending.resolve(message.value)
        else pending.reject(new EngineError(message.code, message.message))
      }
    })
    worker.addEventListener('error', () => {
      for (const p of this.pending.values()) p.reject(new EngineError('failed', 'Worker crashed'))
      this.pending.clear()
      this.worker = null
    })
    this.worker = worker
    return worker
  }

  private call(
    draft: Draft,
    handlers: Pick<Pending, 'onProgress' | 'onDelta'> = {},
  ): Promise<unknown> {
    const worker = this.start()
    const id = this.next++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, ...handlers })
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
      worker.postMessage({ ...draft, id } as Outgoing)
    })
  }

  /** Which of the builds are fully in the browser cache. */
  async cached(builds: Build[]): Promise<boolean[]> {
    return (await this.call({ type: 'cached', builds })) as boolean[]
  }

  /** Downloads the Model if needed and loads it onto the GPU, unloading any other. */
  async load(model: Model, build: Build, onProgress: (loaded: number, total: number) => void) {
    await this.call({ type: 'load', model, build }, { onProgress })
  }

  async generate(
    system: string,
    messages: ChatMessage[],
    options: GenerateOptions,
    onDelta: (raw: string) => void,
  ): Promise<GenerateResult> {
    return (await this.call(
      { type: 'generate', system, messages, options },
      { onDelta },
    )) as GenerateResult
  }

  /** Ends the reply being written; `generate` then resolves with what it has. */
  stop() {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
    this.worker?.postMessage({ type: 'stop' } satisfies Request)
  }

  /** Reads the text in an image with the loaded OCR Model; GLM-OCR streams what it writes. */
  async recognize(image: Blob, mode: OcrMode, onDelta: (raw: string) => void): Promise<OcrResult> {
    return (await this.call({ type: 'recognize', image, mode }, { onDelta })) as OcrResult
  }

  /** Transcribes a recording piece by piece; `onDelta` gets the text so far after each. */
  async transcribe(
    pieces: Float32Array[],
    language: string,
    onDelta: (text: string) => void,
  ): Promise<TranscribeResult> {
    return (await this.call(
      { type: 'transcribe', pieces, language },
      { onDelta },
    )) as TranscribeResult
  }

  /** Reads text aloud piece by piece; `onProgress` counts the pieces done. */
  async speak(
    pieces: string[],
    options: { language: string; voice: string; speed: number },
    onProgress: (done: number, total: number) => void,
  ): Promise<SpeakResult> {
    return (await this.call({ type: 'speak', pieces, ...options }, { onProgress })) as SpeakResult
  }

  /** Paints a picture; `onStage` gets 1, 2 and 3 as it reads the prompt, draws and finishes. */
  async paint(
    prompt: string,
    seed: number,
    onStage: (stage: number) => void,
  ): Promise<PaintResult> {
    return (await this.call(
      { type: 'paint', prompt, seed },
      { onProgress: onStage },
    )) as PaintResult
  }

  async remove(model: Model, build: Build) {
    await this.call({ type: 'remove', modelId: model.id, build })
  }
}

export const engine = new Engine()
