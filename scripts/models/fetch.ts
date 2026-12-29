/**
 * Writes the model files the site hosts itself (src/entries/local-ai/hosted.ts) into
 * .generated/public. Each is downloaded once from its pinned revision into a local cache and checked
 * against its hash, so a changed upstream file fails the build instead of reaching users. Run by the
 * lab:seo-assets plugin in vite.config.ts, after the SEO files (which clear the directory).
 */
import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

import { HOSTED } from '@/entries/local-ai/hosted'

const ROOT = path.resolve(import.meta.dir, '../..')
const OUT = path.join(ROOT, '.generated/public')
const CACHE = path.join(ROOT, 'node_modules/.cache/lab-models')

const sha256 = (bytes: ArrayBuffer) => new Bun.CryptoHasher('sha256').update(bytes).digest('hex')

for (const file of Object.values(HOSTED)) {
  const cached = path.join(CACHE, file.sha256)
  const local = Bun.file(cached)
  if (!(await local.exists()) || sha256(await local.arrayBuffer()) !== file.sha256) {
    const response = await fetch(file.source)
    if (!response.ok) throw new Error(`${file.source}: HTTP ${response.status}`)
    const bytes = await response.arrayBuffer()
    const hash = sha256(bytes)
    if (hash !== file.sha256)
      throw new Error(`${file.source}: sha256 ${hash}, expected ${file.sha256}`)
    await mkdir(CACHE, { recursive: true })
    await Bun.write(cached, bytes)
  }
  const target = path.join(OUT, file.path)
  await mkdir(path.dirname(target), { recursive: true })
  await copyFile(cached, target)
}
