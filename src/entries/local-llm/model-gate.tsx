import { DownloadIcon, RotateCcwIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'
import { Progress } from '@/shared/ui/progress'
import { Spinner } from '@/shared/ui/spinner'

import { buildFor, type Model } from './models'
import { formatBytes } from './storage'
import type { ModelStatus } from './use-model'

/**
 * What stands between the user and a loaded Model: a download prompt, progress, or a failure.
 * Fills the page while the Conversation is empty; an Alert above the composer otherwise.
 */
export function ModelGate({
  model,
  f16,
  status,
  compact,
  onDownload,
  onRetry,
}: {
  model: Model
  f16: boolean
  status: Exclude<ModelStatus, { kind: 'ready' }>
  compact: boolean
  onDownload: () => void
  onRetry: () => void
}) {
  const build = buildFor(model, f16)
  const size = build ? formatBytes(build.bytes, getLocale()) : ''
  const busy = status.kind === 'loading' || status.kind === 'checking'
  const downloading = status.kind === 'loading' && status.downloading
  const progress =
    status.kind === 'loading' && status.progress !== null ? Math.round(status.progress * 100) : null

  const title =
    status.kind === 'unsupported'
      ? m.local_llm__unsupported_title({ name: model.name })
      : status.kind === 'download' || downloading
        ? m.local_llm__download_title({ name: model.name })
        : status.kind === 'failed'
          ? m.local_llm__failed_title({ name: model.name })
          : m.local_llm__loading_title({ name: model.name })
  const description =
    status.kind === 'unsupported'
      ? m.local_llm__needs_f16()
      : status.kind === 'failed'
        ? status.downloading
          ? m.local_llm__download_failed()
          : m.local_llm__load_failed()
        : status.kind === 'download' || downloading
          ? m.local_llm__download_description({ size })
          : m.local_llm__loading_description()

  const action =
    status.kind === 'failed' ? (
      <Button variant="outline" size={compact ? 'sm' : 'default'} onClick={onRetry}>
        <RotateCcwIcon data-icon="inline-start" />
        {m.local_llm__retry()}
      </Button>
    ) : status.kind === 'download' || downloading ? (
      <Button size={compact ? 'sm' : 'default'} disabled={busy} onClick={onDownload}>
        {busy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
        {m.local_llm__download({ size })}
      </Button>
    ) : null

  const bar = busy && (
    <Progress
      value={progress}
      aria-label={downloading ? m.local_llm__download_progress() : m.local_llm__load_progress()}
      className={compact ? 'w-full' : 'w-full max-w-xs'}
    />
  )

  if (compact) {
    return (
      <Alert variant={status.kind === 'failed' ? 'destructive' : 'default'}>
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <span>{description}</span>
          {bar}
        </AlertDescription>
        {action && <AlertAction align="center">{action}</AlertAction>}
      </Alert>
    )
  }
  return (
    <Empty className="h-full border">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {bar}
        {action}
        {!action && busy && <Spinner />}
      </EmptyContent>
    </Empty>
  )
}
