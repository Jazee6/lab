import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/drop/entry'
import { DropPage } from '@/entries/drop/page'
import { getLocale } from '@/paraglide/runtime.js'

export const Route = createFileRoute('/drop')({
  head: () => ({ meta: [{ title: `${entry.title[getLocale()]} · Lab` }] }),
  component: DropPage,
})
