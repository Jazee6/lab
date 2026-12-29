import { useForm } from '@tanstack/react-form'
import {
  ClipboardPasteIcon,
  CopyIcon,
  LinkIcon,
  PlusIcon,
  SendHorizontalIcon,
  Trash2Icon,
  WifiOffIcon,
} from 'lucide-react'
import { encodeQR } from 'qr'
import { useMemo } from 'react'
import * as v from 'valibot'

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
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'
import { Field, FieldError, FieldLabel } from '@/shared/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/shared/ui/input-group'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/shared/ui/item'
import { Skeleton } from '@/shared/ui/skeleton'
import { toast } from '@/shared/ui/toast'

import { cipherBytes } from './crypto'
import entry from './entry'
import { MAX_CIPHER_BYTES } from './protocol'
import { RecentList } from './recent-list'
import { type Clip, useBoard } from './use-board'

type Board = ReturnType<typeof useBoard>

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: done, type: 'success' })
  } catch {
    toast.add({ title: m.clipboard__copy_failed(), type: 'error' })
  }
}

export function BoardView({
  title,
  boardKey,
  onOpen,
  onNewBoard,
}: {
  title: string
  boardKey: string
  onOpen: (boardKey: string) => void
  onNewBoard: () => void
}) {
  const board = useBoard(boardKey)
  return (
    <>
      <PageTitle
        title={title}
        icon={entryIcons[entry.icon]}
        status={
          <Badge variant="secondary" className="tabular-nums">
            {m.clipboard__devices({ count: board.devices })}
          </Badge>
        }
        action={
          <Button variant="outline" onClick={onNewBoard}>
            <PlusIcon data-icon="inline-start" />
            {/* The status badge leaves no room for the words on a phone. */}
            <span className="max-sm:sr-only">{m.clipboard__new_board()}</span>
          </Button>
        }
      />
      <div className="flex flex-1 flex-col gap-8 md:grid md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex flex-col gap-6">
          {board.status === 'reconnecting' && (
            <Alert>
              <WifiOffIcon />
              <AlertTitle>{m.clipboard__reconnecting_title()}</AlertTitle>
              <AlertDescription>{m.clipboard__reconnecting_description()}</AlertDescription>
            </Alert>
          )}
          <Composer board={board} />
          <ClipList board={board} />
        </div>
        <aside className="flex flex-col gap-6 md:sticky md:top-20 md:self-start">
          <SharePanel boardKey={boardKey} />
          <RecentList current={boardKey} onOpen={onOpen} />
        </aside>
      </div>
    </>
  )
}

const TextSchema = v.object({
  text: v.pipe(
    v.string(),
    v.check((s) => s.trim() !== '', 'required'),
    v.check((s) => cipherBytes(s) <= MAX_CIPHER_BYTES, 'too_large'),
  ),
})

const errorLabel: Record<string, () => string> = {
  required: m.clipboard__error_required,
  too_large: m.clipboard__error_too_large,
}

function Composer({ board }: { board: Board }) {
  const form = useForm({
    defaultValues: { text: '' },
    validators: { onSubmit: TextSchema },
    onSubmit: async ({ value, formApi }) => {
      if (await board.add(value.text)) formApi.reset()
    },
  })

  async function pasteFromClipboard() {
    let text: string
    try {
      text = await navigator.clipboard.readText()
    } catch {
      toast.add({ title: m.clipboard__paste_failed(), type: 'error' })
      return
    }
    if (text.trim() === '') {
      toast.add({ title: m.clipboard__paste_empty(), type: 'error' })
      return
    }
    if (cipherBytes(text) > MAX_CIPHER_BYTES) {
      toast.add({ title: m.clipboard__error_too_large(), type: 'error' })
      return
    }
    await board.add(text)
  }

  const offline = board.status !== 'open'

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Field name="text">
        {(field) => {
          const invalid = !field.state.meta.isValid
          const message = field.state.meta.errors
            .map((e) => (typeof e === 'string' ? e : e?.message))
            .find(Boolean)
          return (
            <Field data-invalid={invalid || undefined}>
              <FieldLabel htmlFor="clipboard-text" className="sr-only">
                {m.clipboard__composer_label()}
              </FieldLabel>
              <InputGroup>
                <InputGroupTextarea
                  id="clipboard-text"
                  className="max-h-64 overflow-y-auto"
                  rows={3}
                  placeholder={m.clipboard__composer_placeholder()}
                  value={field.state.value}
                  aria-invalid={invalid || undefined}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault()
                      void form.handleSubmit()
                    }
                  }}
                />
                <InputGroupAddon align="block-end" className="justify-end">
                  <InputGroupButton
                    variant="ghost"
                    disabled={offline}
                    onClick={() => void pasteFromClipboard()}
                  >
                    <ClipboardPasteIcon data-icon="inline-start" />
                    {m.clipboard__paste()}
                  </InputGroupButton>
                  <form.Subscribe selector={(s) => s.isSubmitting}>
                    {(submitting) => (
                      <InputGroupButton
                        type="submit"
                        variant="default"
                        disabled={offline || submitting}
                      >
                        <SendHorizontalIcon data-icon="inline-start" />
                        {m.clipboard__add()}
                      </InputGroupButton>
                    )}
                  </form.Subscribe>
                </InputGroupAddon>
              </InputGroup>
              {invalid && message && <FieldError>{errorLabel[message]?.() ?? message}</FieldError>}
            </Field>
          )
        }}
      </form.Field>
    </form>
  )
}

const formatTime = (at: number) =>
  new Date(at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })

function ClipList({ board }: { board: Board }) {
  const { clips } = board
  if (clips === null) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    )
  }
  if (clips.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{m.clipboard__empty_title()}</EmptyTitle>
          <EmptyDescription>{m.clipboard__empty_description()}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-muted-foreground text-sm tabular-nums">
          {m.clipboard__clip_count({ count: clips.length })}
        </h2>
        <ClearButton onClear={board.clear} />
      </div>
      <ItemGroup className="gap-3">
        {clips.map((clip) => (
          <ClipItem key={clip.id} clip={clip} onDelete={() => board.remove(clip.id)} />
        ))}
      </ItemGroup>
    </section>
  )
}

function ClipItem({ clip, onDelete }: { clip: Clip; onDelete: () => void }) {
  return (
    <Item variant="outline" className="items-start">
      <ItemContent className="min-w-0">
        {clip.text === null ? (
          <ItemTitle className="text-muted-foreground italic">
            {m.clipboard__undecryptable()}
          </ItemTitle>
        ) : (
          <p className="max-h-60 overflow-y-auto text-sm break-words whitespace-pre-wrap">
            {clip.text}
          </p>
        )}
        <ItemDescription className="tabular-nums">{formatTime(clip.at)}</ItemDescription>
      </ItemContent>
      <ItemActions>
        {clip.text !== null && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.clipboard__copy()}
            onClick={() => void copyText(clip.text ?? '', m.clipboard__copied())}
          >
            <CopyIcon />
          </Button>
        )}
        <Button variant="ghost" size="icon" aria-label={m.clipboard__delete()} onClick={onDelete}>
          <Trash2Icon />
        </Button>
      </ItemActions>
    </Item>
  )
}

function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" />}>
        <Trash2Icon data-icon="inline-start" />
        {m.clipboard__clear()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.clipboard__clear_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.clipboard__clear_description()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.clipboard__cancel()}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onClear}>
            {m.clipboard__clear()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function SharePanel({ boardKey }: { boardKey: string }) {
  // Built from the key rather than read from location.href: when the page redirects to the last-used
  // key, this renders before the browser URL has the fragment, and the link would lose it.
  const link =
    typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}#${boardKey}`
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
        alt={m.clipboard__qr_label()}
        className="mx-auto aspect-square w-full max-w-48 rounded-xl border bg-white md:max-w-none"
      />
      <Button variant="outline" onClick={() => void copyText(link, m.clipboard__link_copied())}>
        <LinkIcon data-icon="inline-start" />
        {m.clipboard__copy_link()}
      </Button>
      <p className="text-muted-foreground text-xs">{m.clipboard__expiry_note()}</p>
    </div>
  )
}
