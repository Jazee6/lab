import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** One row per flyer and Daily Canyon: their best Flight. */
export const canyonGliderScores = sqliteTable(
  'canyon_glider_scores',
  {
    day: text().notNull(),
    /** SHA-256 of the random id the flyer's browser keeps to itself. */
    player: text().notNull(),
    callsignFirst: integer('callsign_first').notNull(),
    callsignSecond: integer('callsign_second').notNull(),
    score: integer().notNull(),
    distance: integer().notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.player] }),
    index('canyon_glider_scores_rank').on(table.day, table.score),
  ],
)
