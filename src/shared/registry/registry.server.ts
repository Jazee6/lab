import type { EntryMeta } from './define'

const modules = import.meta.glob<{ default: EntryMeta }>('../../entries/*/entry.ts', {
  eager: true,
})

/** Every entry's metadata, collected at build time. Server-only: it includes Private and Unlisted entries. */
export const entries: EntryMeta[] = Object.values(modules).map((module) => module.default)
