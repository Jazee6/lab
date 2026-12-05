/**
 * SANA-Sprint 0.6B text-to-image on onnxruntime-web, which transformers.js has no pipeline for
 * (ADR-0012). Follows diffusers' SanaSprintPipeline: Gemma 2 encodes the prompt behind a fixed
 * instruction, two sCM steps denoise, and the DC-AE decoder draws the picture. Worker-side only.
 */
import { PreTrainedTokenizer } from '@huggingface/transformers'
import { InferenceSession, Tensor } from 'onnxruntime-web/webgpu'

import { downloadFiles, readFile } from './files'
import type { FileBuild } from './models'
import { embed, HIDDEN, normals } from './sana-math'

/** The instruction diffusers puts before every prompt (`complex_human_instruction`). */
const INSTRUCTION = [
  "Given a user prompt, generate an 'Enhanced prompt' that provides detailed visual descriptions suitable for image generation. Evaluate the level of detail in the user prompt:",
  '- If the prompt is simple, focus on adding specifics about colors, shapes, sizes, textures, and spatial relationships to create vivid and concrete scenes.',
  '- If the prompt is already detailed, refine and enhance the existing details slightly without overcomplicating.',
  'Here are examples of how to transform or refine prompts:',
  '- User Prompt: A cat sleeping -> Enhanced: A small, fluffy white cat curled up in a round shape, sleeping peacefully on a warm sunny windowsill, surrounded by pots of blooming red flowers.',
  '- User Prompt: A busy city street -> Enhanced: A bustling city street scene at dusk, featuring glowing street lamps, a diverse crowd of people in colorful clothing, and a double-decker bus passing by towering glass skyscrapers.',
  'Please generate only the enhanced description for the prompt below and avoid including any additional commentary or evaluations:',
  'User Prompt: ',
].join('\n')

/** Prompt tokens kept after the instruction; diffusers' `max_sequence_length` is 300. */
const PROMPT_TOKENS = 298

/** The picture's side in pixels, which the model was trained at; latents are 32 times smaller. */
export const IMAGE_SIZE = 1024
const LATENT_CHANNELS = 32
const LATENT_SIZE = IMAGE_SIZE / 32

/** sCM sampling: the data's standard deviation, the TrigFlow times of two steps, and the guidance. */
const SIGMA_DATA = 0.5
const TIMESTEPS = [1.5708, 1.3, 0]
const GUIDANCE = 4.5 * 0.1

/** DC-AE's latent scaling factor. */
const VAE_SCALE = 0.41407

export type Sana = {
  files: Record<string, string>
  tokenizer: PreTrainedTokenizer
  /** The 4-bit token embedding table and its float16 block scales. */
  table: Uint8Array
  scales: Uint16Array
  /** Tokens the instruction takes, so the caption can drop all but its first. */
  instructionTokens: number
}

/** The steps of one picture, reported as they start. */
export type SanaStage = 'encode' | 'denoise' | 'decode'

const json = (bytes: ArrayBuffer): unknown => JSON.parse(new TextDecoder().decode(bytes))

/** Downloads the files if needed and reads what every picture needs; the networks load per picture. */
export async function loadSana(
  build: FileBuild,
  onProgress: (loaded: number, total: number) => void,
): Promise<Sana> {
  await downloadFiles(build, onProgress)
  const { files } = build
  const [tokenizerJson, tokenizerConfig, table, scales] = await Promise.all([
    readFile(files.tokenizer!),
    readFile(files.tokenizerConfig!),
    readFile(files.embeddings!),
    readFile(files.scales!),
  ])
  const tokenizer = new PreTrainedTokenizer(
    json(tokenizerJson) as object,
    json(tokenizerConfig) as object,
  )
  return {
    files,
    tokenizer,
    table: new Uint8Array(table),
    scales: new Uint16Array(scales),
    instructionTokens: tokenizer.encode(INSTRUCTION).length,
  }
}

/**
 * Runs one network and releases it. Only one is on the GPU at a time, so a picture never needs
 * more memory than the largest of them (about 1.3 GB).
 */
async function runOnce(url: string, feeds: Record<string, Tensor>): Promise<Tensor> {
  const session = await InferenceSession.create(new Uint8Array(await readFile(url)), {
    executionProviders: ['webgpu'],
  })
  try {
    const outputs = await session.run(feeds)
    return outputs[session.outputNames[0]!]!
  } finally {
    await session.release()
  }
}

/** Paints one picture for `prompt`; the same seed gives the same picture. */
export async function paint(
  sana: Sana,
  prompt: string,
  seed: number,
  onStage: (stage: SanaStage) => void,
): Promise<Blob> {
  const { files, instructionTokens } = sana
  onStage('encode')
  const ids = sana.tokenizer
    .encode(INSTRUCTION + prompt)
    .slice(0, instructionTokens + PROMPT_TOKENS)
  const tokens = ids.length
  const hidden = (
    await runOnce(files.textEncoder!, {
      embeds: new Tensor('float32', embed(ids, sana.table, sana.scales), [1, tokens, HIDDEN]),
    })
  ).data as Float32Array
  // The caption is the first token and everything from the instruction's last token on.
  const keep = [
    0,
    ...Array.from({ length: tokens - instructionTokens + 1 }, (_, i) => instructionTokens - 1 + i),
  ]
  const caption = new Float32Array(keep.length * HIDDEN)
  keep.forEach((k, i) => caption.set(hidden.subarray(k * HIDDEN, (k + 1) * HIDDEN), i * HIDDEN))

  onStage('denoise')
  const size = LATENT_CHANNELS * LATENT_SIZE * LATENT_SIZE
  const shape = [1, LATENT_CHANNELS, LATENT_SIZE, LATENT_SIZE]
  const noise = normals(seed)
  let latents = noise(size).map((v) => v * SIGMA_DATA)
  let denoised = latents
  const transformer = await InferenceSession.create(
    new Uint8Array(await readFile(files.transformer!)),
    { executionProviders: ['webgpu'] },
  )
  try {
    for (let i = 0; i < TIMESTEPS.length - 1; i++) {
      const t = TIMESTEPS[i]!
      const next = TIMESTEPS[i + 1]!
      const s = Math.sin(t) / (Math.cos(t) + Math.sin(t))
      const norm = Math.sqrt(s * s + (1 - s) * (1 - s))
      const input = latents.map((v) => (v / SIGMA_DATA) * norm)
      const outputs = await transformer.run({
        latents: new Tensor('float32', input, shape),
        caption: new Tensor('float32', caption, [1, keep.length, HIDDEN]),
        timestep: new Tensor('float32', new Float32Array([s]), [1]),
        guidance: new Tensor('float32', new Float32Array([GUIDANCE]), [1]),
      })
      const velocity = outputs[transformer.outputNames[0]!]!.data as Float32Array
      denoised = new Float32Array(size)
      for (let j = 0; j < size; j++) {
        const predicted =
          (((1 - 2 * s) * input[j]! + (1 - 2 * s + 2 * s * s) * velocity[j]!) / norm) * SIGMA_DATA
        denoised[j] = Math.cos(t) * latents[j]! - Math.sin(t) * predicted
      }
      const fresh = noise(size)
      latents = new Float32Array(size)
      for (let j = 0; j < size; j++) {
        latents[j] = Math.cos(next) * denoised[j]! + Math.sin(next) * fresh[j]! * SIGMA_DATA
      }
    }
  } finally {
    await transformer.release()
  }

  onStage('decode')
  const image = await runOnce(files.vaeDecoder!, {
    latents: new Tensor(
      'float32',
      denoised.map((v) => v / SIGMA_DATA / VAE_SCALE),
      shape,
    ),
  })
  const [, , height, width] = image.dims as number[]
  const pixels = image.data as Float32Array
  const rgba = new Uint8ClampedArray(width! * height! * 4)
  const plane = width! * height!
  for (let p = 0; p < plane; p++) {
    for (let c = 0; c < 3; c++) rgba[p * 4 + c] = (pixels[c * plane + p]! + 1) * 127.5
    rgba[p * 4 + 3] = 255
  }
  const canvas = new OffscreenCanvas(width!, height!)
  canvas.getContext('2d')!.putImageData(new ImageData(rgba, width!, height!), 0, 0)
  return canvas.convertToBlob({ type: 'image/png' })
}
