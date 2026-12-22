type Span = { top: number; bottom: number }

/**
 * Which row the reader is on, from the scroll position alone; null at the very top. The reading line
 * slides from the top of the visible area to its bottom as the page scrolls, so the first and last
 * rows both get their turn.
 */
export function followedRow(
  rows: Span[],
  view: Span & { scrolled: number; scrollable: number },
): number | null {
  if (rows.length === 0 || view.scrollable <= 0 || view.scrolled < 8) return null
  const progress = Math.min(view.scrolled / view.scrollable, 1)
  const line = view.top + (view.bottom - view.top) * progress
  const distances = rows.map((row) => Math.max(row.top - line, line - row.bottom, 0))
  return distances.indexOf(Math.min(...distances))
}
