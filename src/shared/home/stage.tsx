import { FlaskConicalIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { cn } from '@/shared/lib/utils'
import { entryIcons } from '@/shared/registry/icons'
import type { EntryListItem } from '@/shared/registry/listing'

import type { Particles } from './particles'

/**
 * The homepage's centrepiece: the Lab's flask, or the active Entry's icon. Line icons are the
 * baseline; where WebGPU works, particles take over and read their shapes from those same icons.
 */
export function Stage({
  entries,
  active,
  leaving,
}: {
  entries: EntryListItem[]
  active: string | null
  /** An Entry is opening: show its line icon, which the view transition carries to the next page. */
  leaving: boolean
}) {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const iconsRef = useRef<HTMLDivElement>(null)
  const [particles, setParticles] = useState<Particles | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const flask = iconsRef.current?.querySelector('svg')
    if (still || !canvas || !flask) return
    const abort = new AbortController()
    void import('./particles')
      .then(({ createParticles }) =>
        createParticles(canvas, flask, abort.signal, () => setParticles(null)),
      )
      .then((created) => {
        if (!abort.signal.aborted) setParticles(created)
      })
      // The chunk failed to load: the line icons stay.
      .catch(() => {})
    return () => {
      abort.abort()
      setParticles(null)
    }
  }, [still])

  useEffect(() => {
    const icon = active
      ? iconsRef.current?.querySelector<SVGSVGElement>(`svg[data-slug="${active}"]`)
      : null
    particles?.show(icon ?? null)
  }, [particles, active])

  const live = particles !== null && !leaving
  const iconClass = (shown: boolean) =>
    cn(
      'absolute inset-0 size-full',
      // Hairlines while waiting; in flight, the same weight as the title icon it turns into.
      leaving
        ? 'stroke-2'
        : 'stroke-[1.5px] transition-opacity duration-500 *:[vector-effect:non-scaling-stroke] motion-reduce:transition-none',
      shown && !live ? 'opacity-100' : 'opacity-0',
    )
  return (
    <div aria-hidden className="flex size-full items-center justify-center">
      <div
        ref={iconsRef}
        className="relative aspect-square h-[88%] shrink-0 self-start md:h-auto md:w-full md:self-center lg:w-[115%]"
      >
        <FlaskConicalIcon className={iconClass(active === null)} />
        {entries.map((entry) => {
          const Icon = entryIcons[entry.icon]
          const shown = entry.slug === active
          return (
            <Icon
              key={entry.slug}
              data-slug={entry.slug}
              className={cn(iconClass(shown), shown && 'vt-entry-icon')}
            />
          )
        })}
      </div>
      <canvas
        ref={canvasRef}
        className={cn(
          'text-foreground pointer-events-none fixed inset-0 z-20 size-full',
          live ? 'opacity-100 transition-opacity duration-500' : 'opacity-0',
        )}
      />
    </div>
  )
}
