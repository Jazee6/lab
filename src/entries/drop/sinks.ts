import type { Sink } from './engine'
import { safeName, safePath } from './paths'
import type { FileMeta } from './wire'

/**
 * Where an accepted Transfer is written: straight to disk where the File System Access API
 * exists (desktop Chromium), otherwise into memory, zipped for folders, for the user to save.
 */

type SaveFilePicker = (options: { suggestedName?: string }) => Promise<FileSystemFileHandle>
type DirectoryPicker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
type Pickers = { showSaveFilePicker?: SaveFilePicker; showDirectoryPicker?: DirectoryPicker }

const pickers = () => window as unknown as Pickers

export type Offer = { kind: 'file' | 'folder'; name: string; files: FileMeta[] }

export const savesToDisk = (kind: Offer['kind']) =>
  typeof window !== 'undefined' &&
  (kind === 'file' ? !!pickers().showSaveFilePicker : !!pickers().showDirectoryPicker)

/** Name a received Transfer is saved under when it comes from memory. */
export const downloadName = (offer: Pick<Offer, 'kind' | 'name'>) => {
  const name = safeName(offer.name) ?? 'download'
  return offer.kind === 'folder' ? `${name}.zip` : name
}

/**
 * Must be called synchronously from the accept click: the pickers need its user activation.
 * Rejects with an AbortError when the user dismisses the picker.
 */
export function openSink(offer: Offer): Promise<Sink> {
  const { showSaveFilePicker, showDirectoryPicker } = pickers()
  const name = safeName(offer.name) ?? 'download'
  if (offer.kind === 'file' && showSaveFilePicker) {
    return showSaveFilePicker.call(window, { suggestedName: name }).then(fileSink)
  }
  if (offer.kind === 'folder' && showDirectoryPicker) {
    return showDirectoryPicker
      .call(window, { mode: 'readwrite' })
      .then((root) => folderSink(root, name, offer.files))
  }
  return Promise.resolve(memorySink(offer))
}

async function fileSink(handle: FileSystemFileHandle): Promise<Sink> {
  const writable = await handle.createWritable()
  return {
    write: (_, data) => writable.write(data as Uint8Array<ArrayBuffer>),
    endFile: async () => {},
    finish: async () => {
      await writable.close()
      return null
    },
    // Discards the swap file: nothing half-written is left behind.
    abort: () => writable.abort(),
  }
}

async function exists(dir: FileSystemDirectoryHandle, name: string) {
  try {
    await dir.getDirectoryHandle(name)
    return true
  } catch {
    try {
      await dir.getFileHandle(name)
      return true
    } catch {
      return false
    }
  }
}

/** "name", or "name (2)" etc. when the chosen directory already has one. */
async function freeName(dir: FileSystemDirectoryHandle, name: string) {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${name} (${n})`
    if (!(await exists(dir, candidate))) return candidate
  }
}

async function folderSink(
  root: FileSystemDirectoryHandle,
  name: string,
  files: FileMeta[],
): Promise<Sink> {
  const folderName = await freeName(root, name)
  const folder = await root.getDirectoryHandle(folderName, { create: true })
  let open: { index: number; writable: FileSystemWritableFileStream } | null = null

  const openFile = async (index: number) => {
    const segments = safePath(files[index]?.path ?? '')
    const fileName = segments?.pop()
    if (!segments || !fileName) throw new Error('unsafe path')
    let dir = folder
    for (const segment of segments) dir = await dir.getDirectoryHandle(segment, { create: true })
    const handle = await dir.getFileHandle(fileName, { create: true })
    open = { index, writable: await handle.createWritable() }
    return open
  }

  return {
    write: async (index, data) => {
      const target = open?.index === index ? open : await openFile(index)
      await target.writable.write(data as Uint8Array<ArrayBuffer>)
    },
    endFile: async (index) => {
      const target = open?.index === index ? open : await openFile(index)
      open = null
      await target.writable.close()
    },
    finish: async () => null,
    abort: async () => {
      await open?.writable.abort().catch(() => {})
      open = null
      await root.removeEntry(folderName, { recursive: true }).catch(() => {})
    },
  }
}

/** Pending bytes are folded into a Blob every so often, which browsers may keep on disk. */
const FOLD_BYTES = 8 * 1024 * 1024

function memorySink(offer: Offer): Sink {
  const blobs: Blob[] = []
  let parts: BlobPart[] = []
  let pending: Uint8Array<ArrayBuffer>[] = []
  let pendingBytes = 0

  const fold = () => {
    if (pending.length === 0) return
    parts.push(new Blob(pending))
    pending = []
    pendingBytes = 0
  }

  return {
    write: async (_, data) => {
      // The view may share its buffer with the next message's processing; keep a copy.
      pending.push(data.slice())
      pendingBytes += data.length
      if (pendingBytes >= FOLD_BYTES) fold()
    },
    endFile: async (index) => {
      fold()
      blobs[index] = new Blob(parts, { type: offer.files[index]?.type ?? '' })
      parts = []
    },
    finish: async () => {
      if (offer.kind === 'file') return blobs[0] ?? new Blob()
      const { downloadZip } = await import('client-zip')
      const root = safeName(offer.name) ?? 'download'
      const entries = offer.files.map((f, i) => ({
        name: [root, ...(safePath(f.path) ?? [`file-${i}`])].join('/'),
        input: blobs[i] ?? new Blob(),
        lastModified: new Date(f.lastModified),
      }))
      return downloadZip(entries).blob()
    },
    abort: async () => {
      blobs.length = 0
      parts = []
      pending = []
    },
  }
}

/** Saves a Blob received into memory; must run from a click. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
