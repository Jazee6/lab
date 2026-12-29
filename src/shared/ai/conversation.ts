export type AttachmentKind = 'image' | 'audio'

export type StoredAttachment = { id: string; kind: AttachmentKind; name: string; blob: Blob }

/** What every stored message has; an Entry adds its own fields. */
export type BaseMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  attachments: StoredAttachment[]
}

/** A Conversation as kept in IndexedDB, attachments included. */
export type SavedConversation<M extends BaseMessage = BaseMessage> = {
  id: string
  title: string
  messages: M[]
  createdAt: number
  updatedAt: number
}

export const TITLE_MAX = 40

export function newConversation<M extends BaseMessage>(now: number): SavedConversation<M> {
  return {
    id: crypto.randomUUID(),
    title: '',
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

/** The non-text input kinds the messages use. */
export function inputKinds(messages: readonly BaseMessage[]): AttachmentKind[] {
  const kinds = new Set(messages.flatMap((m) => m.attachments.map((a) => a.kind)))
  return (['image', 'audio'] as const).filter((k) => kinds.has(k))
}
