import { useForm } from '@tanstack/react-form'
import { PlusIcon, SendIcon } from 'lucide-react'
import * as v from 'valibot'

import { m } from '@/paraglide/messages.js'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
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

import { sessionKeyFromInput } from './crypto'
import entry from './entry'
import { RecentList } from './recent-list'

const LinkSchema = v.object({
  link: v.pipe(
    v.string(),
    v.check((s) => sessionKeyFromInput(s) !== null, 'invalid_link'),
  ),
})

export function Landing({
  title,
  onOpen,
  onNewSession,
}: {
  title: string
  onOpen: (sessionKey: string) => void
  onNewSession: () => void
}) {
  const form = useForm({
    defaultValues: { link: '' },
    validators: { onSubmit: LinkSchema },
    onSubmit: ({ value }) => {
      const key = sessionKeyFromInput(value.link)
      if (key) onOpen(key)
    },
  })

  return (
    <>
      <PageTitle
        title={title}
        icon={entryIcons[entry.icon]}
        action={
          <Button onClick={onNewSession}>
            <PlusIcon data-icon="inline-start" />
            {m.drop__new_session()}
          </Button>
        }
      />
      <div className="flex flex-1 flex-col gap-6">
        <Empty className="min-h-80 border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SendIcon />
            </EmptyMedia>
            <EmptyTitle>{m.drop__landing_title()}</EmptyTitle>
            <EmptyDescription>{m.drop__landing_description()}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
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
                      <FieldLabel htmlFor="drop-link" className="sr-only">
                        {m.drop__open_label()}
                      </FieldLabel>
                      <InputGroup>
                        <InputGroupInput
                          id="drop-link"
                          autoComplete="off"
                          placeholder={m.drop__open_placeholder()}
                          value={field.state.value}
                          aria-invalid={invalid || undefined}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton type="submit">{m.drop__open()}</InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                      {invalid && <FieldError>{m.drop__error_invalid_link()}</FieldError>}
                    </Field>
                  )
                }}
              </form.Field>
            </form>
          </EmptyContent>
        </Empty>
        <RecentList onOpen={onOpen} />
      </div>
    </>
  )
}
