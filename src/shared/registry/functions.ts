import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

import { ownerOnly } from '@/shared/auth/middleware'
import { isOwnerRequest } from '@/shared/auth/owner.server'

import { listEntries } from './listing'
import { entries } from './registry.server'

export const getHomeEntries = createServerFn({ method: 'GET' }).handler(async () => {
  const isOwner = await isOwnerRequest(getRequest())
  return { isOwner, entries: listEntries(entries, { isOwner }) }
})

/** What anyone may see, whoever asks: the header's Entry switcher, prerendered into every public page. */
export const getPublicEntries = createServerFn({ method: 'GET' }).handler(async () =>
  listEntries(entries, { isOwner: false }),
)

export const getPrivateEntries = createServerFn({ method: 'GET' })
  .middleware([ownerOnly])
  .handler(async () =>
    listEntries(
      entries.filter((entry) => entry.private),
      { isOwner: true },
    ),
  )
