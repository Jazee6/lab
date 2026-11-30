import handler, { createServerEntry } from '@tanstack/react-start/server-entry'

import { paraglideMiddleware } from './paraglide/server.js'
import { preferredLocaleRedirect } from './shared/i18n/redirect'

export default createServerEntry({
  fetch(request, opts) {
    const redirect = preferredLocaleRedirect(request)
    if (redirect) return redirect
    // Pass the original request on: the router's rewrite already strips the locale prefix.
    return paraglideMiddleware(request, () => handler.fetch(request, opts))
  },
})
