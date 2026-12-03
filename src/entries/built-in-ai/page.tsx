import { useEffect, useState, useSyncExternalStore } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { cn } from '@/shared/lib/utils'
import { entryIcons } from '@/shared/registry/icons'
import { Skeleton } from '@/shared/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs'

import { navStatus, type Status } from './availability'
import { CAPABILITIES, type Capability, CAPABILITY_NAME } from './capabilities'
import { DetectorView } from './detector-view'
import entry from './entry'
import { PromptView } from './prompt-view'
import { ProofreaderView } from './proofreader-view'
import { TranslatorView } from './translator-view'
import { WritingView } from './writing-view'

const STATUS_LABEL: Record<Status, () => string> = {
  checking: m.built_in_ai__status_checking,
  unsupported: m.built_in_ai__status_unavailable,
  unavailable: m.built_in_ai__status_unavailable,
  downloadable: m.built_in_ai__status_downloadable,
  downloading: m.built_in_ai__status_downloading,
  available: m.built_in_ai__status_available,
}

const DOT: Record<Status, string> = {
  checking: 'bg-muted-foreground/30',
  unsupported: 'bg-destructive',
  unavailable: 'bg-destructive',
  downloadable: 'bg-muted-foreground',
  downloading: 'bg-muted-foreground animate-pulse',
  available: 'bg-primary',
}

type Statuses = Partial<Record<Capability, Status>>

function probeAll(onStatus: (capability: Capability, status: Status) => void) {
  const locale = getLocale()
  for (const capability of CAPABILITIES) {
    void navStatus(capability, locale).then((status) => onStatus(capability, status))
  }
}

/** Every Capability's status for the navigation; checked in the browser only. */
function useNavStatuses() {
  const [statuses, setStatuses] = useState<Statuses>({})
  const update = (capability: Capability, status: Status) =>
    setStatuses((s) => ({ ...s, [capability]: status }))
  useEffect(() => {
    let alive = true
    probeAll((capability, status) => alive && setStatuses((s) => ({ ...s, [capability]: status })))
    return () => {
      alive = false
    }
  }, [])
  return { statuses, refresh: () => probeAll(update) }
}

const subscribeNothing = () => () => {}

/** False while prerendering and hydrating, true after: the APIs only exist in the browser. */
function useIsClient() {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
}

export function BuiltInAiPage({
  capability,
  onCapabilityChange,
}: {
  capability: Capability
  onCapabilityChange: (capability: Capability) => void
}) {
  const { statuses, refresh } = useNavStatuses()
  const isClient = useIsClient()

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <PageTitle title={entry.title[getLocale()]} icon={entryIcons[entry.icon]} />
      <Tabs value={capability} onValueChange={(v) => onCapabilityChange(v as Capability)}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {CAPABILITIES.map((c) => {
            const status = statuses[c] ?? 'checking'
            return (
              <TabsTrigger key={c} value={c}>
                <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[status])} />
                {CAPABILITY_NAME[c]}
                <span className="sr-only">{STATUS_LABEL[status]()}</span>
              </TabsTrigger>
            )
          })}
        </TabsList>
        <TabsContent value={capability} className="pt-4">
          {isClient ? (
            <CapabilityView key={capability} capability={capability} onModelChange={refresh} />
          ) : (
            <Skeleton className="h-80 w-full rounded-3xl" />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function CapabilityView({
  capability,
  onModelChange,
}: {
  capability: Capability
  onModelChange: () => void
}) {
  switch (capability) {
    case 'prompt':
      return <PromptView onModelChange={onModelChange} />
    case 'writer':
    case 'rewriter':
    case 'summarizer':
      return <WritingView capability={capability} onModelChange={onModelChange} />
    case 'proofreader':
      return <ProofreaderView onModelChange={onModelChange} />
    case 'translator':
      return <TranslatorView onModelChange={onModelChange} />
    case 'language-detector':
      return <DetectorView onModelChange={onModelChange} />
  }
}
