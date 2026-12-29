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
 * into .generated/public (Vite's publicDir), before dev starts or the build runs; the model files the
 * site hosts itself are copied in after them. Takumi renders the
 * cards natively, so this runs on Bun here rather than inside workerd. The prerender preview reuses
 * the files the build already wrote.
 */
function seoAssets(): Plugin {
  return {
    name: 'lab:seo-assets',
    config(_, { isPreview }) {
      if (isPreview) return
      execFileSync('bun', ['scripts/seo/build.ts'], { stdio: 'inherit' })
      execFileSync('bun', ['scripts/models/fetch.ts'], { stdio: 'inherit' })
    },
  }
}

/**
 * onnxruntime-web's wasm (about 26 MiB) is over the Workers 25 MiB asset limit. transformers.js loads
 * it from jsDelivr at runtime (ADR-0011), so the copy Vite finds through a `new URL()` fallback is
 * never fetched; drop it from the build.
 */
function dropOrtWasm(): Plugin {
  return {
    name: 'lab:drop-ort-wasm',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const name of Object.keys(bundle)) {
        if (/ort-wasm-[\w.-]+\.wasm$/.test(name)) delete bundle[name]
      }
    },
  }
}

/**
 * jSquash picks its multi-threaded AVIF, JPEG XL and OxiPNG builds only when wasm threads work, which
 * needs cross-origin isolation this site doesn't have (ADR-0013). Those builds spawn nested workers
 * that also trip a Vite build bug, so they're swapped for a stub and never bundled.
 */
function jsquashSingleThread(): Plugin {
  const stub = '\0jsquash-single-thread'
  return {
    name: 'lab:jsquash-single-thread',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer?.includes('/@jsquash/')) return null
      return /(_mt(_simd)?\.js|pkg-parallel\/squoosh_oxipng\.js)$/.test(source) ? stub : null
    },
    load(id) {
      if (id !== stub) return null
      return [
        "const fail = () => { throw new Error('jSquash multi-threading is disabled') }",
        'export default fail',
        'export const initThreadPool = fail',
        'export const optimise = fail',
        'export const optimise_raw = fail',
      ].join('\n')
    },
  }
}

export default defineConfig(({ isPreview }) => ({
  resolve: {
    tsconfigPaths: true,
    // transformers.js imports onnxruntime-web/webgpu and ppu-paddle-ocr the bare package; one copy of
    // the runtime serves both, so they share a single wasm and WebGPU device (ADR-0012).
    alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/webgpu' }],
  },
  publicDir: '.generated/public',
  // Vite's dependency optimizer breaks jSquash's `new URL('*.wasm', import.meta.url)` in dev.
  optimizeDeps: {
    exclude: [
      '@jsquash/avif',
      '@jsquash/jpeg',
      '@jsquash/jxl',
      '@jsquash/oxipng',
      '@jsquash/png',
      '@jsquash/resize',
      '@jsquash/webp',
    ],
  },
  // The Local AI inference worker loads onnxruntime-web, which code-splits with dynamic imports.
  worker: { format: 'es', plugins: () => [dropOrtWasm(), jsquashSingleThread()] },
  plugins: [
    seoAssets(),
    jsquashSingleThread(),
    dropOrtWasm(),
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
