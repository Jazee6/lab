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

import { buildFor, type Model } from './models'
import { formatBytes } from './storage'

/** Picks a Task's Model; a dot marks the downloaded ones. */
export function ModelPicker({
  models,
  value,
  f16,
  cached,
  disabled,
  onChange,
}: {
  models: readonly Model[]
  value: string
  f16: boolean
  cached: Record<string, boolean> | null
  disabled: boolean
  onChange: (id: string) => void
}) {
  const locale = getLocale()
  const label = (id: string) => {
    const model = models.find((candidate) => candidate.id === id)!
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
          {build ? formatBytes(build.bytes, locale) : m.local_ai__needs_f16_short()}
        </span>
        <span className="sr-only">
          {cached?.[id] ? m.local_ai__downloaded() : m.local_ai__not_downloaded()}
        </span>
      </span>
    )
  }
  return (
    <Select
      items={models.map((model) => ({ value: model.id, label: model.name }))}
      value={value}
      disabled={disabled}
      onValueChange={(id) => id && onChange(id)}
    >
      <SelectTrigger aria-label={m.local_ai__model()} className="min-w-56 flex-1">
        <SelectValue>{(id: string) => label(id)}</SelectValue>
      </SelectTrigger>
      <SelectContent
        align="end"
        alignItemWithTrigger={false}
        className="w-auto min-w-(--anchor-width)"
      >
        <SelectGroup>
          {models.map((model) => (
            <SelectItem key={model.id} value={model.id} disabled={!buildFor(model, f16)}>
              {label(model.id)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
