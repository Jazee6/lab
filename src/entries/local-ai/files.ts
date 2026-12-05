/**
 * Downloads and caches the files of a FileBuild, for runtimes that don't fetch their own (ADR-0012).
 * transformers.js keeps its files in its own cache; these sit beside them in the Cache API.
 */
import type { FileBuild } from './models'

const CACHE = 'local-ai-files'

export async function filesCached(build: FileBuild): Promise<boolean> {
  const cache = await caches.open(CACHE)
  const hits = await Promise.all(Object.values(build.files).map((url) => cache.match(url)))
  return hits.every(Boolean)
}

/** Each file's bytes by role, downloading what isn't cached. Progress counts against `build.bytes`. */
export async function fetchFiles(
  build: FileBuild,
  onProgress: (loaded: number, total: number) => void,
): Promise<Record<string, ArrayBuffer>> {
  const cache = await caches.open(CACHE)
  const entries = Object.entries(build.files)
  const done = new Map<string, number>()
  const report = () => {
    let loaded = 0
    for (const n of done.values()) loaded += n
    onProgress(Math.min(loaded, build.bytes), build.bytes)
  }
  const buffers = await Promise.all(
    entries.map(async ([role, url]) => {
      const hit = await cache.match(url)
      if (hit) {
        const buffer = await hit.arrayBuffer()
        done.set(role, buffer.byteLength)
        report()
        return [role, buffer] as const
      }
      const response = await fetch(url)
      if (!response.ok || !response.body)
        throw new Error(`Download failed: ${response.status} ${url}`)
      const chunks: Uint8Array[] = []
      let received = 0
      const reader = response.body.getReader()
      for (;;) {
        const { done: end, value } = await reader.read()
        if (end) break
        chunks.push(value)
        received += value.byteLength
        done.set(role, received)
        report()
      }
      const blob = new Blob(chunks as BlobPart[])
      await cache.put(url, new Response(blob))
      return [role, await blob.arrayBuffer()] as const
    }),
  )
  return Object.fromEntries(buffers)
}

export async function removeFiles(build: FileBuild): Promise<void> {
  const cache = await caches.open(CACHE)
  await Promise.all(Object.values(build.files).map((url) => cache.delete(url)))
}
