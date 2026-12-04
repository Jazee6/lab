/// <reference lib="webworker" />
/**
 * Runs Models with transformers.js on WebGPU, off the main thread (ADR-0011). The page talks to it
 * through `engine.ts`; nothing else imports transformers.js, so it never reaches the server bundle.
 */
import {
  AutoModelForCausalLM,
  AutoProcessor,
  AutoTokenizer,
  env,
  Gemma4ForConditionalGeneration,
  InterruptableStoppingCriteria,
  type Message,
  ModelRegistry,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  type Processor,
  type ProgressInfo,
  Qwen3_5ForConditionalGeneration,
  RawImage,
  TextStreamer,
} from '@huggingface/transformers'

import { type ChatMessage, fitStart, turnStarts } from './conversation'
import type { Build, Family } from './models'
import type { ErrorCode, GenerateOptions, GenerateResult, Request, Response } from './protocol'

declare const self: DedicatedWorkerGlobalScope

// Models only come from the Hugging Face Hub; never look for them on this site.
env.allowLocalModels = false

/** Longest image side sent to a Model; larger photos cost many tokens and much memory. */
const IMAGE_MAX_SIDE = 448

type Loaded = {
  repo: string
  family: Family
  model: PreTrainedModel
  /** Multimodal families prompt through a processor; text-only ones through the tokenizer. */
  processor: Processor | null
  tokenizer: PreTrainedTokenizer
}

let loaded: Loaded | null = null
const stopping = new InterruptableStoppingCriteria()

class WorkerError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
  }
}

// oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
const post = (message: Response) => self.postMessage(message)

const modelClass = {
  qwen3_5: Qwen3_5ForConditionalGeneration,
  gemma4: Gemma4ForConditionalGeneration,
  lfm3: AutoModelForCausalLM,
} satisfies Record<Family, { from_pretrained: typeof AutoModelForCausalLM.from_pretrained }>

async function load(id: number, family: Family, build: Build): Promise<void> {
  if (loaded?.repo === build.repo) return
  await unload()
  const progress_callback = (info: ProgressInfo) => {
    if (info.status === 'progress_total') {
      post({ type: 'progress', id, loaded: info.loaded, total: info.total })
    }
  }
  const options = { dtype: build.dtype, device: 'webgpu', progress_callback } as const
  if (family === 'lfm3') {
    const [tokenizer, model] = await Promise.all([
      AutoTokenizer.from_pretrained(build.repo),
      modelClass.lfm3.from_pretrained(build.repo, options),
    ])
    loaded = { repo: build.repo, family, model, processor: null, tokenizer }
  } else {
    const [processor, model] = await Promise.all([
      AutoProcessor.from_pretrained(build.repo),
      modelClass[family].from_pretrained(build.repo, options),
    ])
    loaded = { repo: build.repo, family, model, processor, tokenizer: processor.tokenizer! }
  }
}

async function unload() {
  const current = loaded
  loaded = null
  await current?.model.dispose()
}

async function toImage(blob: Blob): Promise<RawImage> {
  const image = await RawImage.fromBlob(blob)
  const scale = IMAGE_MAX_SIDE / Math.max(image.width, image.height)
  if (scale >= 1) return image
  return image.resize(Math.round(image.width * scale), Math.round(image.height * scale))
}

function toTemplate(system: string, messages: readonly ChatMessage[]): Message[] {
  const history = messages.map((m): Message => {
    if (m.images.length === 0 && m.audio.length === 0) return { role: m.role, content: m.text }
    return {
      role: m.role,
      content: [
        ...m.images.map(() => ({ type: 'image' })),
        ...m.audio.map(() => ({ type: 'audio' })),
        ...(m.text ? [{ type: 'text', text: m.text }] : []),
      ],
    }
  })
  const prompt = system.trim()
  return prompt ? [{ role: 'system', content: prompt }, ...history] : history
}

type Inputs = Record<string, unknown> & { input_ids: { dims: number[] } }

/** Tokenizes the system prompt and messages, media included. */
async function encode(
  current: Loaded,
  system: string,
  messages: readonly ChatMessage[],
  thinking: boolean,
  images: Map<Blob, RawImage>,
): Promise<Inputs> {
  const template = toTemplate(system, messages)
  if (!current.processor) {
    // `enable_thinking` goes to the chat template, which the typed options don't know about.
    const options = { add_generation_prompt: true, return_dict: true, enable_thinking: thinking }
    return current.tokenizer.apply_chat_template(template, options) as unknown as Inputs
  }
  const options = { add_generation_prompt: true, tokenize: false, enable_thinking: thinking }
  const text = current.processor.apply_chat_template(template, options) as string
  const pictures = messages.flatMap((m) => m.images).map((b) => images.get(b)!)
  if (current.family === 'gemma4') {
    const audio = messages.flatMap((m) => m.audio)
    return current.processor(text, pictures.length ? pictures : null, audio.length ? audio : null, {
      add_special_tokens: false,
    })
  }
  return current.processor(text, pictures.length ? pictures : undefined)
}

async function generate(
  id: number,
  system: string,
  messages: ChatMessage[],
  options: GenerateOptions,
): Promise<GenerateResult> {
  const current = loaded
  if (!current) throw new WorkerError('failed', 'No model is loaded')
  // Reset first, so a Stop pressed while the prompt is prepared still counts.
  stopping.reset()
  const started = performance.now()
  const images = new Map(
    await Promise.all(
      messages.flatMap((m) => m.images).map(async (b) => [b, await toImage(b)] as const),
    ),
  )

  // Drop whole turns, oldest first, until the prompt and the longest reply fit the budget.
  const encoded = new Map<number, Inputs>()
  const start = await fitStart(
    turnStarts(messages),
    async (from) => {
      const inputs = await encode(current, system, messages.slice(from), options.thinking, images)
      encoded.set(from, inputs)
      return inputs.input_ids.dims.at(-1)!
    },
    options.maxNewTokens,
    options.budget,
  )
  if (start === null) throw new WorkerError('too_long', 'The message does not fit the context')
  const inputs = encoded.get(start)!
  // Stopped while the prompt was being prepared: nothing to write.
  if (stopping.interrupted) {
    return { raw: '', promptTokens: inputs.input_ids.dims.at(-1)!, start, stats: null }
  }

  let raw = ''
  let tokens = 0
  let first = 0
  const streamer = new TextStreamer(current.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: false,
    callback_function: (text: string) => {
      raw += text
      post({ type: 'delta', id, raw })
    },
    token_callback_function: () => {
      tokens += 1
      if (!first) first = performance.now()
    },
  })
  await current.model.generate({
    ...inputs,
    max_new_tokens: options.maxNewTokens,
    do_sample: options.temperature > 0,
    temperature: options.temperature,
    top_p: options.topP,
    top_k: options.topK,
    streamer,
    stopping_criteria: stopping,
  } as Parameters<PreTrainedModel['generate']>[0])
  const ended = performance.now()
  return {
    raw,
    promptTokens: inputs.input_ids.dims.at(-1)!,
    start,
    stats: first
      ? {
          tokens,
          ttftMs: first - started,
          tokensPerSecond:
            tokens > 1 && ended > first ? ((tokens - 1) * 1000) / (ended - first) : 0,
        }
      : null,
  }
}

async function handle(request: Exclude<Request, { type: 'stop' }>): Promise<unknown> {
  switch (request.type) {
    case 'cached': {
      const cached = await Promise.all(
        request.builds.map((b) =>
          ModelRegistry.is_cached(b.repo, { dtype: b.dtype, device: 'webgpu' }).catch(() => false),
        ),
      )
      return cached
    }
    case 'load':
      return load(request.id, request.family, request.build)
    case 'generate':
      return generate(request.id, request.system, request.messages, request.options)
    case 'remove':
      if (loaded?.repo === request.build.repo) await unload()
      await ModelRegistry.clear_cache(request.build.repo, {
        dtype: request.build.dtype,
        device: 'webgpu',
      })
      return undefined
  }
}

self.addEventListener('message', (event: MessageEvent<Request>) => {
  const request = event.data
  if (request.type === 'stop') {
    stopping.interrupt()
    return
  }
  handle(request).then(
    (value) => post({ type: 'result', id: request.id, value }),
    (error: unknown) =>
      post({
        type: 'error',
        id: request.id,
        code: error instanceof WorkerError ? error.code : 'failed',
        message: error instanceof Error ? error.message : String(error),
      }),
  )
})
