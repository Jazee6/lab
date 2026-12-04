import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/shared/ui/hover-card'
import { InputGroupButton } from '@/shared/ui/input-group'
import { Progress } from '@/shared/ui/progress'

/** How much of the session's context window the Conversation uses. */
export function ContextMeter({ used, window }: { used: number; window: number }) {
  const percent = window > 0 ? Math.min(100, Math.round((used / window) * 100)) : 0
  const format = new Intl.NumberFormat(getLocale(), { notation: 'compact' })
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={<InputGroupButton size="xs" variant="ghost" />}
      >
        {m.built_in_ai__context_percent({ percent })}
      </HoverCardTrigger>
      <HoverCardContent className="flex w-64 flex-col gap-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{m.built_in_ai__context()}</span>
          <span className="text-muted-foreground">
            {format.format(used)} / {format.format(window)}
          </span>
        </div>
        <Progress value={percent} aria-label={m.built_in_ai__context()} />
      </HoverCardContent>
    </HoverCard>
  )
}
