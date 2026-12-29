import { getRequest, setResponseStatus } from '@tanstack/react-start/server'
import { env } from 'cloudflare:workers'

/**
 * Call at the top of every public server function that spends money (LLM calls etc.).
 * The key is `<slug>:<client ip>`, so each entry has its own budget per visitor.
 */
export async function enforceRateLimit(slug: string): Promise<void> {
  const ip = getRequest().headers.get('cf-connecting-ip') ?? 'unknown'
  const { success } = await env.RATE_LIMITER.limit({ key: `${slug}:${ip}` })
  if (!success) {
    setResponseStatus(429)
    throw new Error('Too many requests')
  }
}

/** Gateway options for `env.AI.run(model, input, aiGatewayOptions())`. */
export function aiGatewayOptions() {
  return { gateway: { id: env.AI_GATEWAY_ID } }
}
