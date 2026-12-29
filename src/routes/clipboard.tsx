import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/clipboard/entry'
import { ClipboardPage } from '@/entries/clipboard/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/clipboard')({
  head: () => entryHead(entry, getLocale()),
  component: ClipboardPage,
})
