import * as v from 'valibot'

import type { Payload, PayloadKind } from './payload'

/**
 * Form description of each payload kind: which fields to show and how to validate them.
 * Validation messages are error codes (see `ErrorCode`); the page maps them to localized text,
 * which keeps this module free of generated i18n code so `bun test` can import it.
 */

export type ErrorCode =
  | 'required'
  | 'invalid_email'
  | 'invalid_phone'
  | 'invalid_url'
  | 'invalid_latitude'
  | 'invalid_longitude'
  | 'invalid_date'
  | 'end_before_start'

export type FieldType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'tel'
  | 'url'
  | 'password'
  | 'datetime'
  | 'checkbox'
  | 'select'
  | 'number'

export type FieldName =
  | 'text'
  | 'ssid'
  | 'security'
  | 'password'
  | 'hidden'
  | 'name'
  | 'phone'
  | 'email'
  | 'org'
  | 'title'
  | 'url'
  | 'to'
  | 'subject'
  | 'body'
  | 'message'
  | 'latitude'
  | 'longitude'
  | 'start'
  | 'end'
  | 'location'
  | 'description'

export type FieldSpec = { name: FieldName; type: FieldType; options?: readonly string[] }

type Values = Record<string, string | boolean>

const required = () => v.pipe(v.string(), v.trim(), v.nonEmpty('required'))
const optional = () => v.string()
const PHONE = /^\+?[\d\s\-().]{3,}$/
const phone = () =>
  v.pipe(v.string(), v.trim(), v.nonEmpty('required'), v.regex(PHONE, 'invalid_phone'))
const optionalPhone = () =>
  v.union(
    [v.literal(''), v.pipe(v.string(), v.trim(), v.regex(PHONE, 'invalid_phone'))],
    'invalid_phone',
  )
const optionalEmail = () =>
  v.union([v.literal(''), v.pipe(v.string(), v.trim(), v.email('invalid_email'))], 'invalid_email')
const optionalUrl = () =>
  v.union([v.literal(''), v.pipe(v.string(), v.trim(), v.url('invalid_url'))], 'invalid_url')
const coordinate = (limit: number, code: ErrorCode) =>
  v.pipe(
    v.string(),
    v.trim(),
    v.nonEmpty('required'),
    v.regex(/^-?\d+(\.\d+)?$/, code),
    v.check((s) => Math.abs(Number(s)) <= limit, code),
  )
const datetime = () =>
  v.pipe(
    v.string(),
    v.nonEmpty('required'),
    v.check((s) => !Number.isNaN(new Date(s).getTime()), 'invalid_date'),
  )

export const TEMPLATES = {
  text: {
    fields: [{ name: 'text', type: 'textarea' }],
    defaults: { text: '' },
    schema: v.object({ text: v.pipe(v.string(), v.nonEmpty('required')) }),
  },
  wifi: {
    fields: [
      { name: 'ssid', type: 'text' },
      { name: 'security', type: 'select', options: ['WPA', 'WEP', 'nopass'] },
      { name: 'password', type: 'password' },
      { name: 'hidden', type: 'checkbox' },
    ],
    defaults: { ssid: '', security: 'WPA', password: '', hidden: false },
    schema: v.pipe(
      v.object({
        ssid: v.pipe(v.string(), v.nonEmpty('required')),
        security: v.picklist(['WPA', 'WEP', 'nopass']),
        password: v.string(),
        hidden: v.boolean(),
      }),
      v.forward(
        v.partialCheck(
          [['security'], ['password']],
          (i) => i.security === 'nopass' || i.password !== '',
          'required',
        ),
        ['password'],
      ),
    ),
  },
  vcard: {
    fields: [
      { name: 'name', type: 'text' },
      { name: 'phone', type: 'tel' },
      { name: 'email', type: 'email' },
      { name: 'org', type: 'text' },
      { name: 'title', type: 'text' },
      { name: 'url', type: 'url' },
    ],
    defaults: { name: '', phone: '', email: '', org: '', title: '', url: '' },
    schema: v.object({
      name: required(),
      phone: optionalPhone(),
      email: optionalEmail(),
      org: optional(),
      title: optional(),
      url: optionalUrl(),
    }),
  },
  email: {
    fields: [
      { name: 'to', type: 'email' },
      { name: 'subject', type: 'text' },
      { name: 'body', type: 'textarea' },
    ],
    defaults: { to: '', subject: '', body: '' },
    schema: v.object({
      to: v.pipe(v.string(), v.trim(), v.nonEmpty('required'), v.email('invalid_email')),
      subject: optional(),
      body: optional(),
    }),
  },
  sms: {
    fields: [
      { name: 'phone', type: 'tel' },
      { name: 'message', type: 'textarea' },
    ],
    defaults: { phone: '', message: '' },
    schema: v.object({ phone: phone(), message: optional() }),
  },
  tel: {
    fields: [{ name: 'phone', type: 'tel' }],
    defaults: { phone: '' },
    schema: v.object({ phone: phone() }),
  },
  geo: {
    fields: [
      { name: 'latitude', type: 'number' },
      { name: 'longitude', type: 'number' },
    ],
    defaults: { latitude: '', longitude: '' },
    schema: v.object({
      latitude: coordinate(90, 'invalid_latitude'),
      longitude: coordinate(180, 'invalid_longitude'),
    }),
  },
  event: {
    fields: [
      { name: 'title', type: 'text' },
      { name: 'start', type: 'datetime' },
      { name: 'end', type: 'datetime' },
      { name: 'location', type: 'text' },
      { name: 'description', type: 'textarea' },
    ],
    defaults: { title: '', start: '', end: '', location: '', description: '' },
    schema: v.pipe(
      v.object({
        title: required(),
        start: datetime(),
        end: datetime(),
        location: optional(),
        description: optional(),
      }),
      v.forward(
        v.partialCheck(
          [['start'], ['end']],
          (i) => new Date(i.end).getTime() > new Date(i.start).getTime(),
          'end_before_start',
        ),
        ['end'],
      ),
    ),
  },
} as const satisfies Record<
  PayloadKind,
  { fields: readonly FieldSpec[]; defaults: Values; schema: v.GenericSchema<Values, Values> }
>

/** Validates raw form values; returns the payload when valid, or the first error code per field. */
export function toPayload(
  kind: PayloadKind,
  values: Values,
): { ok: true; payload: Payload } | { ok: false; errors: Partial<Record<FieldName, ErrorCode>> } {
  const result = v.safeParse(TEMPLATES[kind].schema, values)
  if (result.success) return { ok: true, payload: { kind, ...result.output } as Payload }
  const errors: Partial<Record<FieldName, ErrorCode>> = {}
  for (const issue of result.issues) {
    const key = v.getDotPath(issue) as FieldName | null
    if (key && !errors[key]) errors[key] = issue.message as ErrorCode
  }
  return { ok: false, errors }
}
