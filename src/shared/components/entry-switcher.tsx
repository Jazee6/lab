import { Link, useLocation } from '@tanstack/react-router'
import { CheckIcon, ChevronsUpDownIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import type { EntryKind } from '@/shared/registry/define'
import { entryIcons } from '@/shared/registry/icons'
import type { EntryListItem } from '@/shared/registry/listing'
import { Button } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'

const GROUPS: { kind: EntryKind; label: () => string }[] = [
  { kind: 'tool', label: m.home_tools },
  { kind: 'experiment', label: m.home_experiments },
]

/** Jumps from one Entry straight to another; the homepage lists them all already. */
export function EntrySwitcher({ entries }: { entries: EntryListItem[] }) {
  const pathname = useLocation({ select: (location) => location.pathname })
  if (pathname === '/' || entries.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={m.switch_entry_label()} />}
      >
        <ChevronsUpDownIcon className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {GROUPS.map(({ kind, label }) => {
          const items = entries.filter((entry) => entry.kind === kind)
          if (items.length === 0) return null
          return (
            <DropdownMenuGroup key={kind}>
              <DropdownMenuLabel>{label()}</DropdownMenuLabel>
              {items.map((entry) => {
                const Icon = entryIcons[entry.icon]
                const current = entry.path === pathname
                return (
                  <DropdownMenuLinkItem
                    key={entry.slug}
                    closeOnClick
                    aria-current={current ? 'page' : undefined}
                    render={<Link to={entry.path} viewTransition />}
                  >
                    <Icon className="text-muted-foreground" />
                    {entry.title[getLocale()]}
                    {current && <CheckIcon className="ms-auto" />}
                  </DropdownMenuLinkItem>
                )
              })}
            </DropdownMenuGroup>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
