import { EllipsisIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'

import { m } from '@/paraglide/messages.js'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog'
import { Button } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'
import { Input } from '@/shared/ui/input'
import { Skeleton } from '@/shared/ui/skeleton'

import type { SavedConversation } from './conversation'

export function ConversationList<C extends SavedConversation>({
  conversations,
  activeId,
  disabled,
  onSelect,
  onNew,
  onRename,
  onDelete,
}: {
  conversations: C[] | null
  activeId: string | null
  disabled: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onRename: (conversation: C, title: string) => void
  onDelete: (id: string) => void
}) {
  const [renaming, setRenaming] = useState<string | null>(null)
  // Kept after the dialog closes, so its text doesn't change while it animates out.
  const [deleting, setDeleting] = useState<C | null>(null)
  const [confirming, setConfirming] = useState(false)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Padding inside the scroll area keeps focus rings from being clipped. */}
      <nav
        className="-m-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1"
        aria-label={m.conversation_list()}
      >
        {conversations === null
          ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)
          : conversations.map((c) =>
              renaming === c.id ? (
                <Input
                  key={c.id}
                  autoFocus
                  defaultValue={c.title}
                  aria-label={m.conversation_rename()}
                  onBlur={(e) => {
                    const title = e.currentTarget.value.trim()
                    if (title && title !== c.title) onRename(c, title)
                    setRenaming(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                />
              ) : (
                <div key={c.id} className="group/item flex items-center gap-1">
                  <Button
                    variant={c.id === activeId ? 'secondary' : 'ghost'}
                    className="min-w-0 flex-1 justify-start"
                    disabled={disabled}
                    aria-current={c.id === activeId ? 'page' : undefined}
                    onClick={() => onSelect(c.id)}
                  >
                    <span className="truncate">{c.title || m.conversation_untitled()}</span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={disabled}
                          aria-label={m.conversation_actions()}
                        />
                      }
                    >
                      <EllipsisIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setRenaming(c.id)}>
                        <PencilIcon />
                        {m.conversation_rename()}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => {
                          setDeleting(c)
                          setConfirming(true)
                        }}
                      >
                        <Trash2Icon />
                        {m.conversation_delete()}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ),
            )}
      </nav>
      <Button variant="outline" disabled={disabled} onClick={onNew}>
        <PlusIcon data-icon="inline-start" />
        {m.conversation_new()}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.conversation_delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {m.conversation_delete_description({
                title: deleting?.title || m.conversation_untitled(),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.conversation_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) onDelete(deleting.id)
                setConfirming(false)
              }}
            >
              {m.conversation_delete()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
