/** "1.5 MB": decimal units, like the sizes operating systems show. */
export function formatBytes(bytes: number, locale: string): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
  let value = bytes
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: units[unit],
    unitDisplay: 'short',
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value)
}

/** Whole percent, never 100 before the last byte. */
export function percent(done: number, total: number): number {
  if (total <= 0) return 100
  if (done >= total) return 100
  return Math.min(99, Math.floor((done / total) * 100))
}
