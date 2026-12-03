/** The browser's built-in AI Capabilities, in the order the page shows them. */
export const CAPABILITIES = [
  'prompt',
  'writer',
  'rewriter',
  'summarizer',
  'proofreader',
  'translator',
  'language-detector',
] as const

export type Capability = (typeof CAPABILITIES)[number]

export const DEFAULT_CAPABILITY: Capability = 'prompt'

export function parseCapability(value: unknown): Capability | undefined {
  return CAPABILITIES.find((c) => c === value)
}

/** The API names are the same in every locale. */
export const CAPABILITY_NAME: Record<Capability, string> = {
  prompt: 'Prompt',
  writer: 'Writer',
  rewriter: 'Rewriter',
  summarizer: 'Summarizer',
  proofreader: 'Proofreader',
  translator: 'Translator',
  'language-detector': 'Language Detector',
}

/** Chrome's guide for each Capability, including the flags to turn it on. */
export const CAPABILITY_DOCS: Record<Capability, string> = {
  prompt: 'https://developer.chrome.com/docs/ai/prompt-api',
  writer: 'https://developer.chrome.com/docs/ai/writer-api',
  rewriter: 'https://developer.chrome.com/docs/ai/rewriter-api',
  summarizer: 'https://developer.chrome.com/docs/ai/summarizer-api',
  proofreader: 'https://developer.chrome.com/docs/ai/proofreader-api',
  translator: 'https://developer.chrome.com/docs/ai/translator-api',
  'language-detector': 'https://developer.chrome.com/docs/ai/language-detection',
}
