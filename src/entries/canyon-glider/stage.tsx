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
import { type Flight, MAX_PROXIMITY } from './flight'
import { submitFlight } from './functions'
import { createGame, type Game, type Landing, type Phase } from './game'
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
type Result = Landing & { best: boolean; at: number }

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
    proximity: null,
    meter: null,
    speed: null,
    aim: null,
  })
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
    setResult({ ...landing, best, at: performance.now() })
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
        onPhase: setPhase,
        onCountdown: setCountdown,
        onLanding: (landing) => onLanding(landing),
        onFrame: (flight, steer) => updateHud(hudRef.current, surface, flight, steer),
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
    else if (event.code === 'KeyF') fullscreen()
    else if (event.code === 'KeyM') save({ muted: !muted })
    else if (event.code === 'KeyR' && phase !== 'demo') fly()
    else if (go && !flying && !control) {
      event.preventDefault()
      if (phase === 'paused') game?.resume()
      else if (phase === 'demo' || performance.now() - (result?.at ?? 0) > RESTART_AFTER) fly()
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
        'bg-background text-foreground dark relative flex min-h-128 flex-1 flex-col overflow-hidden select-none',
        flying && 'cursor-none',
      )}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className={cn(
          'absolute inset-0 size-full transition-opacity duration-1000',
          game ? 'opacity-100' : 'opacity-0',
        )}
      />
      <Hud handles={hudRef} shown={phase !== 'demo' && phase !== 'crashed'} aiming={flying} />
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
        <Panel className="animate-in fade-in fill-mode-both delay-700 duration-500 motion-reduce:animate-none">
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
  proximity: HTMLElement | null
  meter: HTMLElement | null
  speed: HTMLElement | null
  aim: HTMLElement | null
}

/** Written to directly every frame, without going through React. */
function Hud({
  handles,
  shown,
  aiming,
}: {
  handles: RefObject<HudHandles>
  shown: boolean
  aiming: boolean
}) {
  const hold = (key: keyof HudHandles) => (element: HTMLElement | null) => {
    handles.current[key] = element
  }
  return (
    <div
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 text-shadow-md', !shown && 'invisible')}
    >
      <div className="absolute inset-x-0 top-5 flex flex-col items-center gap-1">
        <span
          ref={hold('score')}
          className="font-heading text-5xl font-semibold tracking-tight tabular-nums"
        />
        <span ref={hold('proximity')} className="text-xl font-medium tabular-nums" />
        <span className="bg-foreground/20 h-1 w-40 overflow-hidden rounded-full">
          <span ref={hold('meter')} className="bg-foreground block size-full origin-left" />
        </span>
      </div>
      <span ref={hold('speed')} className="absolute bottom-5 left-6 text-xl tabular-nums" />
      <span
        ref={hold('aim')}
        className={cn(
          'border-foreground/70 absolute top-1/2 left-1/2 -mt-3 -ml-3 size-6 rounded-full border-2',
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
) {
  if (!hud.score || !hud.proximity || !hud.meter || !hud.speed || !hud.aim) return
  hud.score.textContent = format(flight.score)
  hud.proximity.textContent = `×${flight.proximity.toFixed(1)}`
  hud.proximity.style.opacity = String(Math.min(0.55 + (flight.proximity - 1) * 0.3, 1))
  hud.meter.style.transform = `scaleX(${(flight.proximity - 1) / (MAX_PROXIMITY - 1)})`
  hud.speed.textContent = `${Math.round(flight.speed * 3.6)} km/h`
  const reach = Math.min(surface.clientWidth, surface.clientHeight) * REACH
  hud.aim.style.transform = `translate(${x * reach}px, ${-y * reach}px)`
}
