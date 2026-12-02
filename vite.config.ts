import { cloudflare } from '@cloudflare/vite-plugin'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

import { paraglideOptions } from './src/shared/i18n/options.ts'

/**
 * Prerendering boots the Worker with its bindings, and the AI binding's remote proxy session is
 * never closed, so `vite build` would hang after writing everything. Exit once the app is built.
 */
const exitAfterBuild: Plugin = {
  name: 'lab:exit-after-build',
  apply: 'build',
  // After TanStack Start's own post-order buildApp, which prerenders.
  enforce: 'post',
  buildApp: {
    order: 'post',
    handler: async () => {
      setTimeout(() => process.exit(0), 100)
    },
  },
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    paraglideVitePlugin(paraglideOptions),
    cloudflare({
      viteEnvironment: { name: 'ssr' },
    }),
    tailwindcss(),
    tanstackStart({
      // Public pages don't vary per request, so they ship as static assets the Worker never sees.
      // /p is owner-only and must stay dynamic behind Access.
      prerender: {
        enabled: true,
        crawlLinks: true,
        autoSubfolderIndex: false,
        filter: ({ path }) => !/^\/(zh\/)?p(\/|$)/.test(path),
      },
      pages: [{ path: '/' }, { path: '/zh' }],
    }),
    react({ compiler: true }),
    exitAfterBuild,
  ],
})
