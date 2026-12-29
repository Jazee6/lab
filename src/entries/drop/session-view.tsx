import {
  ArrowDownIcon,
  ArrowUpIcon,
  DownloadIcon,
  FileIcon,
  FolderIcon,
  FolderUpIcon,
  LinkIcon,
  PlusIcon,
  UploadIcon,
  UsersIcon,
  WifiOffIcon,
  XIcon,
} from 'lucide-react'
import { encodeQR } from 'qr'
import { type DragEvent, useMemo, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/ui/alert-dialog'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/shared/ui/item'
import { Progress } from '@/shared/ui/progress'
import { Spinner } from '@/shared/ui/spinner'
import { toast } from '@/shared/ui/toast'

import type { DropClient, DropState, LinkStatus } from './connection'
import type { Transfer } from './engine'
import entry from './entry'
import { formatBytes, percent } from './format'
import { groupPicked, type Picked, pickedFromDrop, pickedFromInput } from './paths'
import { RecentList } from './recent-list'
import { downloadName, openSink, saveBlob, savesToDisk } from './sinks'
import { useDrop } from './use-drop'

export function SessionView({
  title,
  sessionKey,
  onOpen,
  onNewSession,
}: {
  title: string
  sessionKey: string
  onOpen: (sessionKey: string) => void
  onNewSession: () => void
}) {
  const drop = useDrop(sessionKey)
  return (
    <>
      <PageTitle
        title={title}
        icon={entryIcons[entry.icon]}
        status={<StatusBadge state={drop} />}
        action={
          <Button variant="outline" onClick={onNewSession}>
            <PlusIcon data-icon="inline-start" />
            {/* The status badge leaves no room for the words on a phone. */}
            <span className="max-sm:sr-only">{m.drop__new_session()}</span>
          </Button>
        }
      />
      <div className="flex flex-1 flex-col gap-8 md:grid md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex flex-col gap-6">
          <StatusAlert status={drop.status} onNewSession={onNewSession} />
          <Picker client={drop.client} connected={drop.status === 'connected'} />
          <TransferList
            client={drop.client}
            transfers={drop.transfers}
            connected={drop.status === 'connected'}
          />
        </div>
        <aside className="flex flex-col gap-6 md:sticky md:top-20 md:self-start">
          <SharePanel state={drop} sessionKey={sessionKey} />
          <RecentList current={sessionKey} onOpen={onOpen} />
        </aside>
      </div>
    </>
  )
}

function StatusAlert({ status, onNewSession }: { status: LinkStatus; onNewSession: () => void }) {
  switch (status) {
    case 'connected':
      return null
    case 'connecting':
    case 'linking':
      return (
        <Alert>
          <Spinner />
          <AlertTitle>
            {status === 'connecting' ? m.drop__status_connecting() : m.drop__status_linking()}
          </AlertTitle>
        </Alert>
      )
    case 'waiting':
      return (
        <Alert>
          <UsersIcon />
          <AlertTitle>{m.drop__status_waiting_title()}</AlertTitle>
          <AlertDescription>{m.drop__status_waiting_description()}</AlertDescription>
        </Alert>
      )
    case 'offline':
      return (
        <Alert>
          <WifiOffIcon />
          <AlertTitle>{m.drop__status_offline_title()}</AlertTitle>
          <AlertDescription>{m.drop__status_offline_description()}</AlertDescription>
        </Alert>
      )
    case 'full':
      return (
        <Alert variant="destructive">
          <UsersIcon />
          <AlertTitle>{m.drop__status_full_title()}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            {m.drop__status_full_description()}
            <Button variant="outline" size="sm" onClick={onNewSession}>
              <PlusIcon data-icon="inline-start" />
              {m.drop__new_session()}
            </Button>
          </AlertDescription>
        </Alert>
      )
    case 'replaced':
      return (
        <Alert>
          <UsersIcon />
          <AlertTitle>{m.drop__status_replaced_title()}</AlertTitle>
          <AlertDescription>{m.drop__status_replaced_description()}</AlertDescription>
        </Alert>
      )
  }
}

/** Non-standard attribute that turns a file input into a folder picker. */
const folderInput = { webkitdirectory: '' } as Record<string, string>

function Picker({ client, connected }: { client: DropClient; connected: boolean }) {
  const filesRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const send = (picked: Picked[]) => {
    const selections = groupPicked(picked)
    if (selections.length === 0) {
      toast.add({ title: m.drop__nothing_to_send(), type: 'error' })
      return
    }
    for (const selection of selections) {
      if (!client.send(selection)) {
        toast.add({ title: m.drop__not_connected(), type: 'error' })
        return
      }
    }
  }

  const fromInput = (input: HTMLInputElement | null) => {
    if (!input?.files) return
    send(pickedFromInput(input.files))
    input.value = ''
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (!connected) return
    void pickedFromDrop(e.dataTransfer).then(send)
  }

  return (
    <Empty
      className="data-[dragging]:border-primary data-[dragging]:bg-muted border border-dashed"
      data-dragging={dragging || undefined}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = connected ? 'copy' : 'none'
        setDragging(connected)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UploadIcon />
        </EmptyMedia>
        <EmptyTitle>{m.drop__dropzone_title()}</EmptyTitle>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        <Button disabled={!connected} onClick={() => filesRef.current?.click()}>
          <UploadIcon data-icon="inline-start" />
          {m.drop__send_files()}
        </Button>
        <Button variant="outline" disabled={!connected} onClick={() => folderRef.current?.click()}>
          <FolderUpIcon data-icon="inline-start" />
          {m.drop__send_folder()}
        </Button>
        <input
          ref={filesRef}
          type="file"
          multiple
          hidden
          onChange={(e) => fromInput(e.currentTarget)}
        />
        <input
          ref={folderRef}
          type="file"
          hidden
          {...folderInput}
          onChange={(e) => fromInput(e.currentTarget)}
        />
      </EmptyContent>
    </Empty>
  )
}

type ListProps = { client: DropClient; transfers: Transfer[]; connected: boolean }

function TransferList({ client, transfers, connected }: ListProps) {
  if (transfers.length === 0) return null
  return (
    <ItemGroup className="gap-3">
      {transfers.map((t) => (
        <TransferItem key={t.id} client={client} transfer={t} connected={connected} />
      ))}
    </ItemGroup>
  )
}

function stateLabel(t: Transfer, locale: string): string {
  switch (t.status) {
    case 'offered':
      return t.direction === 'out' ? m.drop__state_waiting_accept() : formatBytes(t.size, locale)
    case 'active':
      return `${formatBytes(t.position, locale)} / ${formatBytes(t.size, locale)}`
    case 'paused':
      return m.drop__state_paused()
    case 'done':
      if (t.direction === 'out') return m.drop__state_sent()
      return t.result ? m.drop__state_received() : m.drop__state_saved()
    case 'rejected':
      return m.drop__state_rejected()
    case 'canceled':
      return m.drop__state_canceled()
    case 'failed':
      return m.drop__state_failed()
  }
}

type ItemProps = { client: DropClient; transfer: Transfer; connected: boolean }

function TransferItem({ client, transfer: t, connected }: ItemProps) {
  const locale = getLocale()
  const [accepting, setAccepting] = useState(false)
  const running = t.status === 'active' || t.status === 'paused'

  // No await before openSink: the save pickers need this click's user activation.
  const accept = () => {
    setAccepting(true)
    openSink(t)
      .then((sink) => client.accept(t.id, sink))
      .catch((error: unknown) => {
        if ((error as Error | null)?.name !== 'AbortError') {
          toast.add({ title: m.drop__accept_failed(), type: 'error' })
        }
      })
      .finally(() => setAccepting(false))
  }

  const meta = [
    t.kind === 'folder' ? m.drop__file_count({ count: t.files.length }) : null,
    t.status === 'offered' && t.direction === 'out' ? formatBytes(t.size, locale) : null,
  ].filter(Boolean)

  return (
    <Item variant="outline">
      <ItemMedia variant="icon">{t.kind === 'folder' ? <FolderIcon /> : <FileIcon />}</ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="w-full min-w-0">
          {t.direction === 'in' ? (
            <ArrowDownIcon className="size-4 shrink-0" aria-label={m.drop__incoming()} />
          ) : (
            <ArrowUpIcon className="size-4 shrink-0" aria-label={m.drop__outgoing()} />
          )}
          <span className="truncate">{t.name}</span>
        </ItemTitle>
        <ItemDescription className="tabular-nums">
          {[...meta, stateLabel(t, locale)].join(' · ')}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        {t.direction === 'in' && t.status === 'offered' && (
          <>
            <Button variant="ghost" size="sm" onClick={() => client.reject(t.id)}>
              {m.drop__reject()}
            </Button>
            <Button size="sm" disabled={accepting || !connected} onClick={accept}>
              {accepting ? (
                <Spinner data-icon="inline-start" />
              ) : savesToDisk(t.kind) ? null : (
                <DownloadIcon data-icon="inline-start" />
              )}
              {m.drop__accept()}
            </Button>
          </>
        )}
        {t.direction === 'out' && t.status === 'offered' && (
          <Button variant="ghost" size="sm" onClick={() => client.cancel(t.id)}>
            {m.drop__cancel()}
          </Button>
        )}
        {running && <CancelButton onCancel={() => client.cancel(t.id)} />}
        {t.status === 'done' && t.result && (
          <Button size="sm" onClick={() => t.result && saveBlob(t.result, downloadName(t))}>
            <DownloadIcon data-icon="inline-start" />
            {m.drop__save()}
          </Button>
        )}
        {!running && t.status !== 'offered' && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={m.drop__dismiss()}
            onClick={() => client.dismiss(t.id)}
          >
            <XIcon />
          </Button>
        )}
      </ItemActions>
      {running && (
        <ItemFooter>
          <Progress className="w-full" value={percent(t.position, t.size)} aria-label={t.name} />
        </ItemFooter>
      )}
    </Item>
  )
}

function CancelButton({ onCancel }: { onCancel: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" />}>
        {m.drop__cancel()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.drop__cancel_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.drop__cancel_description()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.drop__keep()}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onCancel}>
            {m.drop__cancel()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: done, type: 'success' })
  } catch {
    toast.add({ title: m.drop__copy_failed(), type: 'error' })
  }
}

function StatusBadge({ state }: { state: DropState }) {
  const connected = state.status === 'connected'
  return (
    <Badge variant={connected ? 'default' : 'secondary'}>
      {connected
        ? state.route === 'relay'
          ? m.drop__route_relay()
          : state.route === 'direct'
            ? m.drop__route_direct()
            : m.drop__connected()
        : m.drop__not_connected()}
    </Badge>
  )
}

function SharePanel({ state, sessionKey }: { state: DropState; sessionKey: string }) {
  // Built from the key rather than read from location.href: when the page redirects to the last-used
  // key, this renders before the browser URL has the fragment, and the link would lose it.
  const link =
    typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}#${sessionKey}`
  const qr = useMemo(
    () =>
      link === ''
        ? ''
        : `data:image/svg+xml;utf8,${encodeURIComponent(encodeQR(link, 'svg', { border: 2 }))}`,
    [link],
  )
  const connected = state.status === 'connected'
  return (
    <div className="flex flex-col gap-4">
      {/* Scanners need dark modules on a light background in either theme. */}
      <img
        src={qr}
        alt={m.drop__qr_label()}
        className="mx-auto aspect-square w-full max-w-48 rounded-xl border bg-white md:max-w-none"
      />
      <Button variant="outline" onClick={() => void copyText(link, m.drop__link_copied())}>
        <LinkIcon data-icon="inline-start" />
        {m.drop__copy_link()}
      </Button>
      <p className="text-muted-foreground text-xs">{m.drop__share_note()}</p>
      {connected && state.safetyCode && (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs">{m.drop__safety_code()}</p>
          <p className="font-mono text-2xl font-semibold tracking-widest tabular-nums">
            {state.safetyCode.slice(0, 3)} {state.safetyCode.slice(3)}
          </p>
          <p className="text-muted-foreground text-xs">{m.drop__safety_code_note()}</p>
        </div>
      )}
    </div>
  )
}
