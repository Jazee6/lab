import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/hello/entry'
import { HelloPage } from '@/entries/hello/page'
import { getLocale } from '@/paraglide/runtime.js'

export const Route = createFileRoute('/hello')({
  head: () => ({ meta: [{ title: `${entry.title[getLocale()]} · Lab` }] }),
  component: HelloPage,
})
