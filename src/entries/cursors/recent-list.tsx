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

import { forgetCanvas, useRecentCanvases } from './recent-canvases'

const formatTime = (at: number) =>
  new Date(at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })

/** Other Canvases this device has opened; the current one is left out. */
export function RecentList({
  current,
  onOpen,
}: {
  current?: string
  onOpen: (canvasKey: string) => void
}) {
  const canvases = useRecentCanvases().filter((c) => c.key !== current)
  if (canvases.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted-foreground text-sm">{m.cursors__recent_title()}</h2>
      <ItemGroup className="gap-2">
        {canvases.map((canvas) => (
          <Item key={canvas.key} variant="outline" size="sm">
            <ItemContent className="min-w-0">
              <ItemTitle>
                <button
                  type="button"
                  className="cursor-pointer text-left hover:underline"
                  onClick={() => onOpen(canvas.key)}
                >
                  {m.cursors__recent_canvas({ id: canvas.key.slice(0, 4) })}
                </button>
              </ItemTitle>
              <ItemDescription className="tabular-nums">
                {formatTime(canvas.openedAt)}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={m.cursors__recent_forget()}
                onClick={() => forgetCanvas(canvas.key)}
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
