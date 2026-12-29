import { createFileRoute, Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { HomeEntries } from '@/shared/home/home'
import { cn } from '@/shared/lib/utils'
import { getHomeEntries } from '@/shared/registry/functions'
import { homeHead } from '@/shared/seo/head'
import { buttonVariants } from '@/shared/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'

export const Route = createFileRoute('/')({
  loader: () => getHomeEntries(),
  head: ({ loaderData }) =>
    homeHead(
      getLocale(),
      { title: m.home_title(), description: m.site_description() },
      // Prerendered for anonymous visitors, so this is the public list; never advertise Private ones.
      (loaderData?.entries ?? []).filter((entry) => !entry.private),
    ),
  component: Home,
})

function Home() {
  const { isOwner, entries } = Route.useLoaderData()
  return (
    <div className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col px-4">
      {isOwner && (
        // Over the stage rather than above it, so the page still fits the screen.
        <Link
          to="/p"
          className={cn(buttonVariants({ variant: 'outline' }), 'absolute end-4 top-0 z-30')}
        >
          {m.owner_panel()}
        </Link>
      )}
      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{m.home_empty_title()}</EmptyTitle>
            <EmptyDescription>{m.home_empty_description()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <HomeEntries entries={entries} />
      )}
    </div>
  )
}
