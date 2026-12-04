import { createRouter } from '@tanstack/react-router'

import { deLocalizeUrl, localizeUrl } from './paraglide/runtime.js'
import { routeTree } from './routeTree.gen'
import { NotFound } from './shared/components/not-found'

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultNotFoundComponent: NotFound,
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url),
      output: ({ url }) => {
        const localized = localizeUrl(url)
        // Paraglide localizes "/" to "/zh/"; the canonical Chinese homepage is "/zh".
        if (localized.pathname === '/zh/') localized.pathname = '/zh'
        return localized
      },
    },
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
  interface StaticDataRouteOption {
    /** The page uses the wider max-w-5xl layout; the header widens to match. */
    wide?: boolean
  }
}
