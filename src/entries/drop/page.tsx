import { ClientOnly, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

import { getLocale } from '@/paraglide/runtime.js'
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
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <h1 className="font-heading text-2xl font-semibold">{entry.title[getLocale()]}</h1>
      {/* The Session Key is in the URL fragment, which only the browser can see. */}
      <ClientOnly fallback={<Skeleton className="h-64 w-full" />}>
        {sessionKey ? (
          <SessionView
            key={sessionKey}
            sessionKey={sessionKey}
            onOpen={open}
            onNewSession={() => open(newSessionKey())}
          />
        ) : (
          <Landing onOpen={open} onNewSession={() => open(newSessionKey())} />
        )}
      </ClientOnly>
    </div>
  )
}
