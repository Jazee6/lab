/** File sizes with decimal units, as file managers show them. */
export function formatBytes(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)} ${units[unit]}`
}

/** Change from before to after as a signed whole percentage, e.g. -63 or +4. */
export function percentChange(before: number, after: number): number {
  if (before <= 0) return 0
  return Math.round(((after - before) / before) * 100)
}

export function formatChange(before: number, after: number, locale: string): string {
  const change = percentChange(before, after)
  return new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' }).format(change) + '%'
}
