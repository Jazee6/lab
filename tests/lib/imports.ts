import path from 'node:path'

export const ROOT = path.resolve(import.meta.dir, '../..')
export const SRC = path.join(ROOT, 'src')

const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\w*\s{},$]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g

/** Module specifiers of all static, re-export and dynamic imports (type-only imports included). */
export function importSpecifiers(source: string): string[] {
  return [...source.matchAll(IMPORT_RE)].map((m) => (m[1] ?? m[2]) as string)
}

/** Absolute path for project-internal specifiers (`@/…` or relative); null for packages. */
export function resolveSpecifier(fromFile: string, specifier: string): string | null {
  if (specifier.startsWith('@/')) return path.join(SRC, specifier.slice(2))
  if (specifier.startsWith('.')) return path.resolve(path.dirname(fromFile), specifier)
  return null
}

/**
 * Every `createServerFn(...)` call must have `.middleware([ownerOnly, ...])` before `.handler(`.
 * Returns the number of server functions that are missing it.
 */
export function unguardedServerFns(source: string): number {
  let missing = 0
  for (const match of source.matchAll(/\bcreateServerFn\s*\(/g)) {
    const rest = source.slice(match.index)
    const end = rest.indexOf('.handler(')
    const chain = end === -1 ? rest : rest.slice(0, end)
    if (!/\.middleware\(\s*\[\s*ownerOnly\b/.test(chain)) missing++
  }
  return missing
}
