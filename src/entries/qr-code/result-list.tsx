import { CopyIcon, ExternalLinkIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { Badge } from '@/shared/ui/badge'
import { Button, buttonVariants } from '@/shared/ui/button'
import { Item, ItemActions, ItemContent, ItemGroup, ItemHeader } from '@/shared/ui/item'
import { toast } from '@/shared/ui/toast'

import { fieldLabel, kindLabel, securityLabel } from './labels'
import { type Parsed, parsePayload } from './payload'
import type { ScanHit } from './scan'
import type { FieldName } from './templates'

const formatDate = (local: string) => {
  const d = new Date(local)
  return Number.isNaN(d.getTime())
    ? local
    : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** Field rows for structured payloads; plain text and links have none. */
function rows(parsed: Parsed): [string, string][] {
  if (parsed.kind === 'text' || parsed.kind === 'url') return []
  const { kind: _, ...fields } = parsed
  return Object.entries(fields).flatMap(([key, value]): [string, string][] => {
    const name = key as FieldName
    if (value === '' || value === false) return []
    if (value === true) return [[fieldLabel[name](), m.qr_code__yes()]]
    if (name === 'security') return [[fieldLabel[name](), securityLabel[value as 'WPA']()]]
    if (name === 'start' || name === 'end') return [[fieldLabel[name](), formatDate(value)]]
    return [[fieldLabel[name](), value]]
  })
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: m.qr_code__copied(), type: 'success' })
  } catch {
    toast.add({ title: m.qr_code__copy_failed(), type: 'error' })
  }
}

export function ResultList({ hits }: { hits: ScanHit[] }) {
  return (
    <ItemGroup className="gap-4">
      {hits.map((hit, i) => {
        const parsed = parsePayload(hit.text)
        const fields = rows(parsed)
        return (
          <Item key={i} variant="outline" className="flex-col items-stretch">
            <ItemHeader>
              <Badge variant="secondary">{kindLabel[parsed.kind]()}</Badge>
              <ItemActions>
                {parsed.kind === 'url' && (
                  <a
                    href={parsed.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    <ExternalLinkIcon data-icon="inline-start" />
                    {m.qr_code__open_link()}
                  </a>
                )}
                <Button variant="outline" size="sm" onClick={() => void copy(hit.text)}>
                  <CopyIcon data-icon="inline-start" />
                  {m.qr_code__copy_text()}
                </Button>
              </ItemActions>
            </ItemHeader>
            <ItemContent className="gap-3">
              {fields.length > 0 && (
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                  {fields.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="break-words whitespace-pre-wrap">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <pre
                className={
                  fields.length > 0
                    ? 'text-muted-foreground font-mono text-xs break-all whitespace-pre-wrap'
                    : 'font-sans text-sm break-all whitespace-pre-wrap'
                }
              >
                {hit.text}
              </pre>
            </ItemContent>
          </Item>
        )
      })}
    </ItemGroup>
  )
}
