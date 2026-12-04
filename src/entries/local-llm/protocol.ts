import type { ChatMessage, Stats } from './conversation'
import type { Build, Family } from './models'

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

/** Messages from the page to the inference worker. Each that expects an answer has an id. */
export type Request =
  | { type: 'cached'; id: number; builds: Build[] }
  | { type: 'load'; id: number; family: Family; build: Build }
  | {
      type: 'generate'
      id: number
      system: string
      messages: ChatMessage[]
      options: GenerateOptions
    }
  | { type: 'stop' }
  | { type: 'remove'; id: number; build: Build }

/** Messages from the worker, each tied to the request it answers. */
export type Response =
  | { type: 'progress'; id: number; loaded: number; total: number }
  | { type: 'delta'; id: number; raw: string }
  | { type: 'result'; id: number; value: unknown }
  | { type: 'error'; id: number; code: ErrorCode; message: string }

/** `too_long`: even the last turn alone doesn't fit the budget. */
export type ErrorCode = 'too_long' | 'failed'
