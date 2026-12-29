import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gt, lt, sql } from 'drizzle-orm'
import * as v from 'valibot'

import { enforceRateLimit } from '@/shared/ai/rate-limit.server'
import { getDb } from '@/shared/db/db.server'

import { type Callsign, CALLSIGN_SIZES } from './callsign'
import { isOpen, oldestKept } from './days'
import { decodeRecording, MAX_RECORDING_CHARS, replay, SIM_VERSION } from './recording'
import { canyonGliderScores as scores } from './schema'

const BOARD_SIZE = 100

const day = v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/))
const player = v.pipe(v.string(), v.uuid())
const word = (size: number) => v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(size - 1))

export type BoardRow = { callsign: Callsign; score: number; distance: number; you: boolean }
export type Board = { rows: BoardRow[]; you: { rank: number; score: number } | null }
export type Submission =
  | { status: 'ranked'; rank: number; score: number }
  /** This page predates the Worker's physics. */
  | { status: 'outdated' }
  /** The day is over, or the Recording isn't one. */
  | { status: 'rejected' }

/** POST keeps the flyer's id out of URLs and logs. */
export const getLeaderboard = createServerFn({ method: 'POST' })
  .validator(v.object({ day, player: v.nullable(player) }))
  .handler(async ({ data }): Promise<Board> => {
    await enforceRateLimit('canyon-glider:board')
    const me = data.player && (await digest(data.player))
    const db = getDb()
    const [rows, mine] = await Promise.all([
      db
        .select()
        .from(scores)
        .where(eq(scores.day, data.day))
        .orderBy(desc(scores.score), asc(scores.createdAt))
        .limit(BOARD_SIZE),
      me
        ? db
            .select({ score: scores.score })
            .from(scores)
            .where(and(eq(scores.day, data.day), eq(scores.player, me)))
        : [],
    ])
    const best = mine[0]
    return {
      rows: rows.map((row) => ({
        callsign: [row.callsignFirst, row.callsignSecond],
        score: row.score,
        distance: row.distance,
        you: row.player === me,
      })),
      you: best ? { rank: await rankOf(data.day, best.score), score: best.score } : null,
    }
  })

/** Flies the Recording again and ranks what comes out; no score is taken from the browser (ADR-0015). */
export const submitFlight = createServerFn({ method: 'POST' })
  .validator(
    v.object({
      version: v.number(),
      day,
      player,
      callsign: v.tuple([word(CALLSIGN_SIZES[0]), word(CALLSIGN_SIZES[1])]),
      recording: v.pipe(v.string(), v.maxLength(MAX_RECORDING_CHARS)),
    }),
  )
  .handler(async ({ data }): Promise<Submission> => {
    await enforceRateLimit('canyon-glider')
    if (data.version !== SIM_VERSION) return { status: 'outdated' }
    const steering = decodeRecording(data.recording)
    if (!steering || !isOpen(data.day)) return { status: 'rejected' }

    const { score, distance } = replay(data.day, steering)
    const db = getDb()
    const [callsignFirst, callsignSecond] = data.callsign
    const values = { callsignFirst, callsignSecond, score, distance, createdAt: Date.now() }
    const me = await digest(data.player)
    await db.batch([
      db
        .insert(scores)
        .values({ day: data.day, player: me, ...values })
        .onConflictDoUpdate({
          target: [scores.day, scores.player],
          set: values,
          setWhere: sql`excluded.score > ${scores.score}`,
        }),
      db.delete(scores).where(lt(scores.day, oldestKept())),
    ])
    return { status: 'ranked', rank: await rankOf(data.day, score), score }
  })

async function rankOf(onDay: string, score: number): Promise<number> {
  const above = await getDb().$count(scores, and(eq(scores.day, onDay), gt(scores.score, score)))
  return above + 1
}

async function digest(id: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
