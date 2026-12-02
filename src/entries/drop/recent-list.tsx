import { XIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Button } from '@/shared/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/shared/ui/item'

import { forgetSession, useRecentSessions } from './recent-sessions'

const formatTime = (at: number) =>
  new Date(at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })

/** Other Sessions this device has opened; the current one is left out. */
export function RecentList({
  current,
  onOpen,
}: {
  current?: string
  onOpen: (sessionKey: string) => void
}) {
  const sessions = useRecentSessions().filter((s) => s.key !== current)
  if (sessions.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted-foreground text-sm">{m.drop__recent_title()}</h2>
      <ItemGroup className="gap-2">
        {sessions.map((session) => (
          <Item key={session.key} variant="outline" size="sm">
            <ItemContent className="min-w-0">
              <ItemTitle>
                <button
                  type="button"
                  className="cursor-pointer text-left hover:underline"
                  onClick={() => onOpen(session.key)}
                >
                  {m.drop__recent_session({ id: session.key.slice(0, 4) })}
                </button>
              </ItemTitle>
              <ItemDescription className="tabular-nums">
                {formatTime(session.openedAt)}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={m.drop__recent_forget()}
                onClick={() => forgetSession(session.key)}
              >
                <XIcon />
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
    </section>
  )
}
