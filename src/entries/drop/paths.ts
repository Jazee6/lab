/**
 * File and folder names arrive from the other Peer and are written to disk, so every path is
 * reduced to plain segments before use.
 */

// Control characters and characters that Windows, macOS or Android reject in names.
// oxlint-disable-next-line no-control-regex
const FORBIDDEN = /[\x00-\x1f\x7f<>:"/|?*\\]/g
const MAX_SEGMENT = 255

/** One safe name segment, or null when nothing usable is left. */
export function safeName(name: string): string | null {
  const cleaned = name
    .replace(FORBIDDEN, '_')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, MAX_SEGMENT)
  if (cleaned === '' || cleaned === '.' || cleaned === '..') return null
  return cleaned
}

/** Relative path segments, or null when the path is absolute, empty or climbs out. */
export function safePath(path: string): string[] | null {
  if (path.startsWith('/') || path.includes('\\')) return null
  const raw = path.split('/')
  if (raw.some((s) => s === '' || s === '.' || s === '..')) return null
  const segments = raw.map(safeName)
  return segments.every((s): s is string => s !== null) ? segments : null
}

/** A file the user picked, with its path inside the folder it came from (if any). */
export type Picked = { file: File; path: string }

export type Selection = { kind: 'file' | 'folder'; name: string; files: Picked[] }

/**
 * Groups picked files into what becomes one Transfer each: a top-level folder is one Transfer,
 * every loose file is another.
 */
export function groupPicked(picked: Picked[]): Selection[] {
  const folders = new Map<string, Picked[]>()
  const loose: Selection[] = []
  for (const item of picked) {
    const slash = item.path.indexOf('/')
    if (slash === -1) {
      loose.push({ kind: 'file', name: item.path, files: [{ file: item.file, path: item.path }] })
      continue
    }
    const folder = item.path.slice(0, slash)
    const list = folders.get(folder) ?? []
    list.push({ file: item.file, path: item.path.slice(slash + 1) })
    folders.set(folder, list)
  }
  const grouped = [...folders].map(([name, files]): Selection => ({ kind: 'folder', name, files }))
  return [...grouped, ...loose]
}

/** From an <input type="file"> (with or without webkitdirectory). */
export const pickedFromInput = (files: FileList): Picked[] =>
  Array.from(files, (file) => ({ file, path: file.webkitRelativePath || file.name }))

/** From a drop event, walking dropped folders. Must be called before the event handler returns. */
export function pickedFromDrop(transfer: DataTransfer): Promise<Picked[]> {
  const entries = Array.from(transfer.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry())
    .filter((entry): entry is FileSystemEntry => entry !== null)
  if (entries.length === 0) {
    return Promise.resolve(pickedFromInput(transfer.files))
  }
  return Promise.all(entries.map((entry) => walk(entry, ''))).then((lists) => lists.flat())
}

async function walk(entry: FileSystemEntry, prefix: string): Promise<Picked[]> {
  const path = prefix + entry.name
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    )
    return [{ file, path }]
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const children: FileSystemEntry[] = []
  // readEntries returns at most ~100 entries per call.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    )
    if (batch.length === 0) break
    children.push(...batch)
  }
  const lists = await Promise.all(children.map((child) => walk(child, `${path}/`)))
  return lists.flat()
}
