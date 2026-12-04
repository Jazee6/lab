import { createFileRoute } from '@tanstack/react-router'

import {
  type Capability,
  DEFAULT_CAPABILITY,
  parseCapability,
} from '@/entries/built-in-ai/capabilities'
import entry from '@/entries/built-in-ai/entry'
import { BuiltInAiPage } from '@/entries/built-in-ai/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/built-in-ai')({
  validateSearch: (search: Record<string, unknown>): { capability?: Capability } => {
    const capability = parseCapability(search.capability)
    return capability && capability !== DEFAULT_CAPABILITY ? { capability } : {}
  },
  staticData: { wide: true },
  head: () => entryHead(entry, getLocale()),
  component: BuiltInAiRoute,
})

function BuiltInAiRoute() {
  const { capability } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <BuiltInAiPage
      capability={capability ?? DEFAULT_CAPABILITY}
      onCapabilityChange={(next) =>
        void navigate({
          search: next === DEFAULT_CAPABILITY ? {} : { capability: next },
          replace: true,
        })
      }
    />
  )
}
