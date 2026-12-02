import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { useSyncExternalStore } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'

type Theme = 'light' | 'dark' | 'system'

const THEME_COOKIE = 'theme'
const COOKIE_PATTERN = `(?:^|; )${THEME_COOKIE}=(light|dark)`

/**
 * Runs before first paint: an explicit choice (cookie) wins, otherwise follow the system,
 * and keep following it when the OS appearance changes. Keeps SSR output theme-agnostic
 * and avoids a flash of the wrong theme.
 */
export const themeScript = `(() => {
  const mq = matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    const m = document.cookie.match(/${COOKIE_PATTERN}/)
    document.documentElement.classList.toggle('dark', m ? m[1] === 'dark' : mq.matches)
  }
  apply()
  mq.addEventListener('change', apply)
})()`

const listeners = new Set<() => void>()

function readTheme(): Theme {
  const match = document.cookie.match(new RegExp(COOKIE_PATTERN))
  return match ? (match[1] as Theme) : 'system'
}

function setTheme(theme: Theme) {
  document.cookie =
    theme === 'system'
      ? `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`
  const dark =
    theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'system' as const)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={m.theme_toggle_label()} />}
      >
        <SunIcon className="dark:hidden" />
        <MoonIcon className="hidden dark:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
          <DropdownMenuRadioItem value="light">
            <SunIcon />
            {m.theme_light()}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <MoonIcon />
            {m.theme_dark()}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <MonitorIcon />
            {m.theme_system()}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
