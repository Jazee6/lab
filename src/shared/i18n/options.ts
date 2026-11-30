import type { CompilerOptions } from '@inlang/paraglide-js'

export const LOCALE_COOKIE = 'PARAGLIDE_LOCALE'

/** Shared by vite.config.ts and scripts/codegen.ts so dev, build and CI generate the same runtime. */
export const paraglideOptions = {
  project: './project.inlang',
  outdir: './src/paraglide',
  outputStructure: 'message-modules',
  emitTsDeclarations: true,
  cookieName: LOCALE_COOKIE,
  strategy: ['url', 'cookie', 'baseLocale'],
  urlPatterns: [
    {
      pattern: '/:path(.*)?',
      // Order matters: the /zh pattern must come before the unprefixed English fallback.
      localized: [
        ['zh', '/zh/:path(.*)?'],
        ['en', '/:path(.*)?'],
      ],
    },
  ],
} satisfies CompilerOptions
