import { LinkIcon, PlusIcon, WifiOffIcon, ZapOffIcon } from 'lucide-react'
import { encodeQR } from 'qr'
import { useMemo } from 'react'

import { m } from '@/paraglide/messages.js'
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/shared/ui/item'
import { Skeleton } from '@/shared/ui/skeleton'
import { toast } from '@/shared/ui/toast'

import { colorVar, displayName } from './identity'
import { RecentList } from './recent-list'
import { Stage } from './stage'
import { type CanvasStatus, type RosterEntry, useCanvas } from './use-canvas'

const statusLabel: Record<CanvasStatus, () => string> = {
  connecting: m.cursors__status_connecting,
  connected: m.cursors__status_connected,
  disconnected: m.cursors__status_disconnected,
  failed: m.cursors__status_failed,
}

export function CanvasView({
  canvasKey,
  relayUrl,
  onOpen,
  onNewCanvas,
}: {
  canvasKey: string
  relayUrl: string
  onOpen: (canvasKey: string) => void
  onNewCanvas: () => void
}) {
  const canvas = useCanvas(canvasKey, relayUrl)
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex flex-col gap-4">
        {canvas.status === 'failed' && (
          <Alert variant="destructive">
            <ZapOffIcon />
            <AlertTitle>{m.cursors__failed_title()}</AlertTitle>
            <AlertDescription>{m.cursors__failed_description()}</AlertDescription>
          </Alert>
        )}
        {canvas.status === 'disconnected' && (
          <Alert>
            <WifiOffIcon />
            <AlertTitle>{m.cursors__reconnecting_title()}</AlertTitle>
            <AlertDescription>{m.cursors__reconnecting_description()}</AlertDescription>
          </Alert>
        )}
        {canvas.ready ? (
          <Stage self={canvas.self} peersRef={canvas.peersRef} onMove={canvas.move} />
        ) : (
          <Skeleton className="aspect-[4/3] w-full rounded-xl" />
        )}
      </div>
      <aside className="flex flex-col gap-6 md:sticky md:top-8 md:self-start">
        <Badge variant={canvas.status === 'connected' ? 'secondary' : 'outline'}>
          {statusLabel[canvas.status]()}
        </Badge>
        <Roster self={canvas.self} roster={canvas.roster} />
        <SharePanel onNewCanvas={onNewCanvas} />
        <RecentList current={canvasKey} onOpen={onOpen} />
      </aside>
    </div>
  )
}

function Swatch({ color }: { color: number }) {
  return (
    <span
      className="size-3 rounded-full"
      style={{ backgroundColor: `var(${colorVar(color)})` }}
      aria-hidden
    />
  )
}

function Roster({
  self,
  roster,
}: {
  self: { color: number; animal: number }
  roster: RosterEntry[]
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted-foreground text-sm tabular-nums">
        {m.cursors__participants({ count: roster.length + 1 })}
      </h2>
      <ItemGroup className="gap-2">
        <Item variant="outline" size="sm">
          <ItemMedia>
            <Swatch color={self.color} />
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle>{displayName(self.color, self.animal)}</ItemTitle>
            <ItemDescription>{m.cursors__you()}</ItemDescription>
          </ItemContent>
        </Item>
        {roster.map((peer) => (
          <Item key={peer.id} variant="outline" size="sm">
            <ItemMedia>
              <Swatch color={peer.color} />
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{displayName(peer.color, peer.animal)}</ItemTitle>
              <ItemDescription className="tabular-nums">
                {m.cursors__peer_stats({
                  rate: peer.rate,
                  first: peer.firstFrameMs ?? 0,
                  group: peer.group,
                })}
              </ItemDescription>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </section>
  )
}

async function copyLink(link: string) {
  try {
    await navigator.clipboard.writeText(link)
    toast.add({ title: m.cursors__link_copied(), type: 'success' })
  } catch {
    toast.add({ title: m.cursors__copy_failed(), type: 'error' })
  }
}

function SharePanel({ onNewCanvas }: { onNewCanvas: () => void }) {
  const link = typeof location === 'undefined' ? '' : location.href
  const qr = useMemo(
    () =>
      link === ''
        ? ''
        : `data:image/svg+xml;utf8,${encodeURIComponent(encodeQR(link, 'svg', { border: 2 }))}`,
    [link],
  )
  return (
    <div className="flex flex-col gap-4">
      {/* Scanners need dark modules on a light background in either theme. */}
      <img
        src={qr}
        alt={m.cursors__qr_label()}
        className="mx-auto aspect-square w-full max-w-48 rounded-xl border bg-white md:max-w-none"
      />
      <Button variant="outline" onClick={() => void copyLink(link)}>
        <LinkIcon data-icon="inline-start" />
        {m.cursors__copy_link()}
      </Button>
      <Button variant="ghost" onClick={onNewCanvas}>
        <PlusIcon data-icon="inline-start" />
        {m.cursors__new_canvas()}
      </Button>
    </div>
  )
}
