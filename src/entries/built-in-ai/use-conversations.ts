import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { toast } from '@/shared/ui/toast'

import type { Conversation } from './conversation'
import { deleteConversation, listConversations, saveConversation } from './conversation-store'

const byRecent = (a: Conversation, b: Conversation) => b.updatedAt - a.updatedAt

/** The saved Conversations (null while loading), kept in step with IndexedDB. */
export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[] | null>(null)

  useEffect(() => {
    listConversations().then(setConversations, () => {
      setConversations([])
      toast.add({ title: m.built_in_ai__storage_failed(), type: 'error' })
    })
  }, [])

  async function save(conversation: Conversation) {
    setConversations((list) =>
      [conversation, ...(list ?? []).filter((c) => c.id !== conversation.id)].toSorted(byRecent),
    )
    try {
      await saveConversation(conversation)
    } catch {
      toast.add({ title: m.built_in_ai__storage_failed(), type: 'error' })
    }
  }

  async function remove(id: string) {
    setConversations((list) => list?.filter((c) => c.id !== id) ?? null)
    try {
      await deleteConversation(id)
    } catch {
      toast.add({ title: m.built_in_ai__storage_failed(), type: 'error' })
    }
  }

  return { conversations, save, remove }
}
