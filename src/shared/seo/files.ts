import { type EntryMeta, entryPath } from '@/shared/registry/define'

import { entryDescription, isIndexable } from './head'
import { absoluteUrl, LANGUAGE_TAG, type Locale, LOCALES, localizedPath, SITE_NAME } from './site'

/** Crawlers that answer questions with AI, named so the intent to let them in is explicit. */
export const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
]

export function robotsTxt(): string {
  return [
    '# Content signals: https://contentsignals.org/',
    'User-agent: *',
    ...AI_CRAWLERS.map((bot) => `User-agent: ${bot}`),
    'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    'Allow: /',
    // Private entries live behind Cloudflare Access; "$" keeps slugs like /pdf crawlable.
    ...['/p', '/zh/p'].flatMap((p) => [`Disallow: ${p}$`, `Disallow: ${p}/`]),
    '',
    `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
    '',
  ].join('\n')
}

const escapeXml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

/** Homepage plus every indexable Entry, each in both languages with hreflang alternates. */
export function sitemapXml(entries: EntryMeta[]): string {
  const paths = ['/', ...entries.filter(isIndexable).map(entryPath)]
  const urls = paths.flatMap((path) =>
    LOCALES.map((locale) => {
      const alternates = [
        ...LOCALES.map((l) => [LANGUAGE_TAG[l], localizedPath(path, l)] as const),
        ['x-default', path] as const,
      ].map(
        ([lang, href]) =>
          `    <xhtml:link rel="alternate" hreflang="${lang}" href="${escapeXml(absoluteUrl(href))}"/>`,
      )
      return [
        '  <url>',
        `    <loc>${escapeXml(absoluteUrl(localizedPath(path, locale)))}</loc>`,
        ...alternates,
        '  </url>',
      ].join('\n')
    }),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

type SiteText = Record<Locale, { title: string; description: string }>

/**
 * llms.txt (https://llmstxt.org): a map of the site for AI assistants. Only Tools are listed,
 * since an Experiment may disappear and an answer citing it would go stale.
 */
export function llmsTxt(entries: EntryMeta[], site: SiteText): string {
  const tools = entries
    .filter((e) => e.kind === 'tool' && isIndexable(e))
    .toSorted((a, b) => a.slug.localeCompare(b.slug))
  const section = (locale: Locale, heading: string) => [
    `## ${heading}`,
    '',
    ...tools.map(
      (e) =>
        `- [${e.title[locale]}](${absoluteUrl(localizedPath(entryPath(e), locale))}): ${entryDescription(e, locale)}`,
    ),
    '',
  ]
  return [
    `# ${SITE_NAME}`,
    '',
    `> ${site.en.description}`,
    '',
    'Every tool runs in the browser and needs no account. Each page is available in English and in Simplified Chinese (under /zh).',
    '',
    ...section('en', 'Tools'),
    ...section('zh', '工具（简体中文）'),
  ].join('\n')
}
