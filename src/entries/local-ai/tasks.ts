/** The Tasks of Local AI, in the order the page shows them. */
export const TASKS = ['chat', 'ocr', 'asr', 'tts', 'image'] as const

export type Task = (typeof TASKS)[number]

export const DEFAULT_TASK: Task = 'chat'

export function parseTask(value: unknown): Task | undefined {
  return TASKS.find((t) => t === value)
}
