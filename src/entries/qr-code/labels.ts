import { m } from '@/paraglide/messages.js'

import type { Parsed, WifiSecurity } from './payload'
import type { ColorIssue } from './render'
import type { ErrorCode, FieldName } from './templates'

export const kindLabel: Record<Parsed['kind'], () => string> = {
  text: m.qr_code__kind_text,
  url: m.qr_code__kind_url,
  wifi: m.qr_code__kind_wifi,
  vcard: m.qr_code__kind_vcard,
  email: m.qr_code__kind_email,
  sms: m.qr_code__kind_sms,
  tel: m.qr_code__kind_tel,
  geo: m.qr_code__kind_geo,
  event: m.qr_code__kind_event,
}

export const fieldLabel: Record<FieldName, () => string> = {
  text: m.qr_code__field_text,
  ssid: m.qr_code__field_ssid,
  security: m.qr_code__field_security,
  password: m.qr_code__field_password,
  hidden: m.qr_code__field_hidden,
  name: m.qr_code__field_name,
  phone: m.qr_code__field_phone,
  email: m.qr_code__field_email,
  org: m.qr_code__field_org,
  title: m.qr_code__field_title,
  url: m.qr_code__field_url,
  to: m.qr_code__field_to,
  subject: m.qr_code__field_subject,
  body: m.qr_code__field_body,
  message: m.qr_code__field_message,
  latitude: m.qr_code__field_latitude,
  longitude: m.qr_code__field_longitude,
  start: m.qr_code__field_start,
  end: m.qr_code__field_end,
  location: m.qr_code__field_location,
  description: m.qr_code__field_description,
}

export const securityLabel: Record<WifiSecurity, () => string> = {
  WPA: m.qr_code__security_wpa,
  WEP: m.qr_code__security_wep,
  nopass: m.qr_code__security_nopass,
}

export const errorLabel: Record<ErrorCode, () => string> = {
  required: m.qr_code__error_required,
  invalid_email: m.qr_code__error_invalid_email,
  invalid_phone: m.qr_code__error_invalid_phone,
  invalid_url: m.qr_code__error_invalid_url,
  invalid_latitude: m.qr_code__error_invalid_latitude,
  invalid_longitude: m.qr_code__error_invalid_longitude,
  invalid_date: m.qr_code__error_invalid_date,
  end_before_start: m.qr_code__error_end_before_start,
}

export const colorIssueLabel: Record<ColorIssue, () => string> = {
  invalid_color: m.qr_code__check_invalid_color,
  inverted: m.qr_code__check_inverted,
  low_contrast: m.qr_code__check_low_contrast,
}

/** Localizes the error codes the valibot schemas use as messages. */
export const localizeErrors = (errors: unknown[]) =>
  errors.flatMap((e) => {
    const code = typeof e === 'string' ? e : (e as { message?: string } | undefined)?.message
    return code ? [{ message: errorLabel[code as ErrorCode]?.() ?? code }] : []
  })
