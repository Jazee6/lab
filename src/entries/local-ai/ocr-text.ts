const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function cellText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (whole, name: string) => {
      if (name[0] === '#') {
        const code =
          name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole
      }
      return ENTITIES[name.toLowerCase()] ?? whole
    })
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\|/g, '\\|')
}

function tableToMarkdown(html: string): string {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
    [...row!.matchAll(/<(td|th)([^>]*)>([\s\S]*?)<\/\1>/gi)].flatMap(([, , attrs, body]) => {
      const span = Number(/colspan\s*=\s*["']?(\d+)/i.exec(attrs!)?.[1] ?? 1)
      return [cellText(body!), ...Array.from({ length: Math.max(0, span - 1) }, () => '')]
    }),
  )
  const width = Math.max(0, ...rows.map((r) => r.length))
  if (width === 0) return ''
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
  const [head, ...body] = rows
  return [line(head!), line(Array.from({ length: width }, () => '---')), ...body.map(line)].join(
    '\n',
  )
}

/** GLM-OCR writes tables as HTML; Markdown pastes better into chats and notes. */
export function tablesToMarkdown(text: string): string {
  return text.replace(/<table[^>]*>[\s\S]*?<\/table>/gi, (table) => tableToMarkdown(table))
}
