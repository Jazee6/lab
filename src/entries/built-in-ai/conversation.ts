export type AttachmentKind = 'image' | 'audio'

export type StoredAttachment = { id: string; kind: AttachmentKind; name: string; blob: Blob }

export type StoredMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  attachments: StoredAttachment[]
}

/** A Conversation as kept in IndexedDB, attachments included. */
export type Conversation = {
  id: string
  title: string
  systemPrompt: string
  messages: StoredMessage[]
  createdAt: number
  updatedAt: number
}

export const TITLE_MAX = 40

export function newConversation(now: number): Conversation {
  return {
    id: crypto.randomUUID(),
    title: '',
    systemPrompt: '',
    messages: [],
    createdAt: now,
    updatedAt: now,
  }
}

/** The first line of the first message, cut to TITLE_MAX characters. */
export function titleFrom(text: string): string {
  const chars = [...text.trim().replace(/\s+/g, ' ')]
  return chars.length > TITLE_MAX ? chars.slice(0, TITLE_MAX - 1).join('') + '…' : chars.join('')
}

export function attachmentKind(type: string): AttachmentKind | undefined {
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('audio/')) return 'audio'
  return undefined
}

/** The non-text input kinds the messages use; a session must expect them before it sees them. */
export function inputKinds(messages: readonly StoredMessage[]): AttachmentKind[] {
  const kinds = new Set(messages.flatMap((m) => m.attachments.map((a) => a.kind)))
  return (['image', 'audio'] as const).filter((k) => kinds.has(k))
}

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
  conversation: Pick<Conversation, 'systemPrompt' | 'messages'>,
  values: AttachmentValues,
): LanguageModelCreateOptions['initialPrompts'] {
  const history = conversation.messages.map((m) => toPromptMessage(m, values))
  const system = conversation.systemPrompt.trim()
  return system ? [{ role: 'system', content: system }, ...history] : history
}
