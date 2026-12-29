import { createRootRoute, HeadContent, Outlet, ScriptOnce, Scripts } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { SiteHeader } from '@/shared/components/site-header'
import { themeScript } from '@/shared/components/theme'
import { localeScript } from '@/shared/i18n/redirect'
import { getPublicEntries } from '@/shared/registry/functions'
import { Toaster } from '@/shared/ui/toast'

import appCss from '@/styles.css?url'

export const Route = createRootRoute({
  loader: () => getPublicEntries(),
  // Fixed at build time and already in the HTML, so navigating never asks the Worker again.
  staleTime: Infinity,
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: m.site_title() },
      { name: 'description', content: m.site_description() },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'icon', href: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang={getLocale()} suppressHydrationWarning>
      <head>
        <ScriptOnce>{localeScript}</ScriptOnce>
        <ScriptOnce>{themeScript}</ScriptOnce>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function RootLayout() {
  const entries = Route.useLoaderData()
  return (
    <Toaster>
      <div className="flex min-h-svh flex-col">
        <SiteHeader entries={entries} />
        <main className="flex flex-1 flex-col">
          <Outlet />
        </main>
      </div>
    </Toaster>
  )
}
