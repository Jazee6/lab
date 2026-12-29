import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { cn } from '@/shared/lib/utils'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Skeleton } from '@/shared/ui/skeleton'

import { callsignText } from './callsign'
import { type Board, getLeaderboard } from './functions'
import { getSaved } from './store'

/** The Daily Canyon's best Flights; a new `key` loads them again. */
export function Leaderboard({ day }: { day: string }) {
  const [board, setBoard] = useState<Board | 'failed' | null>(null)
  const load = () => getLeaderboard({ data: { day, player: getSaved().player } })

  useEffect(() => {
    let stale = false
    getLeaderboard({ data: { day, player: getSaved().player } }).then(
      (loaded) => !stale && setBoard(loaded),
      () => !stale && setBoard('failed'),
    )
    return () => {
      stale = true
    }
  }, [day])

  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-heading font-medium">{m.canyon_glider__leaderboard()}</h2>
        <span className="text-muted-foreground text-sm tabular-nums">{day}</span>
      </div>
      {board === null ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-7" />
          ))}
        </div>
      ) : board === 'failed' ? (
        <div className="text-muted-foreground flex flex-col items-start gap-3 text-sm">
          {m.canyon_glider__board_failed()}
          <Button variant="outline" size="sm" onClick={() => void load().then(setBoard, () => {})}>
            {m.canyon_glider__retry()}
          </Button>
        </div>
      ) : board.rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{m.canyon_glider__board_empty()}</p>
      ) : (
        <ol className="-mx-2 flex max-h-72 flex-col overflow-y-auto text-sm">
          {board.rows.map((row, i) => (
            <Row key={i} rank={i + 1} {...row} name={callsignText(row.callsign, getLocale())} />
          ))}
          {board.you && !board.rows.some((row) => row.you) && (
            <Row rank={board.you.rank} score={board.you.score} name={m.canyon_glider__you()} you />
          )}
        </ol>
      )}
    </section>
  )
}

function Row({
  rank,
  name,
  score,
  you,
}: {
  rank: number
  name: string
  score: number
  you: boolean
}) {
  return (
    <li
      className={cn('flex items-center gap-3 rounded-lg px-2 py-1', you && 'bg-foreground/10')}
      aria-current={you || undefined}
    >
      <span className="text-muted-foreground w-7 shrink-0 text-end tabular-nums">{rank}</span>
      <span className="truncate">{name}</span>
      {you && name !== m.canyon_glider__you() && (
        <Badge variant="secondary">{m.canyon_glider__you()}</Badge>
      )}
      <span className="ms-auto tabular-nums">{score.toLocaleString(getLocale())}</span>
    </li>
  )
}
