import { createMiddleware } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'

import { isOwnerRequest } from './owner.server'

/**
 * Attach to every server function of a Private entry:
 * `createServerFn().middleware([ownerOnly]).handler(...)`.
 * Server functions are served from /_serverFn/*, which Cloudflare Access does not cover,
 * so this check is the only line of defence for Private data.
 */
export const ownerOnly = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  if (!(await isOwnerRequest(getRequest()))) {
    setResponseStatus(401)
    throw new Error('Unauthorized')
  }
  return next({ context: { isOwner: true as const } })
})
