/**
 * Writes the site's crawler-facing files into .generated/public, which Vite serves in dev and copies
 * into the build: robots.txt, sitemap.xml, llms.txt, social cards (og/<slug|home>.<locale>.png),
 * icons and the web manifest. Run by the lab:seo-assets plugin in vite.config.ts; runs on Bun, which
 * resolves the @/ alias and the entries' TypeScript directly.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { Glob } from 'bun'
import { render } from 'takumi-js'

import { type EntryMeta, entryPath } from '@/shared/registry/define'
import { llmsTxt, robotsTxt, sitemapXml } from '@/shared/seo/files'
import { isIndexable } from '@/shared/seo/head'
import { type Locale, LOCALES, localizedPath, SITE_NAME, SITE_URL } from '@/shared/seo/site'

import { Card, COLORS, Mark } from './card'
import { faviconSvg } from './mark'

const ROOT = path.resolve(import.meta.dir, '../..')
const OUT = path.join(ROOT, '.generated/public')
const FONTS = path.join(import.meta.dir, 'fonts')

const entries: EntryMeta[] = []
for await (const file of new Glob('src/entries/*/entry.ts').scan(ROOT)) {
  entries.push((await import(path.join(ROOT, file))).default)
}

const messages = Object.fromEntries(
  await Promise.all(
    LOCALES.map(async (l) => [
      l,
      JSON.parse(await readFile(path.join(ROOT, `messages/${l}.json`), 'utf8')),
    ]),
  ),
) as Record<Locale, Record<string, string>>
const site = Object.fromEntries(
  LOCALES.map((l) => [
    l,
    { title: messages[l].home_title!, description: messages[l].site_description! },
  ]),
) as Record<Locale, { title: string; description: string }>

const fonts = [
  {
    name: 'Noto Sans SC',
    weight: 400,
    data: await readFile(path.join(FONTS, 'NotoSansSC-Regular.woff2')),
  },
  {
    name: 'Noto Sans SC',
    weight: 700,
    data: await readFile(path.join(FONTS, 'NotoSansSC-Bold.woff2')),
  },
]
const subset = new Set(await readFile(path.join(FONTS, 'chars.txt'), 'utf8'))

/** Latin comes from Takumi's built-in Geist; anything else must be in the committed subset. */
function assertCovered(text: string) {
  const missing = [...new Set(text)].filter((c) => c.codePointAt(0)! > 0x7f && !subset.has(c))
  if (missing.length > 0) {
    throw new Error(
      `Social card text needs characters missing from scripts/seo/fonts/chars.txt: ${missing.join(' ')} (in "${text}"). See scripts/seo/fonts/README.md.`,
    )
  }
}

async function card(file: string, text: { title: string; summary: string; address: string }) {
  for (const value of Object.values(text)) assertCovered(value)
  await writeFile(
    path.join(OUT, file),
    await render(Card(text), { width: 1200, height: 630, fonts }),
  )
}

const icon = (size: number) =>
  render(Mark({ size, background: COLORS.background, foreground: COLORS.foreground, radius: 0 }), {
    width: size,
    height: size,
  })

const address = (p: string) => `${new URL(SITE_URL).host}${p === '/' ? '' : p}`

await rm(OUT, { recursive: true, force: true })
await mkdir(path.join(OUT, 'og'), { recursive: true })

const pages = entries.filter(isIndexable)
await Promise.all([
  writeFile(path.join(OUT, 'robots.txt'), robotsTxt()),
  writeFile(path.join(OUT, 'sitemap.xml'), sitemapXml(entries)),
  writeFile(path.join(OUT, 'llms.txt'), llmsTxt(entries, site)),
  writeFile(
    path.join(OUT, '_headers'),
    ['/llms.txt', '  Content-Type: text/plain; charset=utf-8', ''].join('\n'),
  ),
  ...LOCALES.flatMap((locale) => [
    card(`og/home.${locale}.png`, {
      title: SITE_NAME,
      summary: site[locale].description,
      address: address(localizedPath('/', locale)),
    }),
    ...pages.map((entry) =>
      card(`og/${entry.slug}.${locale}.png`, {
        title: entry.title[locale],
        summary: entry.summary[locale],
        address: address(localizedPath(entryPath(entry), locale)),
      }),
    ),
  ]),
  writeFile(path.join(OUT, 'favicon.svg'), faviconSvg(COLORS.foreground, COLORS.background)),
  ...[
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
  ].map(async ([file, size]) =>
    writeFile(path.join(OUT, file as string), await icon(size as number)),
  ),
  writeFile(
    path.join(OUT, 'manifest.webmanifest'),
    JSON.stringify(
      {
        name: site.en.title,
        short_name: SITE_NAME,
        description: site.en.description,
        start_url: '/',
        display: 'browser',
        background_color: COLORS.background,
        theme_color: COLORS.background,
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      null,
      2,
    ),
  ),
])
