import { describe, expect, test } from 'bun:test'

import type { EntryMeta } from '@/shared/registry/define'

import { llmsTxt, robotsTxt, sitemapXml } from './files'

const base = {
  unlisted: false,
  private: false,
  icon: 'send' as const,
  title: { en: 'T', zh: '题' },
  summary: { en: 'S', zh: '述' },
  createdAt: '2026-12-01',
}
const entries: EntryMeta[] = [
  { ...base, slug: 'tool-a', kind: 'tool' },
  { ...base, slug: 'exp-b', kind: 'experiment' },
  { ...base, slug: 'hidden-c', kind: 'experiment', unlisted: true },
  { ...base, slug: 'secret-d', kind: 'tool', private: true },
]
const site = {
  en: { title: 'Lab', description: 'Desc' },
  zh: { title: 'Lab', description: '描述' },
}

describe('sitemapXml', () => {
  const xml = sitemapXml(entries)
  test('lists the homepage, Tools and Experiments in both languages', () => {
    for (const loc of ['/', '/zh', '/tool-a', '/zh/tool-a', '/exp-b', '/zh/exp-b']) {
      expect(xml).toContain(`<loc>https://lab.vuiki.com${loc}</loc>`)
    }
  })
  test('leaves out Unlisted and Private entries', () => {
    expect(xml).not.toContain('hidden-c')
    expect(xml).not.toContain('secret-d')
    expect(xml).not.toContain('/p/')
  })
})

describe('llmsTxt', () => {
  const txt = llmsTxt(entries, site)
  test('lists only public, listed Tools, in both languages', () => {
    expect(txt).toContain('(https://lab.vuiki.com/tool-a)')
    expect(txt).toContain('(https://lab.vuiki.com/zh/tool-a)')
    for (const slug of ['exp-b', 'hidden-c', 'secret-d']) expect(txt).not.toContain(slug)
  })
})

describe('robotsTxt', () => {
  const txt = robotsTxt()
  test('declares content signals, keeps /p out and points at the sitemap', () => {
    expect(txt).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=yes')
    expect(txt).toContain('Disallow: /p$')
    expect(txt).toContain('Disallow: /zh/p/')
    expect(txt).toContain('Sitemap: https://lab.vuiki.com/sitemap.xml')
  })
})
