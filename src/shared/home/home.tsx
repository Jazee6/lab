import { Link } from '@tanstack/react-router'
import { type MouseEvent, useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { cn } from '@/shared/lib/utils'
import type { EntryListItem } from '@/shared/registry/listing'
import { Badge } from '@/shared/ui/badge'

import { followedRow } from './follow'
import { Stage } from './stage'

/** The Entries as large type beside the Stage, which takes the shape of the one being pointed at. */
export function HomeEntries({ entries }: { entries: EntryListItem[] }) {
  const [active, setActive] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const touch = useMediaQuery('(hover: none)')

  // Nothing hovers on touch screens, so there the Stage follows the scroll position.
  useEffect(() => {
    if (!touch) return
    const follow = () => {
      const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('a[data-slug]') ?? [])]
      const index = followedRow(
        rows.map((row) => row.getBoundingClientRect()),
        {
          top: stageRef.current?.getBoundingClientRect().bottom ?? 0,
          bottom: window.innerHeight,
          scrolled: window.scrollY,
          scrollable: document.documentElement.scrollHeight - window.innerHeight,
        },
      )
      setActive(index === null ? null : (rows[index]?.dataset.slug ?? null))
    }
    follow()
    window.addEventListener('scroll', follow, { passive: true })
    return () => window.removeEventListener('scroll', follow)
  }, [touch])

  const open = (event: MouseEvent, slug: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setActive(slug)
    setLeaving(true)
  }

  const group = (title: string, items: EntryListItem[]) =>
    items.length > 0 && (
      <section className="flex flex-col gap-1">
        <h2 className="text-muted-foreground text-sm font-medium">{title}</h2>
        <ul className="flex flex-col">
          {items.map((entry) => (
            <li key={entry.slug}>
              <Link
                to={entry.path}
                viewTransition
                data-slug={entry.slug}
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'touch') setActive(entry.slug)
                }}
                onFocus={(event) => {
                  if (event.currentTarget.matches(':focus-visible')) setActive(entry.slug)
                }}
                onBlur={() => {
                  if (!touch && !leaving) setActive(null)
                }}
                onClick={(event) => open(event, entry.slug)}
                className="focus-visible:ring-ring/50 short:py-1 flex flex-col gap-0.5 rounded-lg py-2 outline-none focus-visible:ring-3"
              >
                <span
                  className={cn(
                    'font-heading short:text-2xl flex items-center gap-2.5 text-2xl font-medium tracking-tight transition-colors sm:text-3xl',
                    active !== null && active !== entry.slug && 'text-muted-foreground',
                  )}
                >
                  {entry.title[getLocale()]}
                  {entry.private && <Badge variant="secondary">{m.home_private()}</Badge>}
                </span>
                <span className="text-muted-foreground text-sm text-pretty">
                  {entry.summary[getLocale()]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    )

  return (
    <div className="flex flex-col md:grid md:grid-cols-2 md:gap-12">
      <div
        ref={stageRef}
        className="from-background sticky top-15 z-10 h-[36svh] bg-linear-to-b from-90% to-transparent md:order-last md:h-[calc(100svh-3.75rem)] md:bg-none"
      >
        <Stage entries={entries} active={active} leaving={leaving} />
      </div>
      <div className="short:gap-4 short:py-2 flex flex-col gap-8 pt-4 pb-16 md:justify-center md:py-8">
        <h1 className="font-heading short:text-5xl text-6xl font-semibold tracking-tighter lg:text-7xl">
          {m.home_heading()}
        </h1>
        <div
          ref={listRef}
          className="short:gap-4 flex flex-col gap-8"
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch' && !leaving) setActive(null)
          }}
        >
          {group(
            m.home_tools(),
            entries.filter((entry) => entry.kind === 'tool'),
          )}
          {group(
            m.home_experiments(),
            entries.filter((entry) => entry.kind === 'experiment'),
          )}
        </div>
      </div>
    </div>
  )
}
