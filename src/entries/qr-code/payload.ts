/**
 * Payload formats a QR code can carry, and the conversion between structured fields and the
 * encoded text. Pure module: no DOM, no wasm, so `bun test` can exercise every format.
 */

export type WifiSecurity = 'WPA' | 'WEP' | 'nopass'

export type Payload =
  | { kind: 'text'; text: string }
  | { kind: 'wifi'; ssid: string; security: WifiSecurity; password: string; hidden: boolean }
  | {
      kind: 'vcard'
      name: string
      phone: string
      email: string
      org: string
      title: string
      url: string
    }
  | { kind: 'email'; to: string; subject: string; body: string }
  | { kind: 'sms'; phone: string; message: string }
  | { kind: 'tel'; phone: string }
  | { kind: 'geo'; latitude: string; longitude: string }
  | {
      kind: 'event'
      title: string
      /** Local wall-clock time as produced by `<input type="datetime-local">`, e.g. 2026-11-30T09:30. */
      start: string
      end: string
      location: string
      description: string
    }

export type PayloadKind = Payload['kind']

/** What a decoded text is recognised as: one of the generator formats, or a web link. */
export type Parsed = Payload | { kind: 'url'; url: string }

export const PAYLOAD_KINDS = [
  'text',
  'wifi',
  'vcard',
  'email',
  'sms',
  'tel',
  'geo',
  'event',
] as const satisfies readonly PayloadKind[]

// ---------------------------------------------------------------------------
// Escaping

/** WIFI: fields escape \ ; , : " with a backslash. */
const escapeWifi = (s: string) => s.replace(/[\\;,:"]/g, (c) => `\\${c}`)

/** vCard 3.0 / iCalendar TEXT values escape \ ; , and newlines. */
const escapeText = (s: string) =>
  s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n|\r|\n/g, '\\n')

const unescapeText = (s: string) =>
  s.replace(/\\([\\;,:"nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c))

/** Splits on `sep` occurrences that are not backslash-escaped. */
function splitUnescaped(s: string, sep: string): string[] {
  const parts: string[] = []
  let current = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string
    if (c === '\\' && i + 1 < s.length) {
      current += c + s[i + 1]
      i++
    } else if (c === sep) {
      parts.push(current)
      current = ''
    } else {
      current += c
    }
  }
  parts.push(current)
  return parts
}

// ---------------------------------------------------------------------------
// Time

const pad = (n: number, len = 2) => String(n).padStart(len, '0')

/** `2026-11-30T09:30` (local) → `20261130T013000Z` (UTC). */
export function localToUtcStamp(local: string): string {
  const d = new Date(local)
  if (Number.isNaN(d.getTime())) throw new RangeError(`invalid date: ${local}`)
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

/**
 * iCalendar DATE-TIME (UTC `...Z`, floating, or DATE-only) → local `YYYY-MM-DDTHH:mm`.
 * Returns null when the value is not a recognisable date.
 */
export function stampToLocal(stamp: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(stamp.trim())
  if (!m) return null
  const [, y, mo, d, h = '00', mi = '00', s = '00', z] = m
  const date = z
    ? new Date(Date.UTC(+y!, +mo! - 1, +d!, +h, +mi, +s))
    : new Date(+y!, +mo! - 1, +d!, +h, +mi, +s)
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}

// ---------------------------------------------------------------------------
// Encode

const CRLF = '\r\n'

export function encodePayload(p: Payload): string {
  switch (p.kind) {
    case 'text':
      return p.text
    case 'wifi': {
      let s = `WIFI:T:${p.security};S:${escapeWifi(p.ssid)};`
      if (p.security !== 'nopass') s += `P:${escapeWifi(p.password)};`
      if (p.hidden) s += 'H:true;'
      return s + ';'
    }
    case 'vcard': {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${escapeText(p.name)};;;;`,
        `FN:${escapeText(p.name)}`,
      ]
      if (p.org) lines.push(`ORG:${escapeText(p.org)}`)
      if (p.title) lines.push(`TITLE:${escapeText(p.title)}`)
      if (p.phone) lines.push(`TEL:${escapeText(p.phone)}`)
      if (p.email) lines.push(`EMAIL:${escapeText(p.email)}`)
      if (p.url) lines.push(`URL:${escapeText(p.url)}`)
      lines.push('END:VCARD')
      return lines.join(CRLF)
    }
    case 'email': {
      const query: string[] = []
      // URLSearchParams encodes spaces as "+", which mail clients show literally; use %20.
      if (p.subject) query.push(`subject=${encodeURIComponent(p.subject)}`)
      if (p.body) query.push(`body=${encodeURIComponent(p.body)}`)
      return `mailto:${p.to}${query.length ? `?${query.join('&')}` : ''}`
    }
    case 'sms':
      return `SMSTO:${p.phone}:${p.message}`
    case 'tel':
      return `tel:${p.phone}`
    case 'geo':
      return `geo:${p.latitude.trim()},${p.longitude.trim()}`
    case 'event': {
      const lines = [
        'BEGIN:VEVENT',
        `SUMMARY:${escapeText(p.title)}`,
        `DTSTART:${localToUtcStamp(p.start)}`,
        `DTEND:${localToUtcStamp(p.end)}`,
      ]
      if (p.location) lines.push(`LOCATION:${escapeText(p.location)}`)
      if (p.description) lines.push(`DESCRIPTION:${escapeText(p.description)}`)
      lines.push('END:VEVENT')
      return lines.join(CRLF)
    }
  }
}

// ---------------------------------------------------------------------------
// Parse

type Property = { name: string; value: string }

/** Unfolds content lines (RFC 5545 §3.1) and splits `NAME;PARAMS:value`. */
function contentLines(text: string): Property[] {
  return text
    .replace(/\r\n|\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .flatMap((line) => {
      const colon = line.indexOf(':')
      if (colon <= 0) return []
      const name = (line.slice(0, colon).split(';')[0] as string).toUpperCase()
      return [{ name, value: line.slice(colon + 1) }]
    })
}

const first = (props: Property[], name: string) =>
  unescapeText(props.find((p) => p.name === name)?.value ?? '')

function parseWifi(text: string): Parsed | null {
  const body = text.slice('WIFI:'.length)
  const fields = new Map<string, string>()
  for (const part of splitUnescaped(body, ';')) {
    const colon = part.indexOf(':')
    if (colon <= 0) continue
    fields.set(part.slice(0, colon).toUpperCase(), unescapeText(part.slice(colon + 1)))
  }
  const ssid = fields.get('S')
  if (ssid === undefined) return null
  const t = (fields.get('T') ?? '').toUpperCase()
  const security: WifiSecurity = t === 'WEP' ? 'WEP' : t === '' || t === 'NOPASS' ? 'nopass' : 'WPA'
  return {
    kind: 'wifi',
    ssid,
    security,
    password: security === 'nopass' ? '' : (fields.get('P') ?? ''),
    hidden: (fields.get('H') ?? '').toLowerCase() === 'true',
  }
}

function parseVcard(text: string): Parsed | null {
  const props = contentLines(text)
  const fn = first(props, 'FN')
  const n = props.find((p) => p.name === 'N')
  const name =
    fn ||
    (n
      ? splitUnescaped(n.value, ';')
          .slice(0, 2)
          .map(unescapeText)
          .toReversed()
          .filter(Boolean)
          .join(' ')
      : '')
  return {
    kind: 'vcard',
    name,
    phone: first(props, 'TEL'),
    email: first(props, 'EMAIL'),
    org: splitUnescaped(props.find((p) => p.name === 'ORG')?.value ?? '', ';')
      .map(unescapeText)
      .filter(Boolean)
      .join(' '),
    title: first(props, 'TITLE'),
    url: first(props, 'URL'),
  }
}

function parseEvent(text: string): Parsed | null {
  const props = contentLines(text)
  const start = stampToLocal(props.find((p) => p.name === 'DTSTART')?.value ?? '')
  if (!start) return null
  return {
    kind: 'event',
    title: first(props, 'SUMMARY'),
    start,
    end: stampToLocal(props.find((p) => p.name === 'DTEND')?.value ?? '') ?? '',
    location: first(props, 'LOCATION'),
    description: first(props, 'DESCRIPTION'),
  }
}

function parseMailto(text: string): Parsed | null {
  const rest = text.slice('mailto:'.length)
  const q = rest.indexOf('?')
  const to = decodeURIComponent(q < 0 ? rest : rest.slice(0, q))
  const params = new URLSearchParams(q < 0 ? '' : rest.slice(q + 1).replace(/\+/g, '%2B'))
  const get = (key: string) => {
    for (const [k, v] of params) if (k.toLowerCase() === key) return v
    return ''
  }
  return { kind: 'email', to, subject: get('subject'), body: get('body') }
}

function parseSms(text: string): Parsed | null {
  if (/^smsto:/i.test(text)) {
    const rest = text.slice('smsto:'.length)
    const colon = rest.indexOf(':')
    return colon < 0
      ? { kind: 'sms', phone: rest, message: '' }
      : { kind: 'sms', phone: rest.slice(0, colon), message: rest.slice(colon + 1) }
  }
  // sms:+123?body=hello
  const rest = text.slice('sms:'.length)
  const q = rest.indexOf('?')
  const phone = q < 0 ? rest : rest.slice(0, q)
  const body = q < 0 ? '' : (new URLSearchParams(rest.slice(q + 1)).get('body') ?? '')
  return { kind: 'sms', phone, message: body }
}

function parseGeo(text: string): Parsed | null {
  const m = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i.exec(text)
  return m ? { kind: 'geo', latitude: m[1] as string, longitude: m[2] as string } : null
}

/** A link is only offered for http(s) URLs: `javascript:` and friends are shown as text. */
export function asWebUrl(text: string): string | null {
  const trimmed = text.trim()
  if (!/^https?:\/\//i.test(trimmed)) return null
  try {
    const url = new URL(trimmed)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/** Recognises decoded text as one of the known formats; falls back to plain text. */
export function parsePayload(text: string): Parsed {
  const t = text.trim()
  const upper = t.slice(0, 16).toUpperCase()
  let parsed: Parsed | null = null
  try {
    if (upper.startsWith('WIFI:')) parsed = parseWifi(t)
    else if (upper.startsWith('BEGIN:VCARD')) parsed = parseVcard(t)
    else if (upper.startsWith('BEGIN:VEVENT') || upper.startsWith('BEGIN:VCALENDAR'))
      parsed = parseEvent(t)
    else if (upper.startsWith('MAILTO:')) parsed = parseMailto(t)
    else if (upper.startsWith('SMSTO:') || upper.startsWith('SMS:')) parsed = parseSms(t)
    else if (upper.startsWith('TEL:')) parsed = { kind: 'tel', phone: t.slice(4) }
    else if (upper.startsWith('GEO:')) parsed = parseGeo(t)
    else {
      const url = asWebUrl(t)
      if (url) parsed = { kind: 'url', url }
    }
  } catch {
    parsed = null
  }
  return parsed ?? { kind: 'text', text }
}
