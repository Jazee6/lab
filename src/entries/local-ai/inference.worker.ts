/// <reference lib="webworker" />
/**
 * Runs Models with transformers.js on WebGPU, off the main thread (ADR-0011). The page talks to it
 * through `engine.ts`; nothing else imports transformers.js, so it never reaches the server bundle.
 */
import {
  type AutomaticSpeechRecognitionPipeline,
  AutoModelForCausalLM,
  AutoModelForImageTextToText,
  AutoProcessor,
  AutoTokenizer,
  env,
  Gemma4ForConditionalGeneration,
  InterruptableStoppingCriteria,
  type Message,
  ModelRegistry,
  pipeline,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  type Processor,
  type ProgressInfo,
  Qwen3_5ForConditionalGeneration,
  RawImage,
  TextStreamer,
  type TextToAudioPipeline,
} from '@huggingface/transformers'
import { InferenceSession } from 'onnxruntime-web/webgpu'
import type { PaddleOcrService } from 'ppu-paddle-ocr/web'

import { joinSpeech } from './audio'
import { type ChatMessage, fitStart, turnStarts } from './conversation'
import { fetchFiles, filesCached, removeFiles } from './files'
import type {
  AsrModel,
  Build,
  ChatModel,
  Dtype,
  FileBuild,
  HubBuild,
  ImageModel,
  Model,
  OcrModel,
  TtsModel,
} from './models'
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
import { loadSana, paint, type Sana, type SanaStage } from './sana'
import { joinClips } from './speech'

declare const self: DedicatedWorkerGlobalScope

// Models only come from the Hugging Face Hub; never look for them on this site.
env.allowLocalModels = false

// The WebGPU backend refuses to create two sessions at once, and ppu-paddle-ocr creates its
// detection and recognition sessions together, which then fall back to the CPU. Queue them.
{
  const create = InferenceSession.create.bind(InferenceSession)
  let queue: Promise<unknown> = Promise.resolve()
  InferenceSession.create = ((...args: Parameters<typeof create>) => {
    const next = queue.then(() => create(...args))
    queue = next.catch(() => undefined)
    return next
  }) as typeof InferenceSession.create
}

/** Longest image side sent to a Model; larger photos cost many tokens and much memory. */
const IMAGE_MAX_SIDE = 448

/** Longest reply GLM-OCR may write for one image; a dense page stays well under it. */
const OCR_MAX_TOKENS = 4096

const OCR_PROMPT: Record<OcrMode, string> = {
  text: 'Text Recognition:',
  table: 'Table Recognition:',
  formula: 'Formula Recognition:',
}

type LoadedChat = {
  kind: 'chat'
  modelId: string
  family: ChatModel['family']
  model: PreTrainedModel
  /** Multimodal families prompt through a processor; text-only ones through the tokenizer. */
  processor: Processor | null
  tokenizer: PreTrainedTokenizer
}

type Loaded =
  | LoadedChat
  | { kind: 'glm-ocr'; modelId: string; model: PreTrainedModel; processor: Processor }
  | { kind: 'pp-ocr'; modelId: string; service: PaddleOcrService }
  | { kind: 'asr'; modelId: string; pipe: AutomaticSpeechRecognitionPipeline }
  | { kind: 'image'; modelId: string; sana: Sana }
  | {
      kind: 'tts'
      modelId: string
      pipe: TextToAudioPipeline
      /** Each voice's style embedding, by name. */
      voices: Map<string, Float32Array>
    }

/** The one Model on the GPU; loading another unloads it first. */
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
} satisfies Record<
  ChatModel['family'],
  { from_pretrained: typeof AutoModelForCausalLM.from_pretrained }
>

const isFiles = (build: Build): build is FileBuild => 'files' in build

/**
 * The dtypes as ModelRegistry needs them. Loading looks up an encoder-decoder's encoder by its file
 * name (`encoder_model`), but ModelRegistry by its session name (`model`); without the alias it
 * checks and deletes the fp32 files instead (transformers.js 4.3).
 */
function registryDtype(build: HubBuild): HubBuild['dtype'] {
  const { dtype } = build
  return dtype.encoder_model && !dtype.model ? { ...dtype, model: dtype.encoder_model } : dtype
}

async function loadChat(
  model: ChatModel,
  build: HubBuild,
  progress_callback: (info: ProgressInfo) => void,
): Promise<LoadedChat> {
  const options = { dtype: build.dtype, device: 'webgpu', progress_callback } as const
  const { family } = model
  if (family === 'lfm3') {
    const [tokenizer, instance] = await Promise.all([
      AutoTokenizer.from_pretrained(build.repo),
      modelClass.lfm3.from_pretrained(build.repo, options),
    ])
    return { kind: 'chat', modelId: model.id, family, model: instance, processor: null, tokenizer }
  }
  const [processor, instance] = await Promise.all([
    AutoProcessor.from_pretrained(build.repo),
    modelClass[family].from_pretrained(build.repo, options),
  ])
  return {
    kind: 'chat',
    modelId: model.id,
    family,
    model: instance,
    processor,
    tokenizer: processor.tokenizer!,
  }
}

async function loadOcr(
  model: OcrModel,
  build: Build,
  progress_callback: (info: ProgressInfo) => void,
  onProgress: (loaded: number, total: number) => void,
): Promise<Loaded> {
  if (model.runtime === 'glm-ocr') {
    if (isFiles(build)) throw new Error('GLM-OCR loads from the Hub')
    const [processor, instance] = await Promise.all([
      AutoProcessor.from_pretrained(build.repo),
      AutoModelForImageTextToText.from_pretrained(build.repo, {
        dtype: build.dtype,
        device: 'webgpu',
        progress_callback,
        // Its weights are split over external data files, which the browser build only finds this way.
        use_external_data_format: true,
      }),
    ])
    return { kind: 'glm-ocr', modelId: model.id, model: instance, processor }
  }
  if (!isFiles(build)) throw new Error('PP-OCR loads its own files')
  const [{ PaddleOcrService }, files] = await Promise.all([
    import('ppu-paddle-ocr/web'),
    fetchFiles(build, onProgress),
  ])
  const service = new PaddleOcrService({
    model: {
      detection: files.detection,
      recognition: files.recognition,
      charactersDictionary: files.dictionary,
    },
    session: { executionProviders: ['webgpu'], graphOptimizationLevel: 'all' },
  })
  await service.initialize()
  return { kind: 'pp-ocr', modelId: model.id, service }
}

async function loadAsr(
  model: AsrModel,
  build: HubBuild,
  progress_callback: (info: ProgressInfo) => void,
): Promise<Loaded> {
  const pipe = await pipeline('automatic-speech-recognition', build.repo, {
    dtype: build.dtype,
    device: 'webgpu',
    revision: build.revision,
    progress_callback,
  })
  return { kind: 'asr', modelId: model.id, pipe }
}

/** The build's assets as a FileBuild, so they share the page's own cache. */
const assetFiles = (build: HubBuild): FileBuild | null =>
  build.assets ? { files: build.assets, bytes: 0 } : null

async function loadTts(
  model: TtsModel,
  build: HubBuild,
  progress_callback: (info: ProgressInfo) => void,
): Promise<Loaded> {
  const assets = assetFiles(build)
  if (!assets) throw new Error(`${model.name} has no voices`)
  const [pipe, voices] = await Promise.all([
    pipeline('text-to-speech', build.repo, {
      dtype: build.dtype,
      device: 'webgpu',
      revision: build.revision,
      progress_callback,
    }),
    fetchFiles(assets, () => undefined),
  ])
  return {
    kind: 'tts',
    modelId: model.id,
    pipe,
    voices: new Map(Object.entries(voices).map(([name, bytes]) => [name, new Float32Array(bytes)])),
  }
}

async function load(id: number, model: Model, build: Build): Promise<void> {
  if (loaded?.modelId === model.id) return
  await unload()
  const onProgress = (done: number, total: number) =>
    post({ type: 'progress', id, loaded: done, total })
  const progress_callback = (info: ProgressInfo) => {
    if (info.status === 'progress_total') onProgress(info.loaded, info.total)
  }
  if (model.task === 'ocr') {
    loaded = await loadOcr(model, build, progress_callback, onProgress)
    return
  }
  if (model.task === 'image') {
    loaded = await loadImage(model, build, onProgress)
    return
  }
  if (isFiles(build)) throw new Error(`${model.name} loads from the Hub`)
  loaded =
    model.task === 'chat'
      ? await loadChat(model, build, progress_callback)
      : model.task === 'asr'
        ? await loadAsr(model, build, progress_callback)
        : await loadTts(model, build, progress_callback)
}

async function unload() {
  const current = loaded
  loaded = null
  if (!current) return
  // A picture's networks are released as it finishes; only the tables in memory remain.
  if (current.kind === 'image') return
  if (current.kind === 'pp-ocr') await current.service.destroy()
  else if (current.kind === 'asr' || current.kind === 'tts') await current.pipe.dispose()
  else await current.model.dispose()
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
  current: LoadedChat,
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
  if (current?.kind !== 'chat') throw new WorkerError('failed', 'No chat Model is loaded')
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

async function recognize(id: number, image: Blob, mode: OcrMode): Promise<OcrResult> {
  const current = loaded
  const started = performance.now()
  if (current?.kind === 'pp-ocr') {
    const bitmap = await createImageBitmap(image)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    bitmap.close()
    const result = await current.service.recognize(canvas)
    const lines = result.lines
      .flat()
      .map(({ text, box, confidence }) => ({ text, box, confidence }))
    return { text: result.text, lines, ms: performance.now() - started }
  }
  if (current?.kind !== 'glm-ocr') throw new WorkerError('failed', 'No OCR Model is loaded')
  stopping.reset()
  const picture = await RawImage.fromBlob(image)
  const messages: Message[] = [
    { role: 'user', content: [{ type: 'image' }, { type: 'text', text: OCR_PROMPT[mode] }] },
  ]
  const text = current.processor.apply_chat_template(messages, {
    add_generation_prompt: true,
    tokenize: false,
  }) as string
  const inputs = await current.processor(text, picture)
  let raw = ''
  const streamer = new TextStreamer(current.processor.tokenizer!, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (delta: string) => {
      raw += delta
      post({ type: 'delta', id, raw })
    },
  })
  await current.model.generate({
    ...inputs,
    max_new_tokens: OCR_MAX_TOKENS,
    do_sample: false,
    streamer,
    stopping_criteria: stopping,
  } as Parameters<PreTrainedModel['generate']>[0])
  return { text: raw.trim(), lines: null, ms: performance.now() - started }
}

/** Longest text for one piece; about 30 seconds of fast speech stays well under it. */
const PIECE_MAX_TOKENS = 400

async function transcribe(
  id: number,
  pieces: Float32Array[],
  language: string,
): Promise<TranscribeResult> {
  const current = loaded
  if (current?.kind !== 'asr')
    throw new WorkerError('failed', 'No speech recognition Model is loaded')
  stopping.reset()
  const started = performance.now()
  const parts: string[] = []
  for (const piece of pieces) {
    // Stop takes effect between pieces.
    if (stopping.interrupted) break
    const output = await current.pipe(piece, {
      max_new_tokens: PIECE_MAX_TOKENS,
      language,
    })
    parts.push((Array.isArray(output) ? output[0]! : output).text)
    post({ type: 'delta', id, raw: joinSpeech(parts) })
  }
  return { text: joinSpeech(parts), ms: performance.now() - started }
}

async function loadImage(
  model: ImageModel,
  build: Build,
  onProgress: (loaded: number, total: number) => void,
): Promise<Loaded> {
  if (!isFiles(build)) throw new Error(`${model.name} loads its own files`)
  return { kind: 'image', modelId: model.id, sana: await loadSana(build, onProgress) }
}

const STAGE_NUMBER: Record<SanaStage, number> = { encode: 1, denoise: 2, decode: 3 }

async function paintPicture(id: number, prompt: string, seed: number): Promise<PaintResult> {
  const current = loaded
  if (current?.kind !== 'image') throw new WorkerError('failed', 'No image Model is loaded')
  const started = performance.now()
  const image = await paint(current.sana, prompt, seed, (stage) =>
    post({ type: 'progress', id, loaded: STAGE_NUMBER[stage], total: 3 }),
  )
  return { image, ms: performance.now() - started }
}

/** Denoising steps; Supertonic's own default, where quality levels off. */
const SPEAK_STEPS = 5

/** Silence between the pieces of a long text, in seconds. */
const SPEAK_GAP = 0.25

async function speak(
  id: number,
  pieces: string[],
  language: string,
  voice: string,
  speed: number,
): Promise<SpeakResult> {
  const current = loaded
  if (current?.kind !== 'tts')
    throw new WorkerError('failed', 'No speech synthesis Model is loaded')
  const style = current.voices.get(voice)
  if (!style) throw new WorkerError('failed', `Unknown voice ${voice}`)
  stopping.reset()
  const started = performance.now()
  const clips: Float32Array[] = []
  let samplingRate = 44_100
  for (const piece of pieces) {
    // Stop takes effect between pieces.
    if (stopping.interrupted) break
    const output = await current.pipe(`<${language}>${piece}</${language}>`, {
      speaker_embeddings: style,
      num_inference_steps: SPEAK_STEPS,
      speed,
    } as Parameters<TextToAudioPipeline['_call']>[1])
    const result = Array.isArray(output) ? output[0]! : output
    clips.push(result.audio)
    samplingRate = result.sampling_rate
    post({ type: 'progress', id, loaded: clips.length, total: pieces.length })
  }
  return {
    audio: joinClips(clips, samplingRate, SPEAK_GAP),
    samplingRate,
    ms: performance.now() - started,
  }
}

/** transformers.js's cache, which holds every Hub file by its URL. */
const HUB_CACHE = 'transformers-cache'

/** The file name suffix transformers.js gives each dtype. */
const DTYPE_SUFFIX: Record<Dtype, string> = {
  fp32: '',
  fp16: '_fp16',
  q4: '_q4',
  q4f16: '_q4f16',
  q2f16: '_q2f16',
}

/**
 * Whether a build pinned to a revision is cached. ModelRegistry drops the revision when it lists a
 * repo's files (transformers.js 4.3), so it would fetch `main` on every check; look the files up by
 * their pinned URLs instead. Covers builds without external data, which pinned ones are so far.
 */
async function pinnedCached(build: HubBuild & { revision: string }): Promise<boolean> {
  const cache = await caches.open(HUB_CACHE)
  const base = `https://huggingface.co/${build.repo}/resolve/${build.revision}/`
  const files = [
    'config.json',
    'tokenizer.json',
    ...Object.entries(build.dtype).map(
      ([name, dtype]) => `onnx/${name}${DTYPE_SUFFIX[dtype]}.onnx`,
    ),
  ]
  const hits = await Promise.all(files.map((f) => cache.match(base + f)))
  return hits.every(Boolean)
}

/** Deletes every cached file of a pinned build's repo, whatever revision it came from. */
async function removePinned(build: HubBuild): Promise<void> {
  const cache = await caches.open(HUB_CACHE)
  const prefix = `https://huggingface.co/${build.repo}/`
  const keys = await cache.keys()
  await Promise.all(keys.filter((k) => k.url.startsWith(prefix)).map((k) => cache.delete(k)))
}

async function isCached(build: Build): Promise<boolean> {
  if (isFiles(build)) return filesCached(build)
  const assets = assetFiles(build)
  const { revision } = build
  const [model, extra] = await Promise.all([
    revision
      ? pinnedCached({ ...build, revision })
      : ModelRegistry.is_cached(build.repo, { dtype: registryDtype(build), device: 'webgpu' }),
    assets ? filesCached(assets) : true,
  ])
  return model && extra
}

async function handle(request: Exclude<Request, { type: 'stop' }>): Promise<unknown> {
  switch (request.type) {
    case 'cached':
      return Promise.all(request.builds.map((b) => isCached(b).catch(() => false)))
    case 'load':
      return load(request.id, request.model, request.build)
    case 'recognize':
      return recognize(request.id, request.image, request.mode)
    case 'transcribe':
      return transcribe(request.id, request.pieces, request.language)
    case 'paint':
      return paintPicture(request.id, request.prompt, request.seed)
    case 'speak':
      return speak(request.id, request.pieces, request.language, request.voice, request.speed)
    case 'generate':
      return generate(request.id, request.system, request.messages, request.options)
    case 'remove': {
      const { build } = request
      if (loaded?.modelId === request.modelId) await unload()
      if (isFiles(build)) {
        await removeFiles(build)
        return undefined
      }
      if (build.revision) await removePinned(build)
      else
        await ModelRegistry.clear_cache(build.repo, {
          dtype: registryDtype(build),
          device: 'webgpu',
        })
      const assets = assetFiles(build)
      if (assets) await removeFiles(assets)
      return undefined
    }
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
