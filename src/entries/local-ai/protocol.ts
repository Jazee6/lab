import type { ChatMessage, Stats } from './conversation'
import type { Build, Model } from './models'

export type GenerateOptions = {
  maxNewTokens: number
  temperature: number
  topP: number
  topK: number
  thinking: boolean
  /** Prompt plus reply must fit in this many tokens; the oldest turns go first. */
  budget: number
}

export type GenerateResult = {
  raw: string
  /** Tokens in the prompt that was sent, media included. */
  promptTokens: number
  /** Index of the first message that fit. */
  start: number
  stats: Stats | null
}

/** What GLM-OCR is asked to read; each has its own prompt. */
export type OcrMode = 'text' | 'table' | 'formula'

/** A line PP-OCR found, with its box in the image's pixels and a confidence from 0 to 1. */
export type OcrLine = {
  text: string
  box: { x: number; y: number; width: number; height: number }
  confidence: number
}

export type OcrResult = {
  text: string
  /** Only PP-OCR finds where each line is. */
  lines: OcrLine[] | null
  ms: number
}

export type TranscribeResult = { text: string; ms: number }

export type SpeakResult = { audio: Float32Array; samplingRate: number; ms: number }

export type PaintResult = { image: Blob; ms: number }

/** Messages from the page to the inference worker. Each that expects an answer has an id. */
export type Request =
  | { type: 'cached'; id: number; builds: Build[] }
  | { type: 'load'; id: number; model: Model; build: Build }
  | { type: 'recognize'; id: number; image: Blob; mode: OcrMode }
  /** Pieces of one recording, read in order. */
  | { type: 'transcribe'; id: number; pieces: Float32Array[]; language: string }
  | { type: 'paint'; id: number; prompt: string; seed: number }
  /** Pieces of one text, read in order and joined. */
  | {
      type: 'speak'
      id: number
      pieces: string[]
      language: string
      voice: string
      speed: number
    }
  | {
      type: 'generate'
      id: number
      system: string
      messages: ChatMessage[]
      options: GenerateOptions
    }
  | { type: 'stop' }
  | { type: 'remove'; id: number; modelId: string; build: Build }

/** Messages from the worker, each tied to the request it answers. */
export type Response =
  | { type: 'progress'; id: number; loaded: number; total: number }
  | { type: 'delta'; id: number; raw: string }
  | { type: 'result'; id: number; value: unknown }
  | { type: 'error'; id: number; code: ErrorCode; message: string }

/** `too_long`: even the last turn alone doesn't fit the budget. */
export type ErrorCode = 'too_long' | 'failed'
