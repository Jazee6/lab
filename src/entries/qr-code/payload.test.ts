import { describe, expect, test } from 'bun:test'

import {
  asWebUrl,
  encodePayload,
  localToUtcStamp,
  parsePayload,
  type Payload,
  stampToLocal,
} from './payload'
import { TEMPLATES, toPayload } from './templates'

const HOSTILE = 'a;b,c:d\\e"f\nline 你好 🎉'

const roundTrips: Payload[] = [
  { kind: 'text', text: HOSTILE },
  { kind: 'wifi', ssid: HOSTILE, security: 'WPA', password: 'p;a:s,s\\"', hidden: true },
  { kind: 'wifi', ssid: 'Cafe', security: 'WEP', password: '12345', hidden: false },
  { kind: 'wifi', ssid: 'Open', security: 'nopass', password: '', hidden: false },
  {
    kind: 'vcard',
    name: '张三, Jr.; \\x',
    phone: '+86 138 0000 0000',
    email: 'a@example.com',
    org: 'Acme; Inc',
    title: 'Line1\nLine2',
    url: 'https://example.com/a?b=1,2',
  },
  { kind: 'email', to: 'a@example.com', subject: 'Hi & bye? 100%', body: 'x+y = z\n你好' },
  { kind: 'email', to: 'a@example.com', subject: '', body: '' },
  { kind: 'sms', phone: '+1 555 0100', message: 'time: 10:30; ok?' },
  { kind: 'tel', phone: '+1-555-0100' },
  { kind: 'geo', latitude: '-33.8688', longitude: '151.2093' },
  {
    kind: 'event',
    title: 'Launch; v2, final',
    start: '2026-11-30T09:30',
    end: '2026-11-30T11:00',
    location: 'Room 1, HQ',
    description: 'Bring:\n- laptop',
  },
]

describe('encode → parse round trip', () => {
  test.each(roundTrips.map((p) => [p.kind, p] as const))('%s', (_, payload) => {
    expect(parsePayload(encodePayload(payload))).toEqual(payload)
  })
})

describe('encoding details', () => {
  test('WiFi escapes special characters with a backslash', () => {
    expect(
      encodePayload({ kind: 'wifi', ssid: 'a;b', security: 'WPA', password: 'c:d', hidden: false }),
    ).toBe('WIFI:T:WPA;S:a\\;b;P:c\\:d;;')
  })

  test('vCard and VEVENT use CRLF line endings', () => {
    const card = encodePayload(roundTrips[4] as Payload)
    expect(card.split('\r\n')[0]).toBe('BEGIN:VCARD')
    expect(card).not.toMatch(/[^\r]\n/)
  })

  test('mailto encodes spaces as %20, not +', () => {
    expect(encodePayload({ kind: 'email', to: 'a@b.co', subject: 'a b', body: '' })).toBe(
      'mailto:a@b.co?subject=a%20b',
    )
  })

  test('event times are written in UTC', () => {
    const local = '2026-11-30T09:30'
    const d = new Date(local)
    const expected = d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '')
    expect(localToUtcStamp(local)).toBe(expected)
    expect(stampToLocal(expected)).toBe(local)
  })
})

describe('parsing foreign formats', () => {
  test('http(s) URLs become links; other schemes stay text', () => {
    expect(parsePayload('https://example.com/x')).toEqual({
      kind: 'url',
      url: 'https://example.com/x',
    })
    expect(parsePayload('javascript:alert(1)')).toEqual({
      kind: 'text',
      text: 'javascript:alert(1)',
    })
    expect(asWebUrl('data:text/html,hi')).toBeNull()
  })

  test('lower-case schemes and sms: URIs', () => {
    expect(parsePayload('TEL:123')).toEqual({ kind: 'tel', phone: '123' })
    expect(parsePayload('sms:+123?body=hello')).toEqual({
      kind: 'sms',
      phone: '+123',
      message: 'hello',
    })
  })

  test('vCard with parameters, folding and LF endings', () => {
    const card =
      'BEGIN:VCARD\nVERSION:3.0\nN:Doe;John;;;\nTEL;TYPE=CELL:+1 555\nEMAIL;TYPE=INTERNET:jo\n hn@example.com\nEND:VCARD'
    expect(parsePayload(card)).toMatchObject({
      kind: 'vcard',
      name: 'John Doe',
      phone: '+1 555',
      email: 'john@example.com',
    })
  })

  test('WiFi without a type is an open network', () => {
    expect(parsePayload('WIFI:S:Guest;;')).toEqual({
      kind: 'wifi',
      ssid: 'Guest',
      security: 'nopass',
      password: '',
      hidden: false,
    })
  })

  test('malformed structured text falls back to plain text', () => {
    expect(parsePayload('WIFI:nonsense')).toEqual({ kind: 'text', text: 'WIFI:nonsense' })
    expect(parsePayload('geo:north')).toEqual({ kind: 'text', text: 'geo:north' })
  })
})

describe('form validation', () => {
  test('every template accepts its round-trip sample', () => {
    for (const p of roundTrips) {
      const { kind, ...values } = p
      expect(toPayload(kind, values)).toEqual({ ok: true, payload: p })
    }
  })

  test('empty defaults report required fields', () => {
    expect(toPayload('text', TEMPLATES.text.defaults)).toEqual({
      ok: false,
      errors: { text: 'required' },
    })
    expect(toPayload('wifi', TEMPLATES.wifi.defaults)).toMatchObject({
      ok: false,
      errors: { ssid: 'required' },
    })
  })

  test('WiFi password is required unless the network is open', () => {
    const base = { ssid: 'x', password: '', hidden: false }
    expect(toPayload('wifi', { ...base, security: 'WPA' })).toEqual({
      ok: false,
      errors: { password: 'required' },
    })
    expect(toPayload('wifi', { ...base, security: 'nopass' }).ok).toBe(true)
  })

  test('coordinates, email and event order are checked', () => {
    expect(toPayload('geo', { latitude: '91', longitude: '0' })).toEqual({
      ok: false,
      errors: { latitude: 'invalid_latitude' },
    })
    expect(toPayload('email', { to: 'nope', subject: '', body: '' })).toEqual({
      ok: false,
      errors: { to: 'invalid_email' },
    })
    expect(
      toPayload('event', {
        title: 't',
        start: '2026-11-30T10:00',
        end: '2026-11-30T09:00',
        location: '',
        description: '',
      }),
    ).toEqual({ ok: false, errors: { end: 'end_before_start' } })
  })
})
