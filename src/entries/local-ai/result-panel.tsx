import { CopyIcon, MessageSquareIcon, SquareIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { toast } from '@/shared/ui/toast'

/** A one-shot Task's text result: Stop while it runs, then its time, Copy and Continue in chat. */
export function ResultPanel({
  text,
  busy,
  ms,
  onStop,
  onSendToChat,
  children,
}: {
  /** What Copy and Continue in chat take. */
  text: string
  busy: boolean
  /** How long the run took, once it is done. */
  ms: number | null
  /** Absent when the run can't be stopped. */
  onStop?: () => void
  onSendToChat: (text: string) => void
  children: ReactNode
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast.add({ title: m.local_ai__result_copied(), type: 'success' })
    } catch {
      toast.add({ title: m.local_ai__result_copy_failed(), type: 'error' })
    }
  }

  return (
    <div
      className="flex min-h-40 flex-col gap-3 rounded-3xl border p-4"
      aria-live="polite"
      aria-busy={busy}
    >
      <div className="min-h-12 flex-1">{children}</div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {ms !== null && (
          <span className="text-muted-foreground me-auto text-xs tabular-nums">
            {m.local_ai__result_seconds({ seconds: (ms / 1000).toFixed(1) })}
          </span>
        )}
        {busy && onStop ? (
          <Button variant="outline" size="sm" onClick={onStop}>
            <SquareIcon data-icon="inline-start" />
            {m.local_ai__result_stop()}
          </Button>
        ) : (
          <>
            <Button variant="ghost" size="sm" disabled={!text || busy} onClick={() => void copy()}>
              <CopyIcon data-icon="inline-start" />
              {m.local_ai__result_copy()}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!text || busy}
              onClick={() => onSendToChat(text)}
            >
              <MessageSquareIcon data-icon="inline-start" />
              {m.local_ai__result_to_chat()}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
