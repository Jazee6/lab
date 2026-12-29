import type { AttachmentKind } from '@/shared/ai/conversation'

import { HOSTED } from './hosted'
import type { Task } from './tasks'

/** How a Model's architecture is loaded and prompted. */
export type Family = 'qwen3_5' | 'gemma4' | 'lfm3'

/** Where the reasoning goes in a reply: after a `<think>` the prompt opens, or in a thought channel. */
export type ThinkingStyle = 'think-tag' | 'channel'

/** Weight precisions the catalog uses; `f16` ones need `shader-f16`. */
export type Dtype = 'fp32' | 'fp16' | 'q4' | 'q4f16' | 'q2f16'

/** One set of files transformers.js downloads: a Hub repo and the dtype of each ONNX component. */
export type HubBuild = {
  repo: string
  /** A commit, for repos outside onnx-community, so their files can't change under us (ADR-0012). */
  revision?: string
  dtype: Record<string, Dtype>
  /** Further files the runtime takes besides the repo's model, by name; the page caches them itself. */
  assets?: Record<string, string>
  /** Total download size, measured from the repo. */
  bytes: number
}

/** Files the page downloads and caches itself, for runtimes other than transformers.js. */
export type FileBuild = {
  /** Each file's URL, by the role the runtime gives it. */
  files: Record<string, string>
  bytes: number
}

export type Build = HubBuild | FileBuild

type BaseModel = {
  id: string
  name: string
  license: { name: string; url: string }
  /** `f16` needs the GPU's `shader-f16` feature; `f32` is the fallback, absent when there is none. */
  builds: { f16: Build; f32?: Build }
}

export type ChatModel = BaseModel & {
  task: 'chat'
  family: Family
  /** Input kinds besides text. */
  inputs: readonly AttachmentKind[]
  thinking: ThinkingStyle
  /** Tokens of prompt plus reply the page lets the Model hold; far below its native window, to fit in GPU memory. */
  contextBudget: number
}

/** How an OCR Model reads an image: a vision language model writing text, or detection plus recognition giving each line's box. */
export type OcrRuntime = 'glm-ocr' | 'pp-ocr'

export type OcrModel = BaseModel & {
  task: 'ocr'
  runtime: OcrRuntime
}

export type AsrModel = BaseModel & {
  task: 'asr'
  /** Language codes it transcribes, in the order the picker lists them. */
  languages: readonly string[]
}

export type TtsModel = BaseModel & {
  task: 'tts'
  /** Language codes it speaks, in the order the picker lists them. */
  languages: readonly string[]
  /** Voice names; each is an asset of its builds. */
  voices: readonly string[]
  /** Longest text it reads in one go, by language; longer text is read in pieces. */
  maxChars: number
  maxCharsByLanguage: Readonly<Record<string, number>>
}

export type ImageModel = BaseModel & {
  task: 'image'
  /** The picture's side in pixels. */
  size: number
}

/** Every Model belongs to exactly one Task. */
export type Model = ChatModel | OcrModel | AsrModel | TtsModel | ImageModel

export type ModelOf<T extends Task> = Extract<Model, { task: T }>

const APACHE = { name: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' }

const WHISPER_LANGUAGES = [
  'en',
  'zh',
  'de',
  'es',
  'ru',
  'ko',
  'fr',
  'ja',
  'pt',
  'tr',
  'pl',
  'ca',
  'nl',
  'ar',
  'sv',
  'it',
  'id',
  'hi',
  'fi',
  'vi',
  'he',
  'uk',
  'el',
  'ms',
  'cs',
  'ro',
  'da',
  'hu',
  'ta',
  'no',
  'th',
  'ur',
  'hr',
  'bg',
  'lt',
  'la',
  'mi',
  'ml',
  'cy',
  'sk',
  'te',
  'fa',
  'lv',
  'bn',
  'sr',
  'az',
  'sl',
  'kn',
  'et',
  'mk',
  'br',
  'eu',
  'is',
  'hy',
  'ne',
  'mn',
  'bs',
  'kk',
  'sq',
  'sw',
  'gl',
  'mr',
  'pa',
  'si',
  'km',
  'sn',
  'yo',
  'so',
  'af',
  'oc',
  'ka',
  'be',
  'tg',
  'sd',
  'gu',
  'am',
  'yi',
  'lo',
  'uz',
  'fo',
  'ht',
  'ps',
  'tk',
  'nn',
  'mt',
  'sa',
  'lb',
  'my',
  'bo',
  'tl',
  'mg',
  'as',
  'tt',
  'haw',
  'ln',
  'ha',
  'ba',
  'jw',
  'su',
  'yue',
] as const

const SUPERTONIC_REPO = 'open-world-group/Supertonic-3-ONNX'
const SUPERTONIC_REVISION = '0642207fc25f1a390cde0d7a4536de477d372b4a'
const SUPERTONIC_VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'] as const
const SUPERTONIC_ASSETS = Object.fromEntries(
  SUPERTONIC_VOICES.map((v) => [
    v,
    `https://huggingface.co/${SUPERTONIC_REPO}/resolve/${SUPERTONIC_REVISION}/voices/${v}.bin`,
  ]),
)

const SANA_FILES =
  'https://huggingface.co/UtopiaIA/sana-sprint-0.6b-1024px-onnx-web/resolve/131c0f31f7607f8e92e7209dfeb968e8b7f44374/'
const SANA_TOKENIZER =
  'https://huggingface.co/Efficient-Large-Model/Sana_Sprint_0.6B_1024px_diffusers/resolve/aa76e7f4f4928f378716b6716a2130fba3caf5b1/tokenizer/'

const PP_OCR: FileBuild = {
  files: {
    detection: HOSTED.ppOcrDetection.path,
    recognition: HOSTED.ppOcrRecognition.path,
    dictionary: HOSTED.ppOcrDictionary.path,
  },
  bytes: HOSTED.ppOcrDetection.bytes + HOSTED.ppOcrRecognition.bytes + HOSTED.ppOcrDictionary.bytes,
}

export const MODELS: readonly Model[] = [
  {
    id: 'qwen3.5-0.8b',
    name: 'Qwen3.5 0.8B',
    task: 'chat',
    family: 'qwen3_5',
    inputs: ['image'],
    thinking: 'think-tag',
    license: APACHE,
    contextBudget: 8192,
    builds: {
      f16: {
        repo: 'onnx-community/Qwen3.5-0.8B-ONNX',
        dtype: { embed_tokens: 'q4f16', vision_encoder: 'fp16', decoder_model_merged: 'q4f16' },
        bytes: 808_939_858,
      },
      f32: {
        repo: 'onnx-community/Qwen3.5-0.8B-ONNX',
        dtype: { embed_tokens: 'q4', vision_encoder: 'q4', decoder_model_merged: 'q4' },
        bytes: 736_900_818,
      },
    },
  },
  {
    id: 'qwen3.5-2b',
    name: 'Qwen3.5 2B',
    task: 'chat',
    family: 'qwen3_5',
    inputs: ['image'],
    thinking: 'think-tag',
    license: APACHE,
    contextBudget: 8192,
    builds: {
      f16: {
        repo: 'onnx-community/Qwen3.5-2B-ONNX',
        dtype: { embed_tokens: 'q4f16', vision_encoder: 'fp16', decoder_model_merged: 'q4f16' },
        bytes: 2_072_178_622,
      },
      f32: {
        repo: 'onnx-community/Qwen3.5-2B-ONNX',
        dtype: { embed_tokens: 'q4', vision_encoder: 'q4', decoder_model_merged: 'q4' },
        bytes: 1_773_349_417,
      },
    },
  },
  {
    id: 'gemma-4-e2b',
    name: 'Gemma 4 E2B',
    task: 'chat',
    family: 'gemma4',
    inputs: ['image', 'audio'],
    thinking: 'channel',
    license: APACHE,
    contextBudget: 4096,
    builds: {
      // Quantization-aware 2-bit weights: much smaller, but only in f16.
      f16: {
        repo: 'onnx-community/gemma-4-E2B-it-qat-mobile-ONNX',
        dtype: {
          embed_tokens: 'q2f16',
          vision_encoder: 'fp16',
          audio_encoder: 'q2f16',
          decoder_model_merged: 'q2f16',
        },
        bytes: 2_603_949_446,
      },
      f32: {
        repo: 'onnx-community/gemma-4-E2B-it-ONNX',
        dtype: {
          embed_tokens: 'q4',
          vision_encoder: 'q4',
          audio_encoder: 'q4',
          decoder_model_merged: 'q4',
        },
        bytes: 3_949_544_135,
      },
    },
  },
  {
    id: 'lfm3-1.7b',
    name: 'LFM3 1.7B',
    task: 'chat',
    family: 'lfm3',
    inputs: [],
    thinking: 'think-tag',
    license: {
      name: 'LFM Open License v1.0',
      url: 'https://huggingface.co/LiquidAI/LFM3-1.7B/blob/main/LICENSE',
    },
    contextBudget: 8192,
    builds: {
      f16: {
        repo: 'onnx-community/LFM3-1.7B-ONNX',
        dtype: { model: 'q4f16' },
        bytes: 1_106_022_666,
      },
      f32: { repo: 'onnx-community/LFM3-1.7B-ONNX', dtype: { model: 'q4' }, bytes: 1_315_486_299 },
    },
  },
  {
    id: 'pp-ocrv6-small',
    name: 'PP-OCRv6 small',
    task: 'ocr',
    runtime: 'pp-ocr',
    license: {
      name: 'Apache-2.0',
      url: 'https://github.com/PaddlePaddle/PaddleOCR/blob/main/LICENSE',
    },
    // Plain float32 ONNX, which every WebGPU device runs; the `.ort` builds fall back to the CPU.
    builds: { f16: PP_OCR, f32: PP_OCR },
  },
  {
    id: 'glm-ocr',
    name: 'GLM-OCR',
    task: 'ocr',
    runtime: 'glm-ocr',
    license: { name: 'MIT', url: 'https://huggingface.co/zai-org/GLM-OCR' },
    builds: {
      f16: {
        repo: 'onnx-community/GLM-OCR-ONNX',
        dtype: { embed_tokens: 'q4f16', vision_encoder: 'q4f16', decoder_model_merged: 'q4f16' },
        bytes: 658_145_414,
      },
      f32: {
        repo: 'onnx-community/GLM-OCR-ONNX',
        dtype: { embed_tokens: 'q4', vision_encoder: 'q4', decoder_model_merged: 'q4' },
        bytes: 742_381_304,
      },
    },
  },
  {
    id: 'cohere-transcribe',
    name: 'Cohere Transcribe',
    task: 'asr',
    languages: ['en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'pl', 'el', 'ar', 'vi'],
    license: APACHE,
    builds: {
      f16: {
        repo: 'onnx-community/cohere-transcribe-03-2026-ONNX',
        dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' },
        bytes: 1_536_222_202,
      },
      f32: {
        repo: 'onnx-community/cohere-transcribe-03-2026-ONNX',
        dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' },
        bytes: 2_127_679_737,
      },
    },
  },
  {
    id: 'whisper-large-v3-turbo',
    name: 'Whisper large-v3 turbo',
    task: 'asr',
    // Whisper's languages, roughly by how much of its training data each had.
    languages: WHISPER_LANGUAGES,
    license: { name: 'MIT', url: 'https://huggingface.co/openai/whisper-large-v3-turbo' },
    builds: {
      // A quantized encoder costs Whisper accuracy; it stays fp16 where the GPU allows.
      f16: {
        repo: 'onnx-community/whisper-large-v3-turbo',
        dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4f16' },
        bytes: 1_472_236_576,
      },
      f32: {
        repo: 'onnx-community/whisper-large-v3-turbo',
        dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' },
        bytes: 763_478_953,
      },
    },
  },
  {
    id: 'supertonic-3',
    name: 'Supertonic 3',
    task: 'tts',
    // Chinese isn't among them.
    languages: [
      'en',
      'ja',
      'ko',
      'fr',
      'de',
      'es',
      'it',
      'pt',
      'nl',
      'ru',
      'uk',
      'pl',
      'cs',
      'sk',
      'sl',
      'hr',
      'bg',
      'ro',
      'hu',
      'el',
      'tr',
      'ar',
      'hi',
      'id',
      'vi',
      'sv',
      'da',
      'fi',
      'et',
      'lv',
      'lt',
    ],
    voices: SUPERTONIC_VOICES,
    maxChars: 300,
    maxCharsByLanguage: { ja: 120, ko: 120 },
    license: {
      name: 'OpenRAIL-M',
      url: 'https://huggingface.co/supertone-oss-archive/supertonic-3',
    },
    builds: {
      f16: {
        repo: SUPERTONIC_REPO,
        revision: SUPERTONIC_REVISION,
        dtype: { text_encoder: 'fp16', latent_denoiser: 'fp16', voice_decoder: 'fp16' },
        assets: SUPERTONIC_ASSETS,
        bytes: 200_898_377,
      },
      f32: {
        repo: SUPERTONIC_REPO,
        revision: SUPERTONIC_REVISION,
        dtype: { text_encoder: 'fp32', latent_denoiser: 'fp32', voice_decoder: 'fp32' },
        assets: SUPERTONIC_ASSETS,
        bytes: 398_882_859,
      },
    },
  },
  {
    id: 'sana-sprint-0.6b',
    name: 'SANA-Sprint 0.6B',
    task: 'image',
    size: 1024,
    license: {
      name: 'Apache-2.0 · Gemma Terms',
      url: 'https://huggingface.co/UtopiaIA/sana-sprint-0.6b-1024px-onnx-web',
    },
    builds: {
      // Only float16 networks exist; float32 ones would not fit in most GPUs' memory.
      f16: {
        files: {
          tokenizer: `${SANA_TOKENIZER}tokenizer.json`,
          tokenizerConfig: `${SANA_TOKENIZER}tokenizer_config.json`,
          embeddings: `${SANA_FILES}text_encoder/embed_tokens_q4.bin`,
          scales: `${SANA_FILES}text_encoder/embed_tokens_q4_scales.bin`,
          textEncoder: `${SANA_FILES}text_encoder/model_q4.onnx`,
          transformer: `${SANA_FILES}transformer/model_fp16.onnx`,
          vaeDecoder: `${SANA_FILES}vae_decoder/model_fp16.onnx`,
        },
        bytes: 3_172_450_889,
      },
    },
  },
]

/** The Model each Task starts with. */
export const DEFAULT_MODEL_IDS: Record<Task, string> = {
  chat: 'qwen3.5-0.8b',
  ocr: 'pp-ocrv6-small',
  asr: 'cohere-transcribe',
  tts: 'supertonic-3',
  image: 'sana-sprint-0.6b',
}

export function modelsFor<T extends Task>(task: T): ModelOf<T>[] {
  return MODELS.filter((m): m is ModelOf<T> => m.task === task)
}

/** The Model with this id, if it belongs to `task`. */
export function findModel<T extends Task>(
  id: string | null | undefined,
  task: T,
): ModelOf<T> | undefined {
  return modelsFor(task).find((m) => m.id === id)
}

/** The build this GPU can run, or undefined when the Model needs f16 and the GPU lacks it. */
export function buildFor(model: Model, f16: boolean): Build | undefined {
  return f16 ? model.builds.f16 : model.builds.f32
}
