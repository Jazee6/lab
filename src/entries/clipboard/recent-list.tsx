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

import { forgetBoard, useRecentBoards } from './recent-boards'

const formatTime = (at: number) =>
  new Date(at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })

/** Other Boards this device has opened; the current one is left out. */
export function RecentList({
  current,
  onOpen,
}: {
  current?: string
  onOpen: (boardKey: string) => void
}) {
  const boards = useRecentBoards().filter((b) => b.key !== current)
  if (boards.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted-foreground text-sm">{m.clipboard__recent_title()}</h2>
      <ItemGroup className="gap-2">
        {boards.map((board) => (
          <Item key={board.key} variant="outline" size="sm">
            <ItemContent className="min-w-0">
              <ItemTitle>
                <button
                  type="button"
                  className="cursor-pointer text-left hover:underline"
                  onClick={() => onOpen(board.key)}
                >
                  {m.clipboard__recent_board({ id: board.key.slice(0, 4) })}
                </button>
              </ItemTitle>
              <ItemDescription className="tabular-nums">
                {formatTime(board.openedAt)}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={m.clipboard__recent_forget()}
                onClick={() => forgetBoard(board.key)}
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
