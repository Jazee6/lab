const DAY_MS = 24 * 60 * 60 * 1000
/** A Flight that took off before midnight may still land on the day's Leaderboard. */
const GRACE_MS = 10 * 60 * 1000
const KEEP_DAYS = 30

/** The UTC date, which is also the Daily Canyon's seed. */
export const utcDay = (now: number = Date.now()) => new Date(now).toISOString().slice(0, 10)

/** Whether the Leaderboard of `day` still takes Flights. */
export const isOpen = (day: string, now: number = Date.now()) =>
  day === utcDay(now) || day === utcDay(now - GRACE_MS)

/** Leaderboards before this day are deleted. */
export const oldestKept = (now: number = Date.now()) => utcDay(now - KEEP_DAYS * DAY_MS)

/** Fit for a URL and for sharing by hand. */
export function randomSeed(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (byte) => letters[byte % letters.length],
  ).join('')
}

export const parseSeed = (value: unknown) =>
  typeof value === 'string' && /^[a-z0-9-]{1,24}$/.test(value) ? value : undefined
