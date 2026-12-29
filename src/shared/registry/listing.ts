import { type EntryKind, type EntryMeta, entryPath, type Localized } from './define'
import type { EntryIconName } from './icons'

export type EntryListItem = {
  slug: string
  kind: EntryKind
  private: boolean
  path: string
  icon: EntryIconName
  title: Localized
  summary: Localized
}

/**
 * What a viewer may see on the homepage: never Unlisted entries, Private entries only for the Owner.
 * Filtering happens on the server so hidden metadata never reaches the client.
 */
export function listEntries(entries: EntryMeta[], viewer: { isOwner: boolean }): EntryListItem[] {
  return entries
    .filter((entry) => !entry.unlisted && (viewer.isOwner || !entry.private))
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((entry) => ({
      slug: entry.slug,
      kind: entry.kind,
      private: entry.private,
      path: entryPath(entry),
      icon: entry.icon,
      title: entry.title,
      summary: entry.summary,
    }))
}
