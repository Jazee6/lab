import { ClientOnly, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

import { getLocale } from '@/paraglide/runtime.js'
import { EntryPage } from '@/shared/components/entry-page'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Skeleton } from '@/shared/ui/skeleton'

import { isSessionKey, newSessionKey } from './crypto'
import entry from './entry'
import { Landing } from './landing'
import { readRecent, rememberSession } from './recent-sessions'
import { SessionView } from './session-view'

export function DropPage() {
  const hash = useLocation({ select: (l) => l.hash })
  const navigate = useNavigate()
  const sessionKey = isSessionKey(hash) ? hash : null
  const title = entry.title[getLocale()]

  const open = (key: string) => void navigate({ to: '.', hash: key })

  useEffect(() => {
    if (hash !== '') return
    // Revisiting /drop reopens the Session this device used last.
    const last = readRecent()[0]
    if (last) void navigate({ to: '.', hash: last.key, replace: true })
  }, [hash, navigate])

  useEffect(() => {
    if (sessionKey) rememberSession(sessionKey)
  }, [sessionKey])

  return (
    <EntryPage>
      {/* The Session Key is in the URL fragment, which only the browser can see. */}
      <ClientOnly
        fallback={
          <>
            <PageTitle title={title} icon={entryIcons[entry.icon]} />
            <Skeleton className="min-h-80 flex-1" />
          </>
        }
      >
        {sessionKey ? (
          <SessionView
            key={sessionKey}
            title={title}
            sessionKey={sessionKey}
            onOpen={open}
            onNewSession={() => open(newSessionKey())}
          />
        ) : (
          <Landing title={title} onOpen={open} onNewSession={() => open(newSessionKey())} />
        )}
      </ClientOnly>
    </EntryPage>
  )
}
