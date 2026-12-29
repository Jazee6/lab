import { DownloadIcon, ExternalLinkIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { m } from '@/paraglide/messages.js'
import { cn } from '@/shared/lib/utils'
import { Button, buttonVariants } from '@/shared/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'
import { Progress } from '@/shared/ui/progress'
import { Skeleton } from '@/shared/ui/skeleton'
import { Spinner } from '@/shared/ui/spinner'

import type { Status } from './availability'
import { type Capability, CAPABILITY_DOCS } from './capabilities'

/**
 * Shows the Capability once its model is available; until then a skeleton, a download prompt with
 * progress, or why it can't run here.
 */
export function ModelGate({
  capability,
  status,
  progress,
  failed,
  onDownload,
  children,
}: {
  capability: Capability
  status: Status
  progress: number | null
  failed: boolean
  onDownload: () => void
  children: ReactNode
}) {
  if (status === 'checking') return <Skeleton className="min-h-80 flex-1" />
  if (status === 'available' && progress === null) return children

  if (status === 'unsupported' || status === 'unavailable') {
    return (
      <Empty className="min-h-80 border">
        <EmptyHeader>
          <EmptyTitle>
            {status === 'unsupported'
              ? m.built_in_ai__unsupported_title()
              : m.built_in_ai__unavailable_title()}
          </EmptyTitle>
          <EmptyDescription>
            {status === 'unsupported'
              ? m.built_in_ai__unsupported_description()
              : m.built_in_ai__unavailable_description()}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <a
            href={CAPABILITY_DOCS[capability]}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            {m.built_in_ai__open_guide()}
            <ExternalLinkIcon data-icon="inline-end" />
          </a>
        </EmptyContent>
      </Empty>
    )
  }

  const downloading = progress !== null || status === 'downloading'
  return (
    <Empty className="min-h-80 border">
      <EmptyHeader>
        <EmptyTitle>{m.built_in_ai__download_title()}</EmptyTitle>
        <EmptyDescription>
          {failed ? m.built_in_ai__download_failed() : m.built_in_ai__download_description()}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {downloading && (
          <Progress
            value={progress === null ? null : Math.round(progress * 100)}
            aria-label={m.built_in_ai__download_progress()}
            className="w-full max-w-xs"
          />
        )}
        <Button disabled={progress !== null} onClick={onDownload}>
          {progress !== null ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <DownloadIcon data-icon="inline-start" />
          )}
          {m.built_in_ai__download()}
        </Button>
      </EmptyContent>
    </Empty>
  )
}
