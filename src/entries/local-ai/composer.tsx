import {
  ArrowUpIcon,
  AudioLinesIcon,
  BrainIcon,
  MicIcon,
  PaperclipIcon,
  SquareIcon,
  XIcon,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'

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
import { Toggle } from '@/shared/ui/toggle'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip'

import { AUDIO_MAX_SECONDS, audioDuration } from './audio'

const ACCEPT: Record<AttachmentKind, string> = { image: 'image/*', audio: 'audio/*' }

/** Records from the microphone, stopping on its own at AUDIO_MAX_SECONDS. */
function useRecorder(onClip: (blob: Blob) => void) {
  const [recording, setRecording] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
      recorder.current?.stop()
    },
    [],
  )

  async function start() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      toast.add({ title: m.local_ai__mic_denied(), type: 'error' })
      return
    }
    const chunks: Blob[] = []
    const media = new MediaRecorder(stream)
    media.addEventListener('dataavailable', (e) => chunks.push(e.data))
    media.addEventListener('stop', () => {
      clearTimeout(timer.current)
      for (const track of stream.getTracks()) track.stop()
      recorder.current = null
      setRecording(false)
      if (chunks.length) onClip(new Blob(chunks, { type: media.mimeType }))
    })
    media.start()
    recorder.current = media
    setRecording(true)
    timer.current = setTimeout(() => media.stop(), AUDIO_MAX_SECONDS * 1000)
  }

  return { recording, start, stop: () => recorder.current?.stop() }
}

/** The message field: text, the attachments the Model takes, a recorder, thinking, and Send or Stop. */
export function Composer({
  kinds,
  busy,
  ready,
  thinking,
  onThinkingChange,
  onSend,
  onStop,
  tools,
  status,
  initialText = '',
}: {
  kinds: readonly AttachmentKind[]
  busy: boolean
  /** The Model is loaded; until then messages can be written but not sent. */
  ready: boolean
  thinking: boolean
  onThinkingChange: (thinking: boolean) => void
  onSend: (text: string, attachments: StoredAttachment[]) => void
  onStop: () => void
  /** Buttons after the built-in ones, such as settings. */
  tools?: ReactNode
  /** Shown just before Send, such as the context meter. */
  status?: ReactNode
  /** A draft handed over from another Task, such as text read by OCR. */
  initialText?: string
}) {
  const [text, setText] = useState(initialText)
  const [attachments, setAttachments] = useState<StoredAttachment[]>([])
  const formRef = useRef<HTMLFormElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  // Attachments the newly picked Model can't take stay out of the draft.
  const usable = attachments.filter((a) => kinds.includes(a.kind))
  const recorder = useRecorder((blob) =>
    setAttachments((current) => [
      ...current,
      { id: crypto.randomUUID(), kind: 'audio', name: m.local_ai__recording(), blob },
    ]),
  )
  const canSend = ready && !busy && !recorder.recording && (text.trim() !== '' || usable.length > 0)

  async function attach(files: FileList | null) {
    const added: StoredAttachment[] = []
    for (const file of files ?? []) {
      const kind = attachmentKind(file.type)
      if (!kind || !kinds.includes(kind)) {
        toast.add({
          title: m.local_ai__attachment_unsupported({ name: file.name }),
          type: 'error',
        })
        continue
      }
      if (kind === 'audio') {
        const seconds = await audioDuration(file).catch(() => Infinity)
        if (seconds > AUDIO_MAX_SECONDS) {
          toast.add({
            title: m.local_ai__audio_too_long({ name: file.name, seconds: AUDIO_MAX_SECONDS }),
            type: 'error',
          })
          continue
        }
      }
      added.push({ id: crypto.randomUUID(), kind, name: file.name, blob: file })
    }
    setAttachments((current) => [...current, ...added])
  }

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSend) return
        onSend(text.trim(), usable)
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
          void attach(e.target.files)
          e.target.value = ''
        }}
      />
      <InputGroup>
        {usable.length > 0 && (
          <InputGroupAddon align="block-start" className="flex-wrap">
            {usable.map((a) => (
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
                    aria-label={m.local_ai__remove_attachment({ name: a.name })}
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
          placeholder={m.local_ai__placeholder()}
          aria-label={m.local_ai__input()}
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
              void attach(files)
            }
          }}
        />
        <InputGroupAddon align="block-end">
          {kinds.length > 0 && (
            <InputGroupButton
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={m.local_ai__attach()}
              onClick={() => fileRef.current?.click()}
            >
              <PaperclipIcon />
            </InputGroupButton>
          )}
          {kinds.includes('audio') && (
            <InputGroupButton
              type="button"
              size="icon-sm"
              variant={recorder.recording ? 'destructive' : 'ghost'}
              aria-label={recorder.recording ? m.local_ai__stop_recording() : m.local_ai__record()}
              aria-pressed={recorder.recording}
              onClick={() => (recorder.recording ? recorder.stop() : void recorder.start())}
            >
              {recorder.recording ? <SquareIcon /> : <MicIcon />}
            </InputGroupButton>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Toggle
                  size="sm"
                  variant="solid"
                  pressed={thinking}
                  disabled={busy}
                  onPressedChange={onThinkingChange}
                  aria-label={m.local_ai__thinking_toggle()}
                />
              }
            >
              <BrainIcon />
            </TooltipTrigger>
            <TooltipContent>{m.local_ai__thinking_toggle()}</TooltipContent>
          </Tooltip>
          {tools}
          <div className="ms-auto flex items-center gap-1">
            {status}
            {busy ? (
              <InputGroupButton
                type="button"
                size="icon-sm"
                variant="default"
                aria-label={m.local_ai__stop()}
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
                aria-label={m.local_ai__send()}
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
