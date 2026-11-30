import { MoonIcon, SunIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'

const THEME_COOKIE = 'theme'

/**
 * Runs before first paint: an explicit choice (cookie) wins, otherwise follow the system.
 * Keeps SSR output theme-agnostic and avoids a flash of the wrong theme.
 */
export const themeScript = `(() => {
  const m = document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/)
  const dark = m ? m[1] === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', dark)
})()`

function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark')
  document.cookie = `${THEME_COOKIE}=${dark ? 'dark' : 'light'}; path=/; max-age=31536000; samesite=lax`
}

export function ThemeToggle() {
  return (
    <Button variant="ghost" size="icon" aria-label={m.theme_toggle_label()} onClick={toggleTheme}>
      <SunIcon className="dark:hidden" />
      <MoonIcon className="hidden dark:block" />
    </Button>
  )
}
