/** How much of the origin's storage is used, and how much it may use. */
export type Quota = { usage: number; quota: number }

export async function estimateQuota(): Promise<Quota | null> {
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate()
    return { usage, quota }
  } catch {
    return null
  }
}

/** Asks the browser not to evict downloaded Models when space runs low. */
export async function persistStorage(): Promise<void> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    // Not available: storage stays best-effort.
  }
}

export function formatBytes(bytes: number, locale: string): string {
  const gb = bytes / 1e9
  const format = (value: number, unit: string, digits: number) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value) +
    ' ' +
    unit
  return gb >= 1 ? format(gb, 'GB', 1) : format(bytes / 1e6, 'MB', 0)
}
