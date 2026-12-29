import { useForm } from '@tanstack/react-form'
import { ClipboardIcon, PlusIcon } from 'lucide-react'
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

import { boardKeyFromInput } from './crypto'
import entry from './entry'
import { RecentList } from './recent-list'

const LinkSchema = v.object({
  link: v.pipe(
    v.string(),
    v.check((s) => boardKeyFromInput(s) !== null, 'invalid_link'),
  ),
})

export function Landing({
  title,
  onOpen,
  onNewBoard,
}: {
  title: string
  onOpen: (boardKey: string) => void
  onNewBoard: () => void
}) {
  const form = useForm({
    defaultValues: { link: '' },
    validators: { onSubmit: LinkSchema },
    onSubmit: ({ value }) => {
      const key = boardKeyFromInput(value.link)
      if (key) onOpen(key)
    },
  })

  return (
    <>
      <PageTitle
        title={title}
        icon={entryIcons[entry.icon]}
        action={
          <Button onClick={onNewBoard}>
            <PlusIcon data-icon="inline-start" />
            {m.clipboard__new_board()}
          </Button>
        }
      />
      <div className="flex flex-1 flex-col gap-6">
        <Empty className="min-h-80 border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardIcon />
            </EmptyMedia>
            <EmptyTitle>{m.clipboard__landing_title()}</EmptyTitle>
            <EmptyDescription>{m.clipboard__landing_description()}</EmptyDescription>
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
                      <FieldLabel htmlFor="clipboard-link" className="sr-only">
                        {m.clipboard__open_label()}
                      </FieldLabel>
                      <InputGroup>
                        <InputGroupInput
                          id="clipboard-link"
                          autoComplete="off"
                          placeholder={m.clipboard__open_placeholder()}
                          value={field.state.value}
                          aria-invalid={invalid || undefined}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton type="submit">{m.clipboard__open()}</InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                      {invalid && <FieldError>{m.clipboard__error_invalid_link()}</FieldError>}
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
