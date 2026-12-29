import { createFileRoute } from '@tanstack/react-router'

import { parseSeed } from '@/entries/canyon-glider/days'
import entry from '@/entries/canyon-glider/entry'
import { CanyonGliderPage } from '@/entries/canyon-glider/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/canyon-glider')({
  validateSearch: (search: Record<string, unknown>): { seed?: string } => {
    const seed = parseSeed(search.seed)
    return seed ? { seed } : {}
  },
  head: () => entryHead(entry, getLocale()),
  component: CanyonGliderRoute,
})

function CanyonGliderRoute() {
  const { seed } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <CanyonGliderPage
      seed={seed}
      onSeedChange={(next) =>
        void navigate({ search: next ? { seed: next } : {}, replace: true, resetScroll: false })
      }
    />
  )
}
