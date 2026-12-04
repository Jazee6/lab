import { ArrowUpIcon, AudioLinesIcon, PaperclipIcon, SquareIcon, XIcon } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { BlobImage } from '@/shared/ai/blob-media'
import {
  type AttachmentKind,
  attachmentKind,
  type StoredAttachment,
} from '@/shared/ai/conversation'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from '@/shared/ui/attachment'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/shared/ui/input-group'
import { toast } from '@/shared/ui/toast'

const ACCEPT: Record<AttachmentKind, string> = { image: 'image/*', audio: 'audio/*' }

/** The Prompt field: text, image and audio attachments the model accepts, and Send or Stop. */
export function Composer({
  kinds,
  busy,
  onSend,
  onStop,
  tools,
  status,
}: {
  kinds: readonly AttachmentKind[]
  busy: boolean
  onSend: (text: string, attachments: StoredAttachment[]) => void
  onStop: () => void
  /** Buttons after the attach button, such as settings. */
  tools?: ReactNode
  /** Shown just before Send, such as the context meter. */
  status?: ReactNode
}) {
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<StoredAttachment[]>([])
  const formRef = useRef<HTMLFormElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const canSend = !busy && (text.trim() !== '' || attachments.length > 0)

  function attach(files: FileList | null) {
    const added: StoredAttachment[] = []
    for (const file of files ?? []) {
      const kind = attachmentKind(file.type)
      if (kind && kinds.includes(kind)) {
        added.push({ id: crypto.randomUUID(), kind, name: file.name, blob: file })
      } else {
        toast.add({
          title: m.built_in_ai__attachment_unsupported({ name: file.name }),
          type: 'error',
        })
      }
    }
    setAttachments((current) => [...current, ...added])
  }

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSend) return
        onSend(text.trim(), attachments)
        setText('')
        setAttachments([])
      }}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        accept={kinds.map((k) => ACCEPT[k]).join(',')}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          attach(e.target.files)
          e.target.value = ''
        }}
      />
      <InputGroup>
        {attachments.length > 0 && (
          <InputGroupAddon align="block-start" className="flex-wrap">
            {attachments.map((a) => (
              <Attachment key={a.id} size="sm">
                <AttachmentMedia>
                  {a.kind === 'image' ? (
                    <BlobImage blob={a.blob} alt="" className="size-8 rounded-lg object-cover" />
                  ) : (
                    <AudioLinesIcon />
                  )}
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>{a.name}</AttachmentTitle>
                </AttachmentContent>
                <AttachmentActions>
                  <AttachmentAction
                    aria-label={m.built_in_ai__remove_attachment({ name: a.name })}
                    onClick={() =>
                      setAttachments((current) => current.filter((x) => x.id !== a.id))
                    }
                  >
                    <XIcon />
                  </AttachmentAction>
                </AttachmentActions>
              </Attachment>
            ))}
          </InputGroupAddon>
        )}
        <InputGroupTextarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={m.built_in_ai__prompt_placeholder()}
          aria-label={m.built_in_ai__prompt_input()}
          className="max-h-48 min-h-14"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              formRef.current?.requestSubmit()
            }
          }}
          onPaste={(e) => {
            const files = e.clipboardData.files
            if (files.length > 0) {
              e.preventDefault()
              attach(files)
            }
          }}
        />
        <InputGroupAddon align="block-end">
          {kinds.length > 0 && (
            <InputGroupButton
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={m.built_in_ai__attach()}
              onClick={() => fileRef.current?.click()}
            >
              <PaperclipIcon />
            </InputGroupButton>
          )}
          {tools}
          <div className="ms-auto flex items-center gap-1">
            {status}
            {busy ? (
              <InputGroupButton
                type="button"
                size="icon-sm"
                variant="default"
                aria-label={m.built_in_ai__stop()}
                onClick={onStop}
              >
                <SquareIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                size="icon-sm"
                variant="default"
                disabled={!canSend}
                aria-label={m.built_in_ai__send()}
              >
                <ArrowUpIcon />
              </InputGroupButton>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
