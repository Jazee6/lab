import { Link, useMatches } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { cn } from '@/shared/lib/utils'

import { GithubLink } from './github-link'
import { LocaleSwitch } from './locale-switch'
import { ThemeToggle } from './theme'

export function SiteHeader() {
  const wide = useMatches({ select: (matches) => matches.some((match) => match.staticData.wide) })
  return (
    <header className="app-blur sticky top-0 z-50">
      {/* Same width and inset as page content, so the header lines up with the page below. */}
      <div
        className={cn(
          'mx-auto flex w-full items-center justify-between gap-4 px-4 py-3',
          wide ? 'max-w-5xl' : 'max-w-4xl',
        )}
      >
        <Link to="/" className="font-heading text-base font-semibold">
          {m.site_title()}
        </Link>
        <div className="flex items-center gap-1">
          <LocaleSwitch />
          <ThemeToggle />
          <GithubLink />
        </div>
      </div>
    </header>
  )
}
