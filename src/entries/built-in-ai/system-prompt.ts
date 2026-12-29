import { useState } from 'react'

const STORAGE_KEY = 'built-in-ai:system-prompt'

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

/** The system prompt every Conversation uses, kept in this browser. Client-only. */
export function useSystemPrompt() {
  const [systemPrompt, setSystemPrompt] = useState(read)
  const update = (next: string) => {
    setSystemPrompt(next)
    try {
      if (next.trim()) localStorage.setItem(STORAGE_KEY, next)
      else localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Storage blocked: the prompt still applies for this visit.
    }
  }
  return [systemPrompt, update] as const
}
