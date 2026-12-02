import * as Moq from '@moq/net'
import { ClientOnly, useLocation, useNavigate } from '@tanstack/react-router'
import { SettingsIcon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty'
import { Skeleton } from '@/shared/ui/skeleton'

import { CanvasView } from './canvas-view'
import { isCanvasKey, newCanvasKey } from './crypto'
import entry from './entry'
import { getRelayUrl } from './functions'
import { Landing } from './landing'
import { readRecent, rememberCanvas } from './recent-canvases'

export function CursorsPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <h1 className="font-heading text-2xl font-semibold">{entry.title[getLocale()]}</h1>
      {/* The Canvas Key is in the URL fragment, which only the browser can see. */}
      <ClientOnly fallback={<Skeleton className="h-64 w-full" />}>
        <Gate />
      </ClientOnly>
    </div>
  )
}

/** Relay URL as fetched: undefined while loading, null when unconfigured, Error when it failed. */
type Relay = string | null | undefined | Error

function Gate() {
  // Cloudflare's relay only speaks WebTransport, which @moq/net disables on WebKit for now.
  const supported = Moq.Connection.isWebTransportSupported()
  const [relayUrl, setRelayUrl] = useState<Relay>(undefined)

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    getRelayUrl().then(
      (url) => !cancelled && setRelayUrl(url),
      (error: unknown) => !cancelled && setRelayUrl(error instanceof Error ? error : new Error()),
    )
    return () => {
      cancelled = true
    }
  }, [supported])

  if (!supported) {
    return (
      <Notice
        icon={<TriangleAlertIcon />}
        title={m.cursors__unsupported_title()}
        description={m.cursors__unsupported_description()}
      />
    )
  }
  if (relayUrl === undefined) return <Skeleton className="h-64 w-full" />
  if (relayUrl instanceof Error) {
    return (
      <Notice
        icon={<TriangleAlertIcon />}
        title={m.cursors__relay_error_title()}
        description={m.cursors__relay_error_description()}
      />
    )
  }
  if (relayUrl === null) {
    return (
      <Notice
        icon={<SettingsIcon />}
        title={m.cursors__unconfigured_title()}
        description={m.cursors__unconfigured_description()}
      />
    )
  }
  return <Canvases relayUrl={relayUrl} />
}

function Notice(props: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">{props.icon}</EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        <EmptyDescription>{props.description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

function Canvases({ relayUrl }: { relayUrl: string }) {
  const hash = useLocation({ select: (l) => l.hash })
  const navigate = useNavigate()
  const canvasKey = isCanvasKey(hash) ? hash : null

  const open = (key: string) => void navigate({ to: '.', hash: key })

  useEffect(() => {
    if (hash !== '') return
    // Revisiting the page reopens the Canvas this device used last.
    const last = readRecent()[0]
    if (last) void navigate({ to: '.', hash: last.key, replace: true })
  }, [hash, navigate])

  useEffect(() => {
    if (canvasKey) rememberCanvas(canvasKey)
  }, [canvasKey])

  return canvasKey ? (
    <CanvasView
      key={canvasKey}
      canvasKey={canvasKey}
      relayUrl={relayUrl}
      onOpen={open}
      onNewCanvas={() => open(newCanvasKey())}
    />
  ) : (
    <Landing onOpen={open} onNewCanvas={() => open(newCanvasKey())} />
  )
}
