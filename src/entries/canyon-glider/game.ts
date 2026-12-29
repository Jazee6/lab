import { createSound, type Sound } from './audio'
import { createAutopilot } from './autopilot'
import { Canyon } from './canyon'
import { type Controls, createControls } from './controls'
import { type Flight, NEAR, RANKED_TICKS, STEER, step, takeOff, TICKS_PER_SECOND } from './flight'
import { encodeRecording } from './recording'
import { createRenderer, type Quality, type Vec3, type View } from './renderer'

export type Phase = 'demo' | 'flying' | 'paused' | 'resuming' | 'crashed'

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
  setMuted: (muted: boolean) => void
  setQuality: (quality: Quality) => void
}

type Events = {
  onPhase: (phase: Phase) => void
  /** Seconds left before a paused Flight goes on. */
  onCountdown: (seconds: number) => void
  onLanding: (landing: Landing) => void
  /** Every frame while there is a Flight, with the steering in effect. */
  onFrame: (flight: Flight, steer: [x: number, y: number]) => void
  onLost: () => void
}

const TICK = 1 / TICKS_PER_SECOND
const COUNTDOWN = 3
const DEMO_SECONDS = 120
/** Metres the camera trails behind, along the path the glider flew, so it never cuts through rock. */
const TRAIL = 11.5
const TRAIL_TICKS = 40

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

  let phase: Phase = 'demo'
  let seed = settings.seed
  let canyon = new Canyon(seed)
  let autopilot = createAutopilot(canyon)
  let flight = takeOff(canyon)
  let before: Pose = { ...flight }
  let trail: Vec3[] = []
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

  const controls: Controls = createControls(surface, () => phase === 'flying', signal)

  function enter(next: Phase) {
    phase = next
    events.onPhase(next)
  }

  function reset(nextSeed: string) {
    if (nextSeed !== seed) {
      seed = nextSeed
      canyon = new Canyon(seed)
    }
    autopilot = createAutopilot(canyon)
    flight = takeOff(canyon)
    before = { ...flight }
    canyon.locate(0)
    const { fall } = canyon
    trail = Array.from({ length: 24 }, (_, i): Vec3 => {
      const z = i - 24
      return [flight.x, flight.h + canyon.floor - fall * z, z]
    })
    steer = [0, 0]
    owed = 0
    sinceCrash = null
  }

  function tick() {
    before = { ...flight }
    canyon.locate(flight.z)
    trail.push([flight.x, flight.h + canyon.floor, flight.z])
    if (trail.length > TRAIL_TICKS) trail.shift()

    if (phase === 'demo') {
      step(flight, canyon, ...autopilot(flight))
      if (flight.crashed || flight.tick > DEMO_SECONDS * TICKS_PER_SECOND) reset(seed)
      return
    }
    const [x, y] = controls.read()
    const [steerX, steerY] = [Math.round(x * STEER), Math.round(y * STEER)]
    steer = [x, y]
    if (flight.tick < RANKED_TICKS) steering.set([steerX, steerY], flight.tick * 2)
    step(flight, canyon, steerX, steerY)
    if (!flight.crashed) return
    sinceCrash = 0
    sound?.hush()
    sound?.crash()
    enter('crashed')
    events.onLanding({
      seed,
      score: Math.floor(flight.score),
      distance: Math.floor(flight.z),
      maxProximity: flight.maxProximity,
      ranked: Math.floor(flight.ranked),
      recording: encodeRecording(steering.subarray(0, Math.min(flight.tick, RANKED_TICKS) * 2)),
    })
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
    if (sinceCrash !== null) sinceCrash += elapsed
    if (phase === 'flying') sound?.update(flight)

    // Nothing moves in these; one frame per size is enough.
    const frozen = phase === 'paused' || phase === 'resuming' || (phase === 'demo' && !moving)
    const picture = `${seed} ${flight.tick} ${canvas.clientWidth} ${canvas.clientHeight}`
    if (!frozen || picture !== drawn) {
      if (!frozen) clock += elapsed
      renderer!.draw(canyon, look())
      drawn = picture
    }
    if (phase !== 'demo') events.onFrame(flight, steer)
  }

  function look(): View {
    const t = phase === 'crashed' ? 1 : Math.min(owed / TICK, 1)
    const blend = (key: keyof Pose) => before[key] + (flight[key] - before[key]) * t
    const [x, h, z] = [blend('x'), blend('h'), blend('z')]
    canyon.locate(z)
    const { floor, fall } = canyon
    const position: Vec3 = [x, floor + h, z]
    const forward = normalize([blend('heading'), blend('climb') - fall, 1])
    const level = normalize([forward[2], 0, -forward[0]])
    const above = cross(forward, level)
    const bank = Math.atan(blend('bank') * 1.1)
    const right = turn(level, above, -bank)
    const up = turn(above, level, bank)

    const eye = behind(position, z - TRAIL)
    canyon.locate(eye[2])
    const ground = canyon.floor
    const room = canyon.distance(eye[0], eye[1] - ground + 2.6, eye[2])
    eye[1] = Math.max(eye[1] + 2.6 + Math.min(room - 1.2, 0), ground + 0.8)

    const target: Vec3 = [
      position[0] + forward[0] * 14,
      position[1] + forward[1] * 14 + 1,
      position[2] + forward[2] * 14,
    ]
    const ahead = normalize([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]])
    const side = normalize([ahead[2], 0, -ahead[0]])
    const top = cross(ahead, side)
    const roll = settings.still ? 0 : bank * 0.3
    const quick = settings.still ? 0 : Math.min(Math.max((blend('speed') - 30) / 40, 0), 1)
    return {
      eye,
      right: turn(side, top, -roll),
      up: turn(top, side, roll),
      forward: ahead,
      focal: 1.75 - quick * 0.6,
      time: clock,
      glider: sinceCrash === null ? { position, right, up, forward } : null,
      dust: sinceCrash,
      crashSite: position,
      skim: sinceCrash === null ? [skim(flight.left), skim(flight.right)] : [0, 0],
    }
  }

  /** The point on the flown path at a z behind the glider. */
  function behind(position: Vec3, z: number): Vec3 {
    let after = position
    for (let i = trail.length - 1; i >= 0; i--) {
      const point = trail[i]!
      if (point[2] <= z) {
        const t = (z - point[2]) / Math.max(after[2] - point[2], 1e-6)
        return [point[0] + (after[0] - point[0]) * t, point[1] + (after[1] - point[1]) * t, z]
      }
      after = point
    }
    return [...after]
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
    setMuted(next) {
      muted = next
      sound?.setMuted(next)
    },
    setQuality: renderer.setQuality,
  }
}

/** 0–1, how closely a wingtip that far from rock skims it. */
const skim = (room: number) => Math.min(Math.max(1 - room / NEAR, 0), 1) ** 2

function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

/** x right, y up, z forward is left-handed, so this gives up from forward and right. */
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** `a` turned towards `b`, which is at a right angle to it. */
function turn(a: Vec3, b: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]
}
