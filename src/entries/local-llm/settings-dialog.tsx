import { RotateCcwIcon, Settings2Icon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/shared/ui/drawer'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { InputGroupButton } from '@/shared/ui/input-group'
import { Slider } from '@/shared/ui/slider'
import { Textarea } from '@/shared/ui/textarea'

import { DEFAULT_SETTINGS, LIMITS, type Settings } from './settings'

type Numeric = keyof typeof LIMITS

const LABEL: Record<Numeric, () => string> = {
  temperature: m.local_llm__temperature,
  topP: m.local_llm__top_p,
  topK: m.local_llm__top_k,
  maxNewTokens: m.local_llm__max_tokens,
}

/** System prompt and sampling for every Conversation, in a Dialog (a Drawer on mobile). */
export function SettingsDialog({
  settings,
  locked,
  onChange,
}: {
  settings: Settings
  /** No changes while a reply is being written. */
  locked: boolean
  onChange: (patch: Partial<Settings>) => void
}) {
  const desktop = useMediaQuery('(min-width: 48rem)')
  const format = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 })
  const trigger = (
    <InputGroupButton size="icon-sm" variant="ghost" aria-label={m.local_llm__settings()} />
  )
  const body = (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="local-llm-system">{m.local_llm__system_prompt()}</FieldLabel>
        <Textarea
          id="local-llm-system"
          rows={4}
          className="max-h-60"
          disabled={locked}
          placeholder={m.local_llm__system_prompt_placeholder()}
          value={settings.systemPrompt}
          onChange={(e) => onChange({ systemPrompt: e.target.value })}
        />
      </Field>
      {(Object.keys(LIMITS) as Numeric[]).map((key) => (
        <Field key={key}>
          <div className="flex items-center justify-between gap-3">
            <FieldLabel id={`local-llm-${key}`}>{LABEL[key]()}</FieldLabel>
            <span className="text-muted-foreground text-sm tabular-nums">
              {format.format(settings[key])}
            </span>
          </div>
          <Slider
            aria-labelledby={`local-llm-${key}`}
            disabled={locked}
            min={LIMITS[key].min}
            max={LIMITS[key].max}
            step={LIMITS[key].step}
            value={[settings[key]]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value
              if (typeof next === 'number') onChange({ [key]: next })
            }}
          />
        </Field>
      ))}
      <Button
        variant="outline"
        className="self-start"
        disabled={locked}
        onClick={() =>
          onChange({
            temperature: DEFAULT_SETTINGS.temperature,
            topP: DEFAULT_SETTINGS.topP,
            topK: DEFAULT_SETTINGS.topK,
            maxNewTokens: DEFAULT_SETTINGS.maxNewTokens,
          })
        }
      >
        <RotateCcwIcon data-icon="inline-start" />
        {m.local_llm__reset_sampling()}
      </Button>
    </FieldGroup>
  )

  if (desktop) {
    return (
      <Dialog>
        <DialogTrigger render={trigger}>
          <Settings2Icon />
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m.local_llm__settings()}</DialogTitle>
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
          <DrawerTitle>{m.local_llm__settings()}</DrawerTitle>
        </DrawerHeader>
        <div className="max-h-[70dvh] overflow-y-auto p-4">{body}</div>
      </DrawerContent>
    </Drawer>
  )
}
