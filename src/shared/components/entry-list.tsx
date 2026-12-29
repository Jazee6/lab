import { Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { entryIcons } from '@/shared/registry/icons'
import type { EntryListItem } from '@/shared/registry/listing'
import { Badge } from '@/shared/ui/badge'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemHeader,
  ItemMedia,
  ItemTitle,
} from '@/shared/ui/item'

export function EntryList({ title, entries }: { title: string; entries: EntryListItem[] }) {
  const locale = getLocale()
  if (entries.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground text-sm font-medium">{title}</h2>
      <div role="list" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((entry) => {
          const Icon = entryIcons[entry.icon]
          return (
            <Item
              key={entry.slug}
              role="listitem"
              variant="outline"
              orientation="vertical"
              render={<Link to={entry.path} />}
            >
              <ItemHeader>
                <ItemMedia variant="icon">
                  <Icon className="size-5" />
                </ItemMedia>
                {entry.private && <Badge variant="secondary">{m.home_private()}</Badge>}
              </ItemHeader>
              <ItemContent>
                <ItemTitle>{entry.title[locale]}</ItemTitle>
                <ItemDescription>{entry.summary[locale]}</ItemDescription>
              </ItemContent>
            </Item>
          )
        })}
      </div>
    </section>
  )
}
