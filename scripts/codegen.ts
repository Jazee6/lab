/**
 * Generates the files that are gitignored but needed by `bun check` and `bun test`:
 * the Paraglide runtime and the Worker binding types. Vite does both on its own during dev/build.
 */
import { compile } from '@inlang/paraglide-js'

import { paraglideOptions } from '../src/shared/i18n/options.ts'

await compile(paraglideOptions)
await Bun.$`bunx wrangler types --strict-vars=false`.quiet()
