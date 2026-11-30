import { m } from '@/paraglide/messages.js'
import { getLocale, setLocale } from '@/paraglide/runtime.js'
import { Button } from '@/shared/ui/button'

/** setLocale() stores the manual choice in the locale cookie and reloads on the localized URL. */
export function LocaleSwitch() {
  const next = getLocale() === 'zh' ? 'en' : 'zh'
  return (
    <Button variant="ghost" aria-label={m.switch_language_label()} onClick={() => setLocale(next)}>
      {m.switch_language()}
    </Button>
  )
}
