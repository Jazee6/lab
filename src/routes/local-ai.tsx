import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/local-ai/entry'
import { LocalAiPage } from '@/entries/local-ai/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/local-ai')({
  staticData: { wide: true },
  head: () => entryHead(entry, getLocale()),
  component: LocalAiPage,
})
