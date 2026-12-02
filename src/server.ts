import handler, { createServerEntry } from '@tanstack/react-start/server-entry'
import { env } from 'cloudflare:workers'

import {
  handleClipboardSocket,
  SOCKET_PREFIX as CLIPBOARD_SOCKET_PREFIX,
} from './entries/clipboard/worker'
import { handleDropSocket, SOCKET_PREFIX as DROP_SOCKET_PREFIX } from './entries/drop/worker'
import { paraglideMiddleware } from './paraglide/server.js'
import { preferredLocaleRedirect } from './shared/i18n/redirect'

// Durable Object classes must be exported from the Worker's main module.
export { ClipboardBoard } from './entries/clipboard/worker'
export { DropSession } from './entries/drop/worker'

export default createServerEntry({
  fetch(request, opts) {
    // WebSocket upgrades bypass TanStack Start, which can't hand back a 101 response.
    const { pathname } = new URL(request.url)
    if (pathname.startsWith(CLIPBOARD_SOCKET_PREFIX)) return handleClipboardSocket(request, env)
    if (pathname.startsWith(DROP_SOCKET_PREFIX)) return handleDropSocket(request, env)
    const redirect = preferredLocaleRedirect(request)
    if (redirect) return redirect
    // Pass the original request on: the router's rewrite already strips the locale prefix.
    return paraglideMiddleware(request, () => handler.fetch(request, opts))
  },
})
