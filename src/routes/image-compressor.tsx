import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/image-compressor/entry'
import { ImageCompressorPage } from '@/entries/image-compressor/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/image-compressor')({
  head: () => entryHead(entry, getLocale()),
  component: ImageCompressorPage,
})
