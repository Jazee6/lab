import {
  DicesIcon,
  LinkIcon,
  MaximizeIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  Volume2Icon,
  VolumeXIcon,
} from 'lucide-react'
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { cn } from '@/shared/lib/utils'
import { entryIcons } from '@/shared/registry/icons'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/shared/ui/field'
import { Spinner } from '@/shared/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import { callsignText, randomCallsign } from './callsign'
import { REACH } from './controls'
import { randomSeed, utcDay } from './days'
import entry from './entry'
import { type Flight, MAX_PROXIMITY, NEAR } from './flight'
import { submitFlight } from './functions'
import { createGame, type Game, type Landing, type Phase, type Place } from './game'
import { Leaderboard } from './leaderboard'
import { SIM_VERSION } from './recording'
import { QUALITIES, type Quality } from './renderer'
import { getSaved, save, saveBest, type Saved, useSaved } from './store'

const QUALITY_LABEL: Record<Quality, () => string> = {
  auto: m.canyon_glider__quality_auto,
  low: m.canyon_glider__quality_low,
  medium: m.canyon_glider__quality_medium,
  high: m.canyon_glider__quality_high,
}
/** Keys pressed in the heat of a crash don't restart right away. */
const RESTART_AFTER = 600

type Standing = { rank: number } | 'sending' | 'failed' | 'outdated' | 'rejected' | null
type Result = Landing & { best: boolean }

const format = (value: number) => Math.floor(value).toLocaleString(getLocale())

export function Stage({
  seed,
  onSeedChange,
  fallback,
}: {
  seed: string | undefined
  onSeedChange: (seed: string | undefined) => void
  /** Shown when the GPU turns out not to work. */
  fallback: ReactNode
}) {
  const saved = useSaved()
  const still = useMediaQuery('(prefers-reduced-motion: reduce)')
  const surfaceRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hudRef = useRef<HudHandles>({
    score: null,
    gauge: null,
    left: null,
    right: null,
    proximity: null,
    speed: null,
    height: null,
    aim: null,
  })
  const crashedAt = useRef(0)
  const [game, setGame] = useState<Game | null>(null)
  const [broken, setBroken] = useState(false)
  const [phase, setPhase] = useState<Phase>('demo')
  const [countdown, setCountdown] = useState(0)
  const [today, setToday] = useState(() => utcDay())
  const [result, setResult] = useState<Result | null>(null)
  const [standing, setStanding] = useState<Standing>(null)
  const [revision, setRevision] = useState(0)
  const canyon = seed ?? today

  async function submit(landing: Landing) {
    const { player, callsign } = getSaved()
    setStanding('sending')
    try {
      const { recording, seed: day } = landing
      const answer = await submitFlight({
        data: { version: SIM_VERSION, day, player, callsign, recording },
      })
      if (answer.status !== 'ranked') return setStanding(answer.status)
      save({ submitted: { day, score: answer.score } })
      setStanding({ rank: answer.rank })
      setRevision((n) => n + 1)
    } catch {
      setStanding('failed')
    }
  }

  const onLanding = useEffectEvent((landing: Landing) => {
    const best = saveBest(landing.seed, landing.score)
    setResult({ ...landing, best })
    const { ranked, submitted } = getSaved()
    const beaten = submitted?.day === landing.seed ? submitted.score : 0
    if (ranked && landing.seed === today && landing.ranked > beaten) void submit(landing)
    else setStanding(null)
  })
  const firstCanyon = useEffectEvent(() => canyon)

  useEffect(() => {
    const canvas = canvasRef.current
    const surface = surfaceRef.current
    if (!canvas || !surface) return
    const abort = new AbortController()
    const { muted, quality } = getSaved()
    void createGame(
      canvas,
      surface,
      { seed: firstCanyon(), still, muted, quality },
      {
        onPhase: (next) => {
          setPhase(next)
          if (next === 'crashed') crashedAt.current = performance.now()
        },
        onCountdown: setCountdown,
        onLanding: (landing) => onLanding(landing),
        onFrame: (...frame) => updateHud(hudRef.current, surface, ...frame),
        onNearMiss: () => !still && pulse(hudRef.current),
        onLost: () => setBroken(true),
      },
      abort.signal,
    ).then((created) => {
      if (abort.signal.aborted) return
      if (created) setGame(created)
      else setBroken(true)
    })
    return () => {
      abort.abort()
      setGame(null)
      setPhase('demo')
    }
  }, [still])

  // The Canyon behind the start screen follows the choice made there.
  useEffect(() => game?.show(canyon), [game, canyon])
  const muted = saved?.muted ?? false
  const quality = saved?.quality ?? 'auto'
  useEffect(() => game?.setMuted(muted), [game, muted])
  useEffect(() => game?.setQuality(quality), [game, quality])

  function fly() {
    // The page may have been open since yesterday.
    const day = utcDay()
    setToday(day)
    game?.fly(seed ?? day)
  }
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void surfaceRef.current?.requestFullscreen().catch(() => {})
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    const flying = phase === 'flying' || phase === 'resuming'
    // Space and Enter press the focused control, unless a Flight is on.
    const go = event.code === 'Space' || event.code === 'Enter'
    const control = event.target instanceof Element && event.target.closest('button, a, [role]')
    if (event.code === 'Escape' && flying) game?.pause()
    else if (event.code === 'Escape' && phase === 'paused') game?.resume()
    else if (event.code === 'Escape' && phase === 'crashing') game?.skip()
    else if (event.code === 'KeyF') fullscreen()
    else if (event.code === 'KeyM') save({ muted: !muted })
    else if (event.code === 'KeyR' && phase !== 'demo') fly()
    else if (go && !flying && !control) {
      event.preventDefault()
      if (phase === 'paused') game?.resume()
      else if (phase === 'crashing') game?.skip()
      else if (phase === 'demo' || performance.now() - crashedAt.current > RESTART_AFTER) fly()
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  useEffect(() => {
    if (!game) return
    const pause = () => game.pause()
    const onVisibility = () => document.hidden && game.pause()
    // In full screen the browser keeps Esc to itself.
    const onFullscreen = () => !document.fullscreenElement && game.pause()
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [game])

  if (broken) return fallback
  const flying = phase === 'flying'
  /** The canyon has the window to itself, the site's header included. */
  const immersed = flying || phase === 'resuming' || phase === 'crashing'
  const Icon = entryIcons[entry.icon]
  const best = saved?.bests[canyon]

  const tools = saved && (
    <div className="flex gap-1">
      <CopyLink seed={canyon} />
      <Button
        variant="ghost"
        size="icon"
        aria-label={muted ? m.canyon_glider__muted() : m.canyon_glider__sound()}
        onClick={() => save({ muted: !muted })}
      >
        {muted ? <VolumeXIcon /> : <Volume2Icon />}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={m.canyon_glider__fullscreen()}
        onClick={fullscreen}
      >
        <MaximizeIcon />
      </Button>
    </div>
  )

  return (
    <div
      ref={surfaceRef}
      className={cn(
        'bg-background text-foreground dark fixed inset-0 overflow-hidden select-none',
        immersed ? 'z-60' : 'z-0',
        (flying || phase === 'crashing') && 'cursor-none',
      )}
      onPointerDown={() => game?.skip()}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className={cn(
          'absolute inset-0 size-full transition-opacity duration-1000',
          game ? 'opacity-100' : 'opacity-0',
        )}
      />
      <Hud
        handles={hudRef}
        shown={flying || phase === 'paused' || phase === 'resuming'}
        aiming={flying}
        below={!immersed}
      />
      <div className={cn('absolute inset-0 flex overflow-y-auto', !immersed && 'pt-14')}>
        {phase === 'demo' && (
          <Panel>
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex items-center justify-between gap-3">
                <h1 className="font-heading flex items-center gap-2.5 text-2xl font-semibold">
                  <Icon aria-hidden className="vt-entry-icon text-muted-foreground size-6" />
                  {entry.title[getLocale()]}
                </h1>
                {tools}
              </div>
              <p className="text-sm text-pretty">{m.canyon_glider__goal()}</p>
              <div className="flex flex-wrap items-center gap-2">
                <ToggleGroup
                  variant="outline"
                  spacing={0}
                  value={[seed ? 'other' : 'daily']}
                  onValueChange={([value]) => {
                    if (value === 'daily') onSeedChange(undefined)
                    else if (value === 'other') onSeedChange(randomSeed())
                  }}
                >
                  <ToggleGroupItem value="daily">{m.canyon_glider__daily()}</ToggleGroupItem>
                  <ToggleGroupItem value="other">{m.canyon_glider__random()}</ToggleGroupItem>
                </ToggleGroup>
                {seed && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={m.canyon_glider__random()}
                    onClick={() => onSeedChange(randomSeed())}
                  >
                    <DicesIcon />
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <Button size="lg" disabled={!game} onClick={fly}>
                  {game ? (
                    <PlayIcon data-icon="inline-start" />
                  ) : (
                    <Spinner data-icon="inline-start" />
                  )}
                  {m.canyon_glider__fly()}
                </Button>
                {best !== undefined && (
                  <span className="text-muted-foreground text-sm tabular-nums">
                    {m.canyon_glider__best({ score: format(best) })}
                  </span>
                )}
              </div>
              {saved && <Preferences saved={saved} />}
              <p className="text-muted-foreground text-xs text-pretty">
                {m.canyon_glider__controls()} · {m.canyon_glider__keys()}
              </p>
            </div>
            <Leaderboard key={revision} day={today} />
          </Panel>
        )}
        {(phase === 'paused' || phase === 'resuming') && (
          <div className="relative m-auto flex flex-col items-center gap-5 p-4">
            {phase === 'resuming' ? (
              <span className="font-heading text-8xl font-semibold tabular-nums text-shadow-lg">
                {countdown}
              </span>
            ) : (
              <div className="bg-background/70 flex flex-col items-center gap-5 rounded-3xl p-8 backdrop-blur-xl">
                <h2 className="font-heading text-2xl font-semibold">{m.canyon_glider__paused()}</h2>
                <div className="flex gap-2">
                  <Button onClick={() => game?.resume()}>
                    <PlayIcon data-icon="inline-start" />
                    {m.canyon_glider__resume()}
                  </Button>
                  <Button variant="outline" onClick={() => game?.show(canyon)}>
                    {m.canyon_glider__to_start()}
                  </Button>
                </div>
                {tools}
              </div>
            )}
          </div>
        )}
        {phase === 'crashed' && result && (
          <Panel className="animate-in fade-in slide-in-from-bottom-4 duration-500 motion-reduce:animate-none">
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-muted-foreground flex items-center gap-2 text-sm">
                  {m.canyon_glider__score()}
                  {result.best && <Badge>{m.canyon_glider__new_best()}</Badge>}
                </h2>
                <span className="font-heading text-6xl font-semibold tracking-tight tabular-nums">
                  {format(result.score)}
                </span>
                <span className="text-muted-foreground text-sm tabular-nums">
                  {m.canyon_glider__distance({ distance: format(result.distance) })}
                  {' · '}
                  {m.canyon_glider__proximity({ value: result.maxProximity.toFixed(1) })}
                  {!result.best && best !== undefined && (
                    <> · {m.canyon_glider__best({ score: format(best) })}</>
                  )}
                </span>
              </div>
              <StandingLine standing={standing} onRetry={() => void submit(result)} />
              <div className="flex flex-wrap gap-2">
                <Button size="lg" onClick={fly}>
                  <RotateCcwIcon data-icon="inline-start" />
                  {m.canyon_glider__again()}
                </Button>
                <Button size="lg" variant="outline" onClick={() => game?.show(canyon)}>
                  {m.canyon_glider__to_start()}
                </Button>
              </div>
              {tools}
            </div>
            <Leaderboard key={revision} day={today} />
          </Panel>
        )}
      </div>
    </div>
  )
}

function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className="relative m-auto w-full max-w-3xl p-4">
      <div
        className={cn(
          'bg-background/70 grid gap-8 rounded-3xl p-6 backdrop-blur-xl md:grid-cols-2',
          className,
        )}
      >
        {children}
      </div>
    </div>
  )
}

function Preferences({ saved }: { saved: Saved }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">{m.canyon_glider__callsign()}</span>
        <span className="font-medium">{callsignText(saved.callsign, getLocale())}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={m.canyon_glider__new_callsign()}
          onClick={() => save({ callsign: randomCallsign() })}
        >
          <RefreshCwIcon />
        </Button>
      </div>
      <Field orientation="horizontal">
        <Checkbox
          id="canyon-glider-ranked"
          checked={saved.ranked}
          onCheckedChange={(ranked) => save({ ranked })}
        />
        <FieldContent>
          <FieldLabel htmlFor="canyon-glider-ranked">{m.canyon_glider__join()}</FieldLabel>
          <FieldDescription>{m.canyon_glider__join_description()}</FieldDescription>
        </FieldContent>
      </Field>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{m.canyon_glider__quality()}</span>
        <ToggleGroup
          size="sm"
          spacing={0}
          aria-label={m.canyon_glider__quality()}
          value={[saved.quality]}
          onValueChange={([value]) => value && save({ quality: value as Quality })}
        >
          {QUALITIES.map((quality) => (
            <ToggleGroupItem key={quality} value={quality}>
              {QUALITY_LABEL[quality]()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}

function StandingLine({ standing, onRetry }: { standing: Standing; onRetry: () => void }) {
  if (!standing) return null
  if (standing === 'sending') {
    return (
      <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
        <Spinner />
        {m.canyon_glider__submitting()}
      </p>
    )
  }
  if (standing === 'failed' || standing === 'outdated') {
    const failed = standing === 'failed'
    return (
      <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
        {failed ? m.canyon_glider__submit_failed() : m.canyon_glider__outdated()}
        <Button
          variant="outline"
          size="sm"
          onClick={failed ? onRetry : () => window.location.reload()}
        >
          {failed ? m.canyon_glider__retry() : m.canyon_glider__reload()}
        </Button>
      </div>
    )
  }
  return (
    <p role="status" className="text-sm">
      {standing === 'rejected' ? (
        m.canyon_glider__rejected()
      ) : (
        <span className="font-heading text-xl font-medium">
          {m.canyon_glider__rank({ rank: standing.rank })}
        </span>
      )}
    </p>
  )
}

/** Says so in place: a toast wouldn't show in full screen. */
function CopyLink({ seed }: { seed: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    const url = new URL(window.location.href)
    url.search = new URLSearchParams({ seed }).toString()
    await navigator.clipboard.writeText(url.href).then(
      () => setCopied(true),
      () => {},
    )
  }
  return (
    <Button
      variant="ghost"
      size={copied ? 'default' : 'icon'}
      aria-label={m.canyon_glider__copy_link()}
      onClick={() => void copy()}
    >
      <LinkIcon />
      {copied && m.canyon_glider__copied()}
    </Button>
  )
}

type HudHandles = {
  score: HTMLElement | null
  gauge: HTMLElement | null
  left: SVGPathElement | null
  right: SVGPathElement | null
  proximity: HTMLElement | null
  speed: HTMLElement | null
  height: HTMLElement | null
  aim: HTMLElement | null
}

/** One bracket of the gauge, bottom to top, beside a wingtip in a box of 200 by 200. */
const BRACKET = 'M 28 146 A 86 86 0 0 1 28 54'

/** Written to directly every frame, without going through React. */
function Hud({
  handles,
  shown,
  aiming,
  below,
}: {
  handles: RefObject<HudHandles>
  shown: boolean
  aiming: boolean
  /** Makes room for the site's header. */
  below: boolean
}) {
  const hold = (key: keyof HudHandles) => (element: Element | null) => {
    Object.assign(handles.current, { [key]: element })
  }
  return (
    <div
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 text-shadow-md', !shown && 'invisible')}
    >
      <span
        ref={hold('score')}
        className={cn(
          'font-heading absolute inset-x-0 text-center text-2xl font-medium tabular-nums',
          below ? 'top-19' : 'top-5',
        )}
      />
      <div ref={hold('gauge')} className="absolute top-1/2 left-1/2 opacity-0">
        <svg viewBox="0 0 200 200" className="size-full overflow-visible fill-none stroke-current">
          {(['left', 'right'] as const).map((side) => (
            <g
              key={side}
              transform={side === 'right' ? 'matrix(-1 0 0 1 200 0)' : undefined}
              strokeLinecap="round"
            >
              <path d={BRACKET} strokeWidth="1" className="opacity-25" />
              <path
                ref={hold(side)}
                d={BRACKET}
                pathLength="1"
                strokeDasharray="1 2"
                className="drop-shadow-[0_0_6px_currentColor]"
              />
            </g>
          ))}
        </svg>
        <span
          ref={hold('proximity')}
          className="absolute top-1/2 left-[96%] -translate-y-1/2 text-xl font-medium tabular-nums"
        />
      </div>
      <span ref={hold('height')} className="absolute bottom-5 left-6 text-lg tabular-nums" />
      <span ref={hold('speed')} className="absolute right-6 bottom-5 text-lg tabular-nums" />
      <span
        ref={hold('aim')}
        className={cn(
          'border-foreground/60 absolute top-1/2 left-1/2 -mt-2 -ml-2 size-4 rounded-full border-2',
          !aiming && 'invisible',
        )}
      />
    </div>
  )
}

function updateHud(
  hud: HudHandles,
  surface: HTMLElement,
  flight: Flight,
  [x, y]: [number, number],
  place: Place,
) {
  const { score, gauge, left, right, proximity, speed, height, aim } = hud
  if (!score || !gauge || !left || !right || !proximity || !speed || !height || !aim) return
  score.textContent = format(flight.score)
  height.textContent = m.canyon_glider__distance({ distance: format(flight.h) })
  speed.textContent = `${Math.round(flight.speed * 3.6)} km/h`

  const half = surface.clientHeight / 2
  const size = place.span * half * 2.7
  gauge.style.width = gauge.style.height = `${size}px`
  gauge.style.transform = `translate(${place.x * half - size / 2}px, ${place.y * half - size / 2}px)`
  // Only there while it has something to say.
  gauge.style.opacity = String(Math.min((flight.proximity - 1) * 4, 1))
  proximity.textContent = `×${flight.proximity.toFixed(1)}`
  const filled = (flight.proximity - 1) / (MAX_PROXIMITY - 1)
  for (const [arc, room] of [
    [left, flight.left],
    [right, flight.right],
  ] as const) {
    const skim = Math.min(Math.max(1 - room / NEAR, 0), 1)
    arc.style.strokeDashoffset = String(1 - filled)
    arc.style.strokeWidth = String(1.6 + skim * 3.4)
    arc.style.opacity = String(0.5 + skim * 0.5)
  }
  const reach = Math.min(surface.clientWidth, surface.clientHeight) * REACH
  aim.style.transform = `translate(${x * reach}px, ${-y * reach}px)`
}

/** Answers a near miss: the gauge jumps outwards. */
function pulse({ gauge }: HudHandles) {
  gauge?.animate([{ scale: 1.22, filter: 'brightness(2)' }, { scale: 1 }], {
    duration: 420,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  })
}
