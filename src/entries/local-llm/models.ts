import type { AttachmentKind } from '@/shared/ai/conversation'

/** How a Model's architecture is loaded and prompted. */
export type Family = 'qwen3_5' | 'gemma4' | 'lfm3'

/** Where the reasoning goes in a reply: after a `<think>` the prompt opens, or in a thought channel. */
export type ThinkingStyle = 'think-tag' | 'channel'

/** Weight precisions the catalog uses; `f16` ones need `shader-f16`. */
export type Dtype = 'fp16' | 'q4' | 'q4f16' | 'q2f16'

/** One set of files to download: a repo and the dtype of each ONNX component. */
export type Build = {
  repo: string
  dtype: Record<string, Dtype>
  /** Total download size, measured from the repo. */
  bytes: number
}

export type Model = {
  id: string
  name: string
  family: Family
  /** Input kinds besides text. */
  inputs: readonly AttachmentKind[]
  thinking: ThinkingStyle
  license: { name: string; url: string }
  /** Tokens of prompt plus reply the page lets the Model hold; far below its native window, to fit in GPU memory. */
  contextBudget: number
  /** `f16` needs the GPU's `shader-f16` feature; `f32` is the fallback, absent when there is none. */
  builds: { f16: Build; f32?: Build }
}

const APACHE = { name: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' }

export const MODELS: readonly Model[] = [
  {
    id: 'qwen3.5-0.8b',
    name: 'Qwen3.5 0.8B',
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
]

export const DEFAULT_MODEL_ID = 'qwen3.5-0.8b'

export function findModel(id: string | null | undefined): Model | undefined {
  return MODELS.find((m) => m.id === id)
}

/** The build this GPU can run, or undefined when the Model needs f16 and the GPU lacks it. */
export function buildFor(model: Model, f16: boolean): Build | undefined {
  return f16 ? model.builds.f16 : model.builds.f32
}
