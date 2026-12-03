import { type DBSchema, type IDBPDatabase, openDB } from 'idb'

import type { Conversation } from './conversation'

interface Schema extends DBSchema {
  conversations: { key: string; value: Conversation; indexes: { updatedAt: number } }
}

let db: Promise<IDBPDatabase<Schema>> | undefined

/** One database per Entry, named after its slug. */
function open() {
  db ??= openDB<Schema>('built-in-ai', 1, {
    upgrade(database) {
      const store = database.createObjectStore('conversations', { keyPath: 'id' })
      store.createIndex('updatedAt', 'updatedAt')
    },
  })
  return db
}

/** Every saved Conversation, most recently updated first. */
export async function listConversations(): Promise<Conversation[]> {
  const all = await (await open()).getAllFromIndex('conversations', 'updatedAt')
  return all.toReversed()
}

export async function saveConversation(conversation: Conversation): Promise<void> {
  await (await open()).put('conversations', conversation)
}

export async function deleteConversation(id: string): Promise<void> {
  await (await open()).delete('conversations', id)
}
