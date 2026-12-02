import { useForm } from '@tanstack/react-form'
import { MousePointer2Icon, PlusIcon } from 'lucide-react'
import * as v from 'valibot'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/shared/ui/empty'
import { Field, FieldError, FieldLabel } from '@/shared/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/shared/ui/input-group'

import { canvasKeyFromInput } from './crypto'
import { RecentList } from './recent-list'

const LinkSchema = v.object({
  link: v.pipe(
    v.string(),
    v.check((s) => canvasKeyFromInput(s) !== null, 'invalid_link'),
  ),
})

export function Landing({
  onOpen,
  onNewCanvas,
}: {
  onOpen: (canvasKey: string) => void
  onNewCanvas: () => void
}) {
  const form = useForm({
    defaultValues: { link: '' },
    validators: { onSubmit: LinkSchema },
    onSubmit: ({ value }) => {
      const key = canvasKeyFromInput(value.link)
      if (key) onOpen(key)
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MousePointer2Icon />
          </EmptyMedia>
          <EmptyTitle>{m.cursors__landing_title()}</EmptyTitle>
          <EmptyDescription>{m.cursors__landing_description()}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={onNewCanvas}>
            <PlusIcon data-icon="inline-start" />
            {m.cursors__new_canvas()}
          </Button>
          <form
            className="w-full"
            onSubmit={(e) => {
              e.preventDefault()
              void form.handleSubmit()
            }}
          >
            <form.Field name="link">
              {(field) => {
                const invalid = !field.state.meta.isValid
                return (
                  <Field data-invalid={invalid || undefined}>
                    <FieldLabel htmlFor="cursors-link" className="sr-only">
                      {m.cursors__open_label()}
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="cursors-link"
                        autoComplete="off"
                        placeholder={m.cursors__open_placeholder()}
                        value={field.state.value}
                        aria-invalid={invalid || undefined}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupButton type="submit">{m.cursors__open()}</InputGroupButton>
                      </InputGroupAddon>
                    </InputGroup>
                    {invalid && <FieldError>{m.cursors__error_invalid_link()}</FieldError>}
                  </Field>
                )
              }}
            </form.Field>
          </form>
        </EmptyContent>
      </Empty>
      <RecentList onOpen={onOpen} />
    </div>
  )
}
