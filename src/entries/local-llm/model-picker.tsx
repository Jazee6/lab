import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { cn } from '@/shared/lib/utils'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'

import { buildFor, findModel, MODELS } from './models'
import { formatBytes } from './storage'

/** Picks the Model to chat with; a dot marks the downloaded ones. */
export function ModelPicker({
  value,
  f16,
  cached,
  disabled,
  onChange,
}: {
  value: string
  f16: boolean
  cached: Record<string, boolean> | null
  disabled: boolean
  onChange: (id: string) => void
}) {
  const locale = getLocale()
  const label = (id: string) => {
    const model = findModel(id)!
    const build = buildFor(model, f16)
    return (
      <span className="flex w-full items-center gap-2">
        <span
          aria-hidden
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            cached?.[id] ? 'bg-primary' : 'bg-muted-foreground/30',
          )}
        />
        {model.name}
        <span className="text-muted-foreground ms-auto ps-2 text-xs tabular-nums">
          {build ? formatBytes(build.bytes, locale) : m.local_llm__needs_f16_short()}
        </span>
        <span className="sr-only">
          {cached?.[id] ? m.local_llm__downloaded() : m.local_llm__not_downloaded()}
        </span>
      </span>
    )
  }
  return (
    <Select
      items={MODELS.map((model) => ({ value: model.id, label: model.name }))}
      value={value}
      disabled={disabled}
      onValueChange={(id) => id && onChange(id)}
    >
      <SelectTrigger aria-label={m.local_llm__model()} className="min-w-56">
        <SelectValue>{(id: string) => label(id)}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        <SelectGroup>
          {MODELS.map((model) => (
            <SelectItem key={model.id} value={model.id} disabled={!buildFor(model, f16)}>
              {label(model.id)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
