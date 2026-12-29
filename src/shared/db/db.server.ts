import { env } from 'cloudflare:workers'
import { drizzle } from 'drizzle-orm/d1'

/** Entries import their own tables from `schema.ts` and query through this instance. */
export function getDb() {
  return drizzle(env.DB)
}
