import { CopyIcon, SquareIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { toast } from '@/shared/ui/toast'

/** The streamed result of a Capability, with Stop while it streams and Copy once it's done. */
export function OutputPanel({
  text,
  streaming,
  onStop,
  children,
}: {
  text: string
  streaming: boolean
  onStop: () => void
  children: ReactNode
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast.add({ title: m.built_in_ai__copied(), type: 'success' })
    } catch {
      toast.add({ title: m.built_in_ai__copy_failed(), type: 'error' })
    }
  }

  return (
    <div
      className="flex flex-col gap-3 rounded-3xl border p-4"
      aria-live="polite"
      aria-busy={streaming}
    >
      <div className="min-h-12">{children}</div>
      <div className="flex justify-end gap-2">
        {streaming ? (
          <Button variant="outline" size="sm" onClick={onStop}>
            <SquareIcon data-icon="inline-start" />
            {m.built_in_ai__stop()}
          </Button>
        ) : (
          <Button variant="ghost" size="sm" disabled={!text} onClick={() => void copy()}>
            <CopyIcon data-icon="inline-start" />
            {m.built_in_ai__copy()}
          </Button>
        )}
      </div>
    </div>
  )
}
