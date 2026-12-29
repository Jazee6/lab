import type { BaseMessage, SavedConversation } from '@/shared/ai/conversation'

export type StoredMessage = BaseMessage

/** A Conversation as kept in IndexedDB, attachments included. */
export type Conversation = SavedConversation<StoredMessage>

/** Raw values for attachments, resolved ahead of time (audio must be an ArrayBuffer). */
export type AttachmentValues = ReadonlyMap<string, LanguageModelMessageValue>

export async function resolveValues(messages: readonly StoredMessage[]): Promise<AttachmentValues> {
  const entries = await Promise.all(
    messages.flatMap((m) =>
      m.attachments.map(async (a): Promise<[string, LanguageModelMessageValue]> => [
        a.id,
        a.kind === 'audio' ? await a.blob.arrayBuffer() : a.blob,
      ]),
    ),
  )
  return new Map(entries)
}

export function toPromptMessage(
  message: StoredMessage,
  values: AttachmentValues,
): LanguageModelMessage {
  if (message.attachments.length === 0) return { role: message.role, content: message.text }
  const content: LanguageModelMessageContent[] = message.attachments.map((a) => ({
    type: a.kind,
    value: values.get(a.id) ?? a.blob,
  }))
  if (message.text) content.push({ type: 'text', value: message.text })
  return { role: message.role, content }
}

/** The system prompt and history to recreate a session that continues the Conversation. */
export function toInitialPrompts(
  systemPrompt: string,
  messages: readonly StoredMessage[],
  values: AttachmentValues,
): LanguageModelCreateOptions['initialPrompts'] {
  const history = messages.map((m) => toPromptMessage(m, values))
  const system = systemPrompt.trim()
  return system ? [{ role: 'system', content: system }, ...history] : history
}
