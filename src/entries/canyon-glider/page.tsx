import { useSyncExternalStore } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { EntryPage } from '@/shared/components/entry-page'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'
import { Skeleton } from '@/shared/ui/skeleton'

import { utcDay } from './days'
import entry from './entry'
import { Leaderboard } from './leaderboard'
import { Stage } from './stage'

type Support = 'yes' | 'touch' | 'no-webgpu'

function detect(): Support {
  if (!window.matchMedia('(any-pointer: fine)').matches) return 'touch'
  return navigator.gpu ? 'yes' : 'no-webgpu'
}
const never = () => () => {}

export function CanyonGliderPage(props: {
  /** From the URL; without one it's today's Daily Canyon. */
  seed: string | undefined
  onSeedChange: (seed: string | undefined) => void
}) {
  const support = useSyncExternalStore(never, detect, () => null)
  if (support === 'yes') {
    return <Stage {...props} fallback={<Unsupported support="no-webgpu" />} />
  }
  return support ? (
    <Unsupported support={support} />
  ) : (
    <EntryPage>
      <Title />
      <Skeleton className="min-h-80 flex-1" />
    </EntryPage>
  )
}

const Title = () => <PageTitle title={entry.title[getLocale()]} icon={entryIcons[entry.icon]} />

function Unsupported({ support }: { support: Exclude<Support, 'yes'> }) {
  const touch = support === 'touch'
  return (
    <EntryPage>
      <Title />
      <Empty className="min-h-64 flex-none border">
        <EmptyHeader>
          <EmptyTitle>
            {touch ? m.canyon_glider__touch_title() : m.canyon_glider__no_webgpu_title()}
          </EmptyTitle>
          <EmptyDescription>
            {touch
              ? m.canyon_glider__touch_description()
              : m.canyon_glider__no_webgpu_description()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
      <Leaderboard day={utcDay()} />
    </EntryPage>
  )
}
