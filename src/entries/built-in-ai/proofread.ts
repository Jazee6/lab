export type Segment =
  | { kind: 'text'; text: string }
  | { kind: 'correction'; original: string; correction: string; types: readonly CorrectionType[] }

/**
 * Splits the proofread input into unchanged text and corrections, in order. Corrections that are
 * out of range or overlap an earlier one are ignored.
 */
export function toSegments(input: string, corrections: readonly ProofreadCorrection[]): Segment[] {
  const sorted = corrections
    .filter((c) => c.startIndex >= 0 && c.endIndex >= c.startIndex && c.endIndex <= input.length)
    .toSorted((a, b) => a.startIndex - b.startIndex)
  const segments: Segment[] = []
  let cursor = 0
  for (const c of sorted) {
    if (c.startIndex < cursor) continue
    if (c.startIndex > cursor)
      segments.push({ kind: 'text', text: input.slice(cursor, c.startIndex) })
    segments.push({
      kind: 'correction',
      original: input.slice(c.startIndex, c.endIndex),
      correction: c.correction,
      types: c.types ?? [],
    })
    cursor = c.endIndex
  }
  if (cursor < input.length) segments.push({ kind: 'text', text: input.slice(cursor) })
  return segments
}

/** The input with every correction applied. */
export function applyAll(segments: readonly Segment[]): string {
  return segments.map((s) => (s.kind === 'text' ? s.text : s.correction)).join('')
}
