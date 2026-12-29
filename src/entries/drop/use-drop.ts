import { useEffect, useState, useSyncExternalStore } from 'react'

import { m } from '@/paraglide/messages.js'
import { toast } from '@/shared/ui/toast'

import { DropClient } from './connection'

/** One live Session. Mount it once per Session Key (key the component by it). */
export function useDrop(sessionKey: string) {
  const [client] = useState(
    () =>
      new DropClient(sessionKey, () => toast.add({ title: m.drop__rate_limited(), type: 'error' })),
  )
  useEffect(() => {
    client.start()
    return () => client.stop()
  }, [client])

  // Leaving the page ends running Transfers for good; let the browser ask first.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (client.hasOpenTransfers()) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [client])

  const state = useSyncExternalStore(client.subscribe, client.getState, client.getState)
  return { client, ...state }
}
