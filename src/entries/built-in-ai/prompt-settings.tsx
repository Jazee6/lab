import { Settings2Icon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/shared/ui/drawer'
import { Field, FieldLabel } from '@/shared/ui/field'
import { InputGroupButton } from '@/shared/ui/input-group'
import { Textarea } from '@/shared/ui/textarea'

import { LanguageSelect, type ModelLanguage } from './language'

/** Settings for every Conversation: system prompt and language, in a Dialog (a Drawer on mobile). */
export function PromptSettings({
  model,
  systemPrompt,
  locked,
  onSystemPromptChange,
}: {
  model: ModelLanguage
  systemPrompt: string
  /** No changes while a reply is being written. */
  locked: boolean
  onSystemPromptChange: (systemPrompt: string) => void
}) {
  const desktop = useMediaQuery('(min-width: 48rem)')
  const trigger = (
    <InputGroupButton size="icon-sm" variant="ghost" aria-label={m.built_in_ai__settings()} />
  )
  const body = (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="prompt-system">{m.built_in_ai__system_prompt()}</FieldLabel>
        <Textarea
          id="prompt-system"
          rows={4}
          className="max-h-60"
          disabled={locked}
          placeholder={m.built_in_ai__system_prompt_placeholder()}
          value={systemPrompt}
          onChange={(e) => onSystemPromptChange(e.target.value)}
        />
      </Field>
      <LanguageSelect id="prompt-language" model={model} />
    </div>
  )

  if (desktop) {
    return (
      <Dialog>
        <DialogTrigger render={trigger}>
          <Settings2Icon />
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m.built_in_ai__settings()}</DialogTitle>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer>
      <DrawerTrigger render={trigger}>
        <Settings2Icon />
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{m.built_in_ai__settings()}</DrawerTitle>
        </DrawerHeader>
        <div className="p-4">{body}</div>
      </DrawerContent>
    </Drawer>
  )
}
