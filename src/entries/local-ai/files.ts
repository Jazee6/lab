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

/**
 * Downloads what isn't cached, streaming each file into the cache rather than holding it, since a
 * Model's files can run to gigabytes. Progress counts against `build.bytes`.
 */
export async function downloadFiles(
  build: FileBuild,
  onProgress: (loaded: number, total: number) => void,
): Promise<void> {
  const cache = await caches.open(CACHE)
  const done = new Map<string, number>()
  const report = () => {
    let loaded = 0
    for (const n of done.values()) loaded += n
    onProgress(Math.min(loaded, build.bytes), build.bytes)
  }
  await Promise.all(
    Object.entries(build.files).map(async ([role, url]) => {
      const hit = await cache.match(url)
      if (hit) {
        done.set(role, Number(hit.headers.get('content-length') ?? 0))
        report()
        return
      }
      const response = await fetch(url)
      if (!response.ok || !response.body) {
        throw new Error(`Download failed: ${response.status} ${url}`)
      }
      let received = 0
      const counted = response.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            received += chunk.byteLength
            done.set(role, received)
            report()
            controller.enqueue(chunk)
          },
        }),
      )
      const headers = new Headers()
      const length = response.headers.get('content-length')
      if (length) headers.set('content-length', length)
      await cache.put(url, new Response(counted, { headers }))
    }),
  )
}

/** A cached file's bytes; it must have been downloaded. */
export async function readFile(url: string): Promise<ArrayBuffer> {
  const hit = await (await caches.open(CACHE)).match(url)
  if (!hit) throw new Error(`Not downloaded: ${url}`)
  return hit.arrayBuffer()
}

/** Each file's bytes by role, downloading what isn't cached. */
export async function fetchFiles(
  build: FileBuild,
  onProgress: (loaded: number, total: number) => void,
): Promise<Record<string, ArrayBuffer>> {
  await downloadFiles(build, onProgress)
  const entries = await Promise.all(
    Object.entries(build.files).map(async ([role, url]) => [role, await readFile(url)] as const),
  )
  return Object.fromEntries(entries)
}

export async function removeFiles(build: FileBuild): Promise<void> {
  const cache = await caches.open(CACHE)
  await Promise.all(Object.values(build.files).map((url) => cache.delete(url)))
}
