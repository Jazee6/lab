import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/drop/entry'
import { DropPage } from '@/entries/drop/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/drop')({
  head: () => entryHead(entry, getLocale()),
  component: DropPage,
})
