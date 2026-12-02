import { createFileRoute } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { requireOwner } from '@/shared/auth/require-owner'
import { EntryList } from '@/shared/components/entry-list'
import { getPrivateEntries } from '@/shared/registry/functions'
import { NOINDEX } from '@/shared/seo/head'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'

export const Route = createFileRoute('/p/')({
  beforeLoad: requireOwner,
  loader: () => getPrivateEntries(),
  // No loaderData means requireOwner threw notFound; keep the default title so the 404 doesn't hint at the panel.
  head: ({ loaderData }) =>
    loaderData ? { meta: [{ title: `${m.owner_panel()} · ${m.site_title()}` }, NOINDEX] } : {},
  component: OwnerPanel,
})

function OwnerPanel() {
  const entries = Route.useLoaderData()
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8">
      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{m.owner_empty_title()}</EmptyTitle>
            <EmptyDescription>{m.owner_empty_description()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <EntryList title={m.owner_panel_description()} entries={entries} />
      )}
    </div>
  )
}
