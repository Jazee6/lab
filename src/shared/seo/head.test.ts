import { describe, expect, test } from 'bun:test'

import type { EntryMeta } from '@/shared/registry/define'

import { entryHead, homeHead, jsonLd } from './head'

const entry: EntryMeta = {
  slug: 'qr-code',
  kind: 'tool',
  icon: 'qr-code',
  private: false,
  unlisted: false,
  title: { en: 'QR Code', zh: '二维码' },
  summary: { en: 'Short summary.', zh: '简短介绍。' },
  createdAt: '2026-11-30',
}

const metaContent = (head: ReturnType<typeof entryHead>, key: string) =>
  head.meta.flatMap((m) =>
    ('name' in m && m.name === key) || ('property' in m && m.property === key) ? [m.content] : [],
  )

describe('entryHead', () => {
  test('falls back to title and summary without seo overrides', () => {
    const head = entryHead(entry, 'en')
    expect(head.meta[0]).toEqual({ title: 'QR Code · Lab' })
    expect(metaContent(head, 'description')).toEqual(['Short summary.'])
  })

  test('prefers seo overrides', () => {
    const head = entryHead(
      {
        ...entry,
        seo: { title: { en: 'Long', zh: '长' }, description: { en: 'Desc', zh: '描述' } },
      },
      'zh',
    )
    expect(head.meta[0]).toEqual({ title: '长 · Lab' })
    expect(metaContent(head, 'description')).toEqual(['描述'])
  })

  test('canonical points at the page itself, with hreflang for both languages and x-default', () => {
    expect(entryHead(entry, 'zh').links).toEqual([
      { rel: 'canonical', href: 'https://lab.vuiki.com/zh/qr-code' },
      { rel: 'alternate', hrefLang: 'en', href: 'https://lab.vuiki.com/qr-code' },
      { rel: 'alternate', hrefLang: 'zh-Hans', href: 'https://lab.vuiki.com/zh/qr-code' },
      { rel: 'alternate', hrefLang: 'x-default', href: 'https://lab.vuiki.com/qr-code' },
    ])
    expect(metaContent(entryHead(entry, 'zh'), 'og:image')).toEqual([
      'https://lab.vuiki.com/og/qr-code.zh.png',
    ])
  })

  test('describes the page as a WebApplication', () => {
    const [script] = entryHead(entry, 'en').scripts ?? []
    expect(JSON.parse(script!.children)).toMatchObject({
      '@type': 'WebApplication',
      name: 'QR Code',
      url: 'https://lab.vuiki.com/qr-code',
      inLanguage: 'en',
    })
  })

  test.each([
    ['Unlisted', { unlisted: true }],
    ['Private', { private: true }],
  ])('%s entries are noindex and advertise nothing', (_, flags) => {
    const head = entryHead({ ...entry, kind: 'experiment', ...flags }, 'en')
    expect(metaContent(head, 'robots')).toEqual(['noindex'])
    expect(head.links).toBeUndefined()
    expect(head.scripts).toBeUndefined()
  })
})

describe('homeHead', () => {
  test('lists entries in an ItemList with localized URLs', () => {
    const head = homeHead('zh', { title: 'Lab', description: 'd' }, [
      { path: '/qr-code', title: entry.title },
    ])
    expect(head.links?.[0]).toEqual({ rel: 'canonical', href: 'https://lab.vuiki.com/zh' })
    const list = JSON.parse(head.scripts![1]!.children)
    expect(list.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: '二维码', url: 'https://lab.vuiki.com/zh/qr-code' },
    ])
  })
})

test('jsonLd cannot close its script element', () => {
  const { children } = jsonLd({ name: '</script><script>alert(1)</script>' })
  expect(children).not.toContain('<')
  expect(JSON.parse(children).name).toBe('</script><script>alert(1)</script>')
})
