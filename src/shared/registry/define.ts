import type { EntryIconName } from './icons'

export type EntryKind = 'experiment' | 'tool'

export type Localized = { en: string; zh: string }

export type EntryMeta = {
  /** Unique across the whole site. Equals the directory name and the route file name. */
  slug: string
  kind: EntryKind
  /** Private entries live under /p/<slug> and are only visible to the Owner. */
  private: boolean
  /** Reachable by URL but not listed on the homepage. Tools cannot be unlisted. */
  unlisted: boolean
  /** Lucide icon shown on the homepage card and the page title; see `entryIcons`. */
  icon: EntryIconName
  title: Localized
  summary: Localized
  /** ISO date, e.g. 2026-11-30. */
  createdAt: string
  /** Search-facing overrides. Defaults: `title` for the page title, `summary` for the description. */
  seo?: {
    /** Page title without the " · Lab" suffix, aimed at what people search for. */
    title?: Localized
    /** Meta description, ideally 120–160 characters in English. */
    description?: Localized
  }
}

export function defineEntry(meta: EntryMeta): EntryMeta {
  return meta
}

export function entryPath(entry: Pick<EntryMeta, 'slug' | 'private'>): string {
  return entry.private ? `/p/${entry.slug}` : `/${entry.slug}`
}

/** `json-diff` → `json_diff`; used to prefix message keys and table names. */
export function slugToSnake(slug: string): string {
  return slug.replaceAll('-', '_')
}
