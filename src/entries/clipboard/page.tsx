import { ClientOnly, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

import { getLocale } from '@/paraglide/runtime.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Skeleton } from '@/shared/ui/skeleton'

import { BoardView } from './board-view'
import { isBoardKey, newBoardKey } from './crypto'
import entry from './entry'
import { Landing } from './landing'
import { readRecent, rememberBoard } from './recent-boards'

export function ClipboardPage() {
  const hash = useLocation({ select: (l) => l.hash })
  const navigate = useNavigate()
  const boardKey = isBoardKey(hash) ? hash : null
  const title = entry.title[getLocale()]

  const open = (key: string) => void navigate({ to: '.', hash: key })

  useEffect(() => {
    if (hash !== '') return
    // Revisiting /clipboard reopens the Board this device used last.
    const last = readRecent()[0]
    if (last) void navigate({ to: '.', hash: last.key, replace: true })
  }, [hash, navigate])

  useEffect(() => {
    if (boardKey) rememberBoard(boardKey)
  }, [boardKey])

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      {/* The Board Key is in the URL fragment, which only the browser can see. */}
      <ClientOnly
        fallback={
          <>
            <PageTitle title={title} icon={entryIcons[entry.icon]} />
            <Skeleton className="h-64 w-full" />
          </>
        }
      >
        {boardKey ? (
          <BoardView
            key={boardKey}
            title={title}
            boardKey={boardKey}
            onOpen={open}
            onNewBoard={() => open(newBoardKey())}
          />
        ) : (
          <Landing title={title} onOpen={open} onNewBoard={() => open(newBoardKey())} />
        )}
      </ClientOnly>
    </div>
  )
}
