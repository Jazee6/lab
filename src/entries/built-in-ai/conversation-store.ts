import { createConversationStore } from '@/shared/ai/conversation-store'

import type { Conversation } from './conversation'

export const conversationStore = createConversationStore<Conversation>('built-in-ai')
