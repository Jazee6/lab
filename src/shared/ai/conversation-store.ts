import { type DBSchema, type IDBPDatabase, openDB } from 'idb'

import type { SavedConversation } from './conversation'

interface Schema<C> extends DBSchema {
  conversations: { key: string; value: C; indexes: { updatedAt: number } }
}

export type ConversationStore<C extends SavedConversation> = {
  /** Every saved Conversation, most recently updated first. */
  list(): Promise<C[]>
  save(conversation: C): Promise<void>
  remove(id: string): Promise<void>
}

/** Conversations in IndexedDB; one database per Entry, named after its slug. */
export function createConversationStore<C extends SavedConversation>(
  name: string,
): ConversationStore<C> {
  let db: Promise<IDBPDatabase<Schema<C>>> | undefined
  const open = () =>
    (db ??= openDB<Schema<C>>(name, 1, {
      upgrade(database) {
        const store = database.createObjectStore('conversations', { keyPath: 'id' })
        store.createIndex('updatedAt', 'updatedAt')
      },
    }))
  return {
    async list() {
      const all = await (await open()).getAllFromIndex('conversations', 'updatedAt')
      return all.toReversed()
    },
    async save(conversation) {
      await (await open()).put('conversations', conversation)
    },
    async remove(id) {
      await (await open()).delete('conversations', id)
    },
  }
}
