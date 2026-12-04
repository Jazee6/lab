import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/local-llm/entry'
import { LocalLlmPage } from '@/entries/local-llm/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/local-llm')({
  staticData: { wide: true },
  head: () => entryHead(entry, getLocale()),
  component: LocalLlmPage,
})
