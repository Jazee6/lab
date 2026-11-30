import { createFileRoute, Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { EntryList } from '@/shared/components/entry-list'
import { getHomeEntries } from '@/shared/registry/functions'
import { Button } from '@/shared/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'

export const Route = createFileRoute('/')({
  loader: () => getHomeEntries(),
  component: Home,
})

function Home() {
  const { isOwner, entries } = Route.useLoaderData()
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-8">
      {isOwner && (
        <Button variant="outline" className="self-end" render={<Link to="/p" />}>
          {m.owner_panel()}
        </Button>
      )}
      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{m.home_empty_title()}</EmptyTitle>
            <EmptyDescription>{m.home_empty_description()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <EntryList title={m.home_tools()} entries={entries.filter((e) => e.kind === 'tool')} />
          <EntryList
            title={m.home_experiments()}
            entries={entries.filter((e) => e.kind === 'experiment')}
          />
        </>
      )}
    </div>
  )
}
