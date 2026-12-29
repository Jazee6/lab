import { type EntryMeta, entryPath, type Localized } from '@/shared/registry/define'

import {
  absoluteUrl,
  LANGUAGE_TAG,
  type Locale,
  LOCALES,
  localizedPath,
  OG_LOCALE,
  ogImageUrl,
  SITE_NAME,
} from './site'

type Meta =
  { title: string } | { name: string; content: string } | { property: string; content: string }
type Link = { rel: string; href: string; hrefLang?: string }
type Script = { type: string; children: string }
export type Head = { meta: Meta[]; links?: Link[]; scripts?: Script[] }

export const NOINDEX: Meta = { name: 'robots', content: 'noindex' }

/** Searchable pages: public and listed. Unlisted and Private pages stay out of every index. */
export function isIndexable(entry: Pick<EntryMeta, 'private' | 'unlisted'>): boolean {
  return !entry.private && !entry.unlisted
}

export function entryTitle(entry: Pick<EntryMeta, 'title' | 'seo'>, locale: Locale): string {
  return `${(entry.seo?.title ?? entry.title)[locale]} · ${SITE_NAME}`
}

export function entryDescription(
  entry: Pick<EntryMeta, 'summary' | 'seo'>,
  locale: Locale,
): string {
  return (entry.seo?.description ?? entry.summary)[locale]
}

/** `<` would let a string close the script element early; JSON allows escaping it. */
export function jsonLd(data: object): Script {
  return { type: 'application/ld+json', children: JSON.stringify(data).replaceAll('<', '\\u003c') }
}

type Page = {
  /** Unlocalized path, e.g. "/" or "/qr-code". */
  path: string
  locale: Locale
  title: string
  description: string
  image: string
  structuredData: object[]
}

/** Everything a public, indexable page puts in <head> beyond the root defaults. */
export function pageHead(page: Page): Head {
  const url = absoluteUrl(localizedPath(page.path, page.locale))
  return {
    meta: [
      { title: page.title },
      { name: 'description', content: page.description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: SITE_NAME },
      { property: 'og:url', content: url },
      { property: 'og:title', content: page.title },
      { property: 'og:description', content: page.description },
      { property: 'og:image', content: page.image },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:locale', content: OG_LOCALE[page.locale] },
      ...LOCALES.filter((l) => l !== page.locale).map((l) => ({
        property: 'og:locale:alternate',
        content: OG_LOCALE[l],
      })),
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [
      { rel: 'canonical', href: url },
      ...LOCALES.map((l) => ({
        rel: 'alternate',
        hrefLang: LANGUAGE_TAG[l],
        href: absoluteUrl(localizedPath(page.path, l)),
      })),
      { rel: 'alternate', hrefLang: 'x-default', href: absoluteUrl(page.path) },
    ],
    scripts: page.structuredData.map(jsonLd),
  }
}

const website = (locale: Locale) => ({
  '@type': 'WebSite',
  name: SITE_NAME,
  url: absoluteUrl(localizedPath('/', locale)),
})

export function entryHead(entry: EntryMeta, locale: Locale): Head {
  const title = entryTitle(entry, locale)
  if (!isIndexable(entry)) return { meta: [{ title }, NOINDEX] }
  const path = entryPath(entry)
  const description = entryDescription(entry, locale)
  const image = ogImageUrl(entry.slug, locale)
  return pageHead({
    path,
    locale,
    title,
    description,
    image,
    structuredData: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: entry.title[locale],
        description,
        url: absoluteUrl(localizedPath(path, locale)),
        image,
        inLanguage: LANGUAGE_TAG[locale],
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        datePublished: entry.createdAt,
        isPartOf: website(locale),
      },
    ],
  })
}

export function homeHead(
  locale: Locale,
  text: { title: string; description: string },
  entries: { path: string; title: Localized }[],
): Head {
  return pageHead({
    path: '/',
    locale,
    title: text.title,
    description: text.description,
    image: ogImageUrl('home', locale),
    structuredData: [
      { '@context': 'https://schema.org', ...website(locale), description: text.description },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: entries.map((entry, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: entry.title[locale],
          url: absoluteUrl(localizedPath(entry.path, locale)),
        })),
      },
    ],
  })
}
