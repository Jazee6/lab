import { createServerFn } from '@tanstack/react-start'
import { env } from 'cloudflare:workers'

import { enforceRateLimit } from '@/shared/ai/rate-limit.server'

/** Cloudflare MoQ relay, draft-18. The connection token is the URL path (ADR-0009). */
const RELAY_ORIGIN = 'https://draft-18.cloudflare.mediaoverquic.com'

/**
 * The relay URL with the shared publish+subscribe token, or null when it isn't configured.
 * Fetched from the browser, never during prerendering, so the token stays out of static HTML.
 */
export const getRelayUrl = createServerFn({ method: 'GET' }).handler(async () => {
  await enforceRateLimit('cursors')
  const token = (env as Env & { MOQ_RELAY_TOKEN?: string }).MOQ_RELAY_TOKEN
  return token ? `${RELAY_ORIGIN}/${token}` : null
})
