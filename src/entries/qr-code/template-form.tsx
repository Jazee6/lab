import { useForm, useStore } from '@tanstack/react-form'
import { useEffect } from 'react'
import type * as v from 'valibot'

import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Textarea } from '@/shared/ui/textarea'

import { fieldLabel, localizeErrors, securityLabel } from './labels'
import type { Payload, PayloadKind, WifiSecurity } from './payload'
import { type FieldSpec, TEMPLATES, toPayload } from './templates'

type Values = Record<string, string | boolean>

const INPUT_TYPE: Partial<Record<FieldSpec['type'], string>> = {
  text: 'text',
  email: 'email',
  tel: 'tel',
  url: 'url',
  password: 'password',
  datetime: 'datetime-local',
  number: 'text',
}

/**
 * Form for one payload kind. Remount it (key by kind) to switch kinds. Reports the payload on
 * every change, or null while the values are invalid; errors show once a field was touched.
 */
export function TemplateForm({
  kind,
  onPayload,
}: {
  kind: PayloadKind
  onPayload: (payload: Payload | null) => void
}) {
  const template = TEMPLATES[kind]
  const schema: v.GenericSchema<Values, Values> = template.schema
  const defaultValues: Values = template.defaults
  const form = useForm({ defaultValues, validators: { onChange: schema } })
  const values = useStore(form.store, (s) => s.values)

  useEffect(() => {
    const result = toPayload(kind, values)
    onPayload(result.ok ? result.payload : null)
  }, [kind, values, onPayload])

  return (
    <FieldGroup>
      {template.fields.map((spec: FieldSpec) => (
        <form.Field key={spec.name} name={spec.name}>
          {(field) => {
            const id = `qr-${kind}-${spec.name}`
            const showErrors = field.state.meta.isTouched && !field.state.meta.isValid
            const errors = showErrors ? localizeErrors(field.state.meta.errors) : []
            if (spec.type === 'checkbox') {
              return (
                <Field orientation="horizontal">
                  <Checkbox
                    id={id}
                    checked={field.state.value === true}
                    onCheckedChange={(checked) => field.handleChange(checked === true)}
                  />
                  <FieldLabel htmlFor={id}>{fieldLabel[spec.name]()}</FieldLabel>
                </Field>
              )
            }
            return (
              <Field data-invalid={showErrors || undefined}>
                <FieldLabel htmlFor={id}>{fieldLabel[spec.name]()}</FieldLabel>
                {spec.type === 'select' ? (
                  <Select
                    items={(spec.options ?? []).map((value) => ({
                      value,
                      label: securityLabel[value as WifiSecurity]?.() ?? value,
                    }))}
                    value={String(field.state.value)}
                    onValueChange={(value) => value !== null && field.handleChange(value)}
                  >
                    <SelectTrigger id={id} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {(spec.options ?? []).map((value) => (
                          <SelectItem key={value} value={value}>
                            {securityLabel[value as WifiSecurity]?.() ?? value}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : spec.type === 'textarea' ? (
                  <Textarea
                    id={id}
                    rows={4}
                    value={String(field.state.value)}
                    aria-invalid={showErrors || undefined}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                ) : (
                  <Input
                    id={id}
                    type={INPUT_TYPE[spec.type]}
                    inputMode={spec.type === 'number' ? 'decimal' : undefined}
                    autoComplete="off"
                    value={String(field.state.value)}
                    aria-invalid={showErrors || undefined}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                )}
                <FieldError errors={errors} />
              </Field>
            )
          }}
        </form.Field>
      ))}
    </FieldGroup>
  )
}
