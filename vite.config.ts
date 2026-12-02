import { execFileSync } from 'node:child_process'

import { cloudflare } from '@cloudflare/vite-plugin'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

import { paraglideOptions } from './src/shared/i18n/options.ts'

/**
 * Social cards, icons, robots.txt, sitemap.xml and llms.txt are generated from the entry registry
 * into .generated/public (Vite's publicDir), before dev starts or the build runs. Takumi renders the
 * cards natively, so this runs on Bun here rather than inside workerd. The prerender preview reuses
 * the files the build already wrote.
 */
function seoAssets(): Plugin {
  return {
    name: 'lab:seo-assets',
    config(_, { isPreview }) {
      if (!isPreview) execFileSync('bun', ['scripts/seo/build.ts'], { stdio: 'inherit' })
    },
  }
}

export default defineConfig(({ isPreview }) => ({
  resolve: { tsconfigPaths: true },
  publicDir: '.generated/public',
  plugins: [
    seoAssets(),
    paraglideVitePlugin(paraglideOptions),
    cloudflare({
      viteEnvironment: { name: 'ssr' },
      // Prerendering (run by `vite build` through a preview server) only renders public pages, which
      // never touch remote bindings (AI). Keeping them local there means CI needs no Cloudflare
      // credentials (ADR-0005). `vite dev` still uses the real AI binding.
      remoteBindings: !isPreview,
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
  ],
}))
