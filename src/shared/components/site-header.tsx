import { Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import type { EntryListItem } from '@/shared/registry/listing'

import { EntrySwitcher } from './entry-switcher'
import { GithubLink } from './github-link'
import { LocaleSwitch } from './locale-switch'
import { ThemeToggle } from './theme'

export function SiteHeader({ entries }: { entries: EntryListItem[] }) {
  return (
    <header className="app-blur sticky top-0 z-50">
      {/* Same width and inset as page content, so the header lines up with the page below. */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-1">
          <Link to="/" className="font-heading text-base font-semibold">
            {m.site_title()}
          </Link>
          <EntrySwitcher entries={entries} />
        </div>
        <div className="flex items-center gap-1">
          <LocaleSwitch />
          <ThemeToggle />
          <GithubLink />
        </div>
      </div>
    </header>
  )
}
