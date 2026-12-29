import { useState } from 'react'

import { DEFAULT_MODEL_IDS, findModel } from './models'

export type Settings = {
  modelId: string
  systemPrompt: string
  temperature: number
  topP: number
  topK: number
  maxNewTokens: number
  thinking: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  modelId: DEFAULT_MODEL_IDS.chat,
  systemPrompt: '',
  temperature: 0.7,
  topP: 0.95,
  topK: 20,
  maxNewTokens: 1024,
  thinking: false,
}

export const LIMITS = {
  temperature: { min: 0, max: 2, step: 0.05 },
  topP: { min: 0.05, max: 1, step: 0.05 },
  topK: { min: 1, max: 100, step: 1 },
  maxNewTokens: { min: 128, max: 4096, step: 128 },
} as const

// The Entry's old slug; kept so saved settings survive the rename.
const STORAGE_KEY = 'local-llm:settings'

/** Fills in defaults and drops what no longer applies, such as a Model that left the catalog. */
export function parseSettings(value: unknown): Settings {
  const saved = (typeof value === 'object' && value !== null ? value : {}) as Partial<Settings>
  const merged = { ...DEFAULT_SETTINGS }
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (typeof saved[key] === typeof DEFAULT_SETTINGS[key])
      Object.assign(merged, { [key]: saved[key] })
  }
  if (!findModel(merged.modelId, 'chat')) merged.modelId = DEFAULT_MODEL_IDS.chat
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    merged[key] = Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, merged[key]))
  }
  return merged
}

function read(): Settings {
  try {
    return parseSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return DEFAULT_SETTINGS
  }
}

/** The Model and generation settings, kept in this browser. Client-only. */
export function useSettings() {
  const [settings, setSettings] = useState(read)
  const update = (patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Storage blocked: the settings still apply for this visit.
      }
      return next
    })
  }
  return [settings, update] as const
}
