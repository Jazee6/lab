import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/cursors/entry'
import { CursorsPage } from '@/entries/cursors/page'
import { getLocale } from '@/paraglide/runtime.js'

export const Route = createFileRoute('/cursors')({
  head: () => ({ meta: [{ title: `${entry.title[getLocale()]} · Lab` }] }),
  component: CursorsPage,
})
