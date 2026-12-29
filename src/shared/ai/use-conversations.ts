import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { toast } from '@/shared/ui/toast'

import type { SavedConversation } from './conversation'
import type { ConversationStore } from './conversation-store'

const byRecent = (a: SavedConversation, b: SavedConversation) => b.updatedAt - a.updatedAt

/** The saved Conversations (null while loading), kept in step with IndexedDB. */
export function useConversations<C extends SavedConversation>(store: ConversationStore<C>) {
  const [conversations, setConversations] = useState<C[] | null>(null)

  useEffect(() => {
    store.list().then(setConversations, () => {
      setConversations([])
      toast.add({ title: m.conversation_storage_failed(), type: 'error' })
    })
  }, [store])

  async function save(conversation: C) {
    setConversations((list) =>
      [conversation, ...(list ?? []).filter((c) => c.id !== conversation.id)].toSorted(byRecent),
    )
    try {
      await store.save(conversation)
    } catch {
      toast.add({ title: m.conversation_storage_failed(), type: 'error' })
    }
  }

  async function remove(id: string) {
    setConversations((list) => list?.filter((c) => c.id !== id) ?? null)
    try {
      await store.remove(id)
    } catch {
      toast.add({ title: m.conversation_storage_failed(), type: 'error' })
    }
  }

  return { conversations, save, remove }
}
