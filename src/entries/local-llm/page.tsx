import { useEffect, useState, useSyncExternalStore } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'
import { Skeleton } from '@/shared/ui/skeleton'

import { Chat } from './chat'
import entry from './entry'
import { type Gpu, probeGpu } from './gpu'

const subscribeNothing = () => () => {}

/** False while prerendering and hydrating, true after: WebGPU only exists in the browser. */
function useIsClient() {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
}

function useGpu(enabled: boolean) {
  const [gpu, setGpu] = useState<Gpu | undefined>(undefined)
  useEffect(() => {
    if (enabled) void probeGpu().then(setGpu)
  }, [enabled])
  return gpu
}

export function LocalLlmPage() {
  const isClient = useIsClient()
  const gpu = useGpu(isClient)
  const title = <PageTitle title={entry.title[getLocale()]} icon={entryIcons[entry.icon]} />

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      {gpu ? (
        <Chat f16={gpu.f16} />
      ) : gpu === null ? (
        <>
          {title}
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>{m.local_llm__no_webgpu_title()}</EmptyTitle>
              <EmptyDescription>{m.local_llm__no_webgpu_description()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </>
      ) : (
        <>
          {title}
          <Skeleton className="h-80 w-full rounded-3xl" />
        </>
      )}
    </div>
  )
}
