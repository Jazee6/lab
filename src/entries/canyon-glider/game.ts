import { createSound, type Sound, type Surroundings } from './audio'
import { createAutopilot } from './autopilot'
import { createCamera, cross, normalize, turn } from './camera'
import { Canyon, CELL, grade, LANDMARK, STRETCH } from './canyon'
import { type Controls, createControls } from './controls'
import { createEffects } from './effects'
import { type Flight, NEAR, RANKED_TICKS, STEER, step, takeOff, TICKS_PER_SECOND } from './flight'
import { encodeRecording } from './recording'
import { createRenderer, type Quality, type Vec3, type View } from './renderer'
import { weatherOf } from './weather'

/** 'crashing' shows the crash; 'crashed' shows what it came to. */
export type Phase = 'demo' | 'flying' | 'paused' | 'resuming' | 'crashing' | 'crashed'

export type Landing = {
  seed: string
  score: number
  distance: number
  maxProximity: number
  /** The score the Leaderboard would give, and what proves it. */
  ranked: number
  recording: string
}

export type Game = {
  /** Shows a Canyon behind the start screen. */
  show: (seed: string) => void
  fly: (seed: string) => void
  pause: () => void
  resume: () => void
  /** Cuts the crash short. */
  skip: () => void
  setMuted: (muted: boolean) => void
  setQuality: (quality: Quality) => void
}

/** Where the glider is in the picture, in halves of its height from the middle, right and down. */
export type Place = { x: number; y: number; span: number }

type Events = {
  onPhase: (phase: Phase) => void
  /** Seconds left before a paused Flight goes on. */
  onCountdown: (seconds: number) => void
  onLanding: (landing: Landing) => void
  /** Every frame while there is a Flight, with the steering in effect. */
  onFrame: (flight: Flight, steer: [x: number, y: number], place: Place) => void
  /** Shaved past rock at speed. */
  onNearMiss: () => void
  onLost: () => void
}

const TICK = 1 / TICKS_PER_SECOND
const COUNTDOWN = 3
const DEMO_SECONDS = 120
/** Ticks of the flown path the camera may need. */
const PATH_TICKS = 40
/** Seconds the crash is shown for, when time slows down in it, and how slowly it goes from then on. */
const CRASH_SECONDS = 2.5
const SLOW = { after: 0.09, from: 0.1, to: 0.6 } as const
/** Speed in m/s, and metres to rock, from which passing a Landmark counts as a near miss. */
const DARING = { speed: 42, room: 4.5, pause: 0.9 } as const

/** Frames a still picture takes to gather its detail. */
const SETTLE = 32

type Pose = Pick<Flight, 'x' | 'h' | 'z' | 'speed' | 'heading' | 'climb' | 'bank'>

/** Runs the game on a canvas until `signal` aborts; null when this browser can't draw it. */
export async function createGame(
  canvas: HTMLCanvasElement,
  surface: HTMLElement,
  settings: { seed: string; still: boolean; muted: boolean; quality: Quality },
  events: Events,
  signal: AbortSignal,
): Promise<Game | null> {
  const renderer = await createRenderer(canvas, signal, events.onLost)
  if (!renderer || signal.aborted) return null
  renderer.setQuality(settings.quality)
  const camera = createCamera(settings.still)
  const effects = createEffects(renderer)

  let phase: Phase = 'demo'
  let seed = settings.seed
  let canyon = new Canyon(seed)
  let autopilot = createAutopilot(canyon)
  let flight = takeOff(canyon)
  let before: Pose = { ...flight }
  let weather = weatherOf(seed)
  let path: Vec3[] = []
  let steering = new Int8Array(RANKED_TICKS * 2)
  let steer: [number, number] = [0, 0]
  let owed = 0
  let countdown = 0
  let sinceCrash: number | null = null
  let muted = settings.muted
  let sound: Sound | undefined
  let last = performance.now()
  let clock = 0
  let drawn = ''
  let settled = 0
  let place: Place = { x: 0, y: 0, span: 0 }
  let cut = true
  let flash = 0
  let fade = 0
  let missed = 0
  let grown = false
  /** How the control surfaces sit, which trail the stick a little. */
  const surfaces = { roll: 0, pitch: 0, flex: 0.2 }

  const controls: Controls = createControls(surface, () => phase === 'flying', signal)

  function enter(next: Phase) {
    phase = next
    events.onPhase(next)
  }

  function reset(nextSeed: string) {
    if (nextSeed !== seed) {
      seed = nextSeed
      canyon = new Canyon(seed)
      weather = weatherOf(seed)
    }
    autopilot = createAutopilot(canyon)
    flight = takeOff(canyon)
    before = { ...flight }
    canyon.locate(0)
    path = Array.from({ length: 24 }, (_, i): Vec3 => {
      const z = i - 24
      return [flight.x, flight.h + canyon.floor - grade(0) * z, z]
    })
    renderer!.clear()
    camera.reset()
    cut = true
    fade = 0
    flash = 0
    steer = [0, 0]
    owed = 0
    sinceCrash = null
  }

  function tick() {
    before = { ...flight }
    canyon.locate(flight.z)
    path.push([flight.x, flight.h + canyon.floor, flight.z])
    if (path.length > PATH_TICKS) path.shift()
    grown = true

    if (phase === 'demo') {
      step(flight, canyon, ...autopilot(flight))
      effects.stir(flight, canyon, clock)
      if (flight.crashed || flight.tick > DEMO_SECONDS * TICKS_PER_SECOND) reset(seed)
      return
    }
    const [x, y] = controls.read()
    const [steerX, steerY] = [Math.round(x * STEER), Math.round(y * STEER)]
    steer = [x, y]
    if (flight.tick < RANKED_TICKS) steering.set([steerX, steerY], flight.tick * 2)
    step(flight, canyon, steerX, steerY)
    if (!flight.crashed) {
      effects.stir(flight, canyon, clock)
      watch()
      return
    }
    sinceCrash = 0
    flash = settings.still ? 0 : 1
    camera.jolt(1)
    canyon.locate(flight.z)
    const inwards = Math.sign(canyon.x - flight.x) || 1
    const low = flight.h < 2
    effects.crash(
      [flight.x, flight.h + canyon.floor, flight.z],
      [flight.heading * 0.4, 0, 0.4],
      low ? [0, 1, 0.4] : [inwards * 0.8, 0.35, -0.3],
      low,
      clock,
    )
    sound?.hush()
    sound?.crash()
    enter('crashing')
    events.onLanding({
      seed,
      score: Math.floor(flight.score),
      distance: Math.floor(flight.z),
      maxProximity: flight.maxProximity,
      ranked: Math.floor(flight.ranked),
      recording: encodeRecording(steering.subarray(0, Math.min(flight.tick, RANKED_TICKS) * 2)),
    })
  }

  /** Notices rock going by close and fast. */
  function watch() {
    const mark = canyon.landmark(Math.floor(flight.z / CELL))
    const passed = mark.kind !== LANDMARK.none && before.z < mark.z && flight.z >= mark.z
    const room = Math.min(flight.left, flight.right)
    if (flight.speed < DARING.speed || clock - missed < DARING.pause) return
    if (!(passed && room < DARING.room * 1.6) && room > DARING.room * 0.35) return
    missed = clock
    flash = Math.max(flash, settings.still ? 0 : 0.35)
    camera.jolt(0.45)
    sound?.whoosh(flight.left < flight.right ? -1 : 1)
    events.onNearMiss()
  }

  function surroundings(): Surroundings {
    const cell = Math.floor(flight.z / CELL)
    const { kind, from, to } = canyon.stretch(cell)
    const inside = kind === STRETCH.cave && flight.z > from && flight.z < to
    // The next falls may be in the Stretch ahead.
    const falls = [cell, cell + 2]
      .map((at) => canyon.stretch(at))
      .find((s) => s.kind === STRETCH.falls)
    const gap = falls ? Math.abs(flight.z - (falls.first + 1) * CELL - 16) : Infinity
    return {
      echo: inside ? 1 : kind === STRETCH.slot ? 0.45 : 0.1,
      falls: Math.max(1 - gap / 220, 0) ** 2,
    }
  }

  /** How fast time goes by: a crash bursts out, holds its breath, then slowly lets go. */
  function pace(): number {
    if (sinceCrash === null || settings.still || sinceCrash < SLOW.after) return 1
    const t = Math.min((sinceCrash - SLOW.after) / (CRASH_SECONDS - SLOW.after), 1)
    return SLOW.from + (SLOW.to - SLOW.from) * t * t
  }

  function frame(now: number) {
    if (signal.aborted) return
    requestAnimationFrame(frame)
    const elapsed = Math.min((now - last) / 1000, 0.1)
    last = now
    if (phase === 'resuming') {
      const left = Math.ceil(countdown)
      countdown -= elapsed
      if (countdown <= 0) enter('flying')
      else if (Math.ceil(countdown) !== left) events.onCountdown(Math.ceil(countdown))
    }
    const moving = phase === 'flying' || (phase === 'demo' && !settings.still)
    if (moving) {
      owed += elapsed
      // A crash ends the Flight in the middle of a frame.
      for (; owed >= TICK && !(flight.crashed && sinceCrash !== null); owed -= TICK) tick()
    }
    if (sinceCrash !== null) {
      sinceCrash += elapsed
      if (phase === 'crashing' && sinceCrash > CRASH_SECONDS) enter('crashed')
    }
    if (phase === 'flying') sound?.update(flight, surroundings())

    // Nothing moves in these, so they are only drawn until they are sharp.
    const frozen = phase === 'paused' || phase === 'resuming' || (phase === 'demo' && !moving)
    const picture = `${seed} ${flight.tick} ${canvas.clientWidth} ${canvas.clientHeight}`
    if (picture !== drawn) settled = 0
    if (!frozen || settled < SETTLE) {
      const passed = frozen ? 0 : elapsed * pace()
      clock += passed
      fade = Math.min(fade + elapsed * 1.6, 1)
      flash *= Math.exp(-elapsed * 5)
      const view = look(passed, frozen ? 0 : elapsed)
      renderer!.draw(canyon, view)
      if (view.glider) place = placeOf(view, view.glider.position)
      settled++
      cut = false
      drawn = picture
    }
    if (phase !== 'demo') events.onFrame(flight, steer, place)
  }

  function look(passed: number, elapsed: number): View {
    const t = sinceCrash === null ? Math.min(owed / TICK, 1) : 1
    const blend = (key: keyof Pose) => before[key] + (flight[key] - before[key]) * t
    const [x, h, z, speed] = [blend('x'), blend('h'), blend('z'), blend('speed')]
    canyon.locate(z)
    const { floor } = canyon
    const position: Vec3 = [x, floor + h, z]
    const quick = Math.min(Math.max((speed - 40) / 60, 0), 1)
    const scene = {
      time: clock,
      elapsed: Math.max(passed, 1 / 1000),
      weather,
      speed: settings.still ? 0 : quick,
      flash,
      fade: fade * fade,
      blur: !settings.still,
      cut,
    }
    if (sinceCrash !== null) {
      return {
        ...scene,
        ...camera.mourn(position, canyon, sinceCrash, elapsed),
        glider: null,
        speed: 0,
      }
    }

    const forward = normalize([blend('heading'), blend('climb') - grade(z), 1])
    const level = normalize([forward[2], 0, -forward[0]])
    const above = cross(forward, level)
    const lean = blend('bank')
    const bank = Math.atan(lean * 1.1)
    const right = turn(level, above, -bank)
    const up = turn(above, level, bank)

    const rolling = (flight.bank - before.bank) * 7
    const pulling = (flight.climb - before.climb) * 22
    const ease = 1 - Math.exp(-elapsed * 9)
    surfaces.roll += (Math.min(Math.max(rolling, -1), 1) - surfaces.roll) * ease
    surfaces.pitch += (Math.min(Math.max(pulling, -1), 1) - surfaces.pitch) * ease
    surfaces.flex +=
      (0.2 + Math.abs(lean) * 0.35 + Math.max(pulling, 0) * 0.35 - surfaces.flex) * ease * 0.6

    const close: [number, number] = [skim(flight.left), skim(flight.right)]
    const tip = (side: number): Vec3 => {
      const lift = 0.35 + surfaces.flex * 0.4
      return [0, 1, 2].map(
        (i) => position[i]! + right[i]! * side * 3.2 + up[i]! * lift - forward[i]! * 0.15,
      ) as Vec3
    }
    const load = Math.max(Math.abs(lean) - 0.55, 0) * quick * 0.8
    effects.trail(tip(-1), tip(1), close, load, grown)
    grown = false

    const shot = camera.chase(
      { position, right, up, forward, bank, speed, skim: Math.max(...close) },
      path,
      canyon,
      elapsed,
    )
    return { ...scene, ...shot, glider: { position, right, up, forward, ...surfaces } }
  }

  reset(seed)
  requestAnimationFrame(frame)

  return {
    show(nextSeed) {
      if (phase === 'demo' && nextSeed === seed) return
      reset(nextSeed)
      enter('demo')
    },
    fly(nextSeed) {
      // Browsers only allow sound after a click or a key.
      sound ??= createSound(signal)
      sound.setMuted(muted)
      reset(nextSeed)
      steering = new Int8Array(RANKED_TICKS * 2)
      controls.reset()
      enter('flying')
    },
    pause() {
      if (phase !== 'flying' && phase !== 'resuming') return
      sound?.hush()
      controls.reset()
      enter('paused')
    },
    resume() {
      if (phase !== 'paused') return
      countdown = COUNTDOWN
      events.onCountdown(COUNTDOWN)
      enter('resuming')
    },
    skip() {
      if (phase === 'crashing') enter('crashed')
    },
    setMuted(next) {
      muted = next
      sound?.setMuted(next)
    },
    setQuality: renderer.setQuality,
  }
}

function placeOf({ eye, right, up, forward, focal }: View, at: Vec3): Place {
  const dot = (axis: Vec3) =>
    (at[0] - eye[0]) * axis[0] + (at[1] - eye[1]) * axis[1] + (at[2] - eye[2]) * axis[2]
  const scale = focal / Math.max(dot(forward), 1)
  return { x: dot(right) * scale, y: -dot(up) * scale, span: 3.2 * scale }
}

/** 0–1, how closely a wingtip that far from rock skims it. */
const skim = (room: number) => Math.min(Math.max(1 - room / NEAR, 0), 1) ** 2
