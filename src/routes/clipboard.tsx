import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/clipboard/entry'
import { ClipboardPage } from '@/entries/clipboard/page'
import { getLocale } from '@/paraglide/runtime.js'

export const Route = createFileRoute('/clipboard')({
  head: () => ({ meta: [{ title: `${entry.title[getLocale()]} · Lab` }] }),
  component: ClipboardPage,
})
