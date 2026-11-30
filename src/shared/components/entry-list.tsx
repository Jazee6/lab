import { Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import type { EntryListItem } from '@/shared/registry/listing'
import { Badge } from '@/shared/ui/badge'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/shared/ui/item'

export function EntryList({ title, entries }: { title: string; entries: EntryListItem[] }) {
  const locale = getLocale()
  if (entries.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground px-4 text-sm font-medium">{title}</h2>
      <ItemGroup>
        {entries.map((entry) => (
          <Item key={entry.slug} render={<Link to={entry.path} />}>
            <ItemContent>
              <ItemTitle>{entry.title[locale]}</ItemTitle>
              <ItemDescription>{entry.summary[locale]}</ItemDescription>
            </ItemContent>
            {entry.private && (
              <ItemActions>
                <Badge variant="secondary">{m.home_private()}</Badge>
              </ItemActions>
            )}
          </Item>
        ))}
      </ItemGroup>
    </section>
  )
}
