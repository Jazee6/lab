import type { AttachmentKind, BaseMessage, SavedConversation } from '@/shared/ai/conversation'

import type { ChatModel } from './models'

/** How fast a reply was written. */
export type Stats = {
  /** Tokens generated. */
  tokens: number
  /** From sending to the first token, prompt processing included. */
  ttftMs: number
  /** Decoding speed after the first token. */
  tokensPerSecond: number
}

export type LocalMessage = BaseMessage & {
  /** The Model that wrote a reply. */
  modelId?: string
  /** What the Model thought before replying; never sent back to it. */
  reasoning?: string
  stats?: Stats
}

export type LocalConversation = SavedConversation<LocalMessage> & {
  /** The first message the last reply could see; earlier ones fell outside the context. */
  contextStart?: string
}

/** A message as the worker prompts with it; media in the order it appears. */
export type ChatMessage = {
  role: 'user' | 'assistant'
  text: string
  images: Blob[]
  audio: Float32Array[]
}

/** The attachment kinds the messages use that the Model can't take. */
export function unsupportedKinds(
  messages: readonly LocalMessage[],
  model: ChatModel,
): AttachmentKind[] {
  const used = new Set(messages.flatMap((m) => m.attachments.map((a) => a.kind)))
  return (['image', 'audio'] as const).filter((k) => used.has(k) && !model.inputs.includes(k))
}

/**
 * The history as the Model sees it: only attachments it accepts, replies without their
 * reasoning. Audio comes from `decode`, since it must be samples, not a file.
 */
export async function toChatMessages(
  messages: readonly LocalMessage[],
  model: ChatModel,
  decode: (blob: Blob, id: string) => Promise<Float32Array>,
): Promise<ChatMessage[]> {
  return Promise.all(
    messages.map(async (m) => {
      const kept =
        m.role === 'user' ? m.attachments.filter((a) => model.inputs.includes(a.kind)) : []
      return {
        role: m.role,
        text: m.text,
        images: kept.filter((a) => a.kind === 'image').map((a) => a.blob),
        audio: await Promise.all(
          kept.filter((a) => a.kind === 'audio').map((a) => decode(a.blob, a.id)),
        ),
      }
    }),
  )
}

/**
 * The first message to keep so the prompt plus a reply of `maxNew` tokens fits `budget`: whole
 * turns go, oldest first. `count` tokenizes from a start index. Null when even the last turn alone
 * doesn't fit.
 */
export async function fitStart(
  starts: readonly number[],
  count: (start: number) => Promise<number>,
  maxNew: number,
  budget: number,
): Promise<number | null> {
  for (const start of starts) {
    if ((await count(start)) + maxNew <= budget) return start
  }
  return null
}

/** The longest reply to ask for: the setting, but never more than half the Model's budget. */
export function replyLimit(setting: number, budget: number): number {
  return Math.min(setting, Math.floor(budget / 2))
}

/** Where each turn starts: the index of every user message, oldest first. */
export function turnStarts(messages: readonly Pick<ChatMessage, 'role'>[]): number[] {
  return messages.flatMap((m, i) => (m.role === 'user' ? [i] : []))
}
