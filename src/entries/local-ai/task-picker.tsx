import { m } from '@/paraglide/messages.js'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'

import { type Task, TASKS } from './tasks'

export const TASK_NAME: Record<Task, () => string> = {
  chat: m.local_ai__task_chat,
  ocr: m.local_ai__task_ocr,
  asr: m.local_ai__task_asr,
  tts: m.local_ai__task_tts,
  image: m.local_ai__task_image,
}

/** Switches between the Tasks' views. */
export function TaskPicker({
  value,
  disabled,
  onChange,
}: {
  value: Task
  disabled: boolean
  onChange: (task: Task) => void
}) {
  return (
    <Select
      items={TASKS.map((t) => ({ value: t, label: TASK_NAME[t]() }))}
      value={value}
      disabled={disabled}
      onValueChange={(t) => t && onChange(t)}
    >
      <SelectTrigger aria-label={m.local_ai__task()} className="min-w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        <SelectGroup>
          {TASKS.map((t) => (
            <SelectItem key={t} value={t}>
              {TASK_NAME[t]()}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
