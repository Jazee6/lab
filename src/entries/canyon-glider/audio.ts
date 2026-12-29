import { type Flight, MAX_PROXIMITY, NEAR } from './flight'
import { createScore } from './score'

/** What the place around the glider does to the sound, each 0–1. */
export type Surroundings = {
  /** How much the rock throws back: little in the open, all of it in a cave. */
  echo: number
  /** Falls thundering nearby. */
  falls: number
}

export type Sound = {
  /** Every frame of a Flight. */
  update: (flight: Flight, around: Surroundings) => void
  /** Fades everything out, for a pause or the end. */
  hush: () => void
  crash: () => void
  /** Rock going by on one side: -1 for left, 1 for right. */
  whoosh: (side: number) => void
  setMuted: (muted: boolean) => void
}

const clamp = (value: number) => Math.min(Math.max(value, 0), 1)

/** Wind, rock, water, the crash and the score, all synthesised as the Flight goes on. */
export function createSound(signal: AbortSignal): Sound {
  const context = new AudioContext()
  signal.addEventListener('abort', () => void context.close())

  const noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 8
  master.connect(limiter).connect(context.destination)

  /** The canyon's answer: noise that dies away, duller the later it is. */
  const hall = context.createConvolver()
  hall.buffer = echoes(context)
  hall.connect(master)
  /** Sounds of the Flight go through here; how much of them echoes depends on the place. */
  const world = context.createGain()
  world.gain.value = 1.7
  const echo = context.createGain()
  echo.gain.value = 0.1
  world.connect(master)
  world.connect(echo).connect(hall)
  const score = createScore(context, noise, master, hall)

  const ease = (param: AudioParam, value: number, seconds = 0.08) =>
    param.setTargetAtTime(value, context.currentTime, seconds)

  function stream(type: BiquadFilterType, pan: number) {
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.Q.value = 0.8
    const gain = context.createGain()
    gain.gain.value = 0
    const panner = context.createStereoPanner()
    panner.pan.value = pan
    source.connect(filter).connect(gain).connect(panner).connect(world)
    source.start(0, Math.random() * 4)
    return { filter, gain }
  }
  const wind = stream('bandpass', 0)
  const rumble = stream('lowpass', 0)
  const water = stream('lowpass', 0)
  const rush = { left: stream('bandpass', -0.9), right: stream('bandpass', 0.9) }

  /** Noise swept through a filter, for things that go by or go off. */
  function sweep(options: {
    type: BiquadFilterType
    from: number
    to: number
    loud: number
    attack: number
    seconds: number
    q?: number
    pan?: [from: number, to: number]
    after?: number
  }) {
    const { type, from, to, loud, attack, seconds, q = 0.8, pan = [0, 0], after = 0 } = options
    const now = context.currentTime + after
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(from, now)
    filter.frequency.exponentialRampToValueAtTime(to, now + seconds)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(loud, now + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    const panner = context.createStereoPanner()
    panner.pan.setValueAtTime(pan[0], now)
    panner.pan.linearRampToValueAtTime(pan[1], now + seconds)
    source.connect(filter).connect(gain).connect(panner).connect(world)
    source.start(now, Math.random() * 3)
    source.stop(now + seconds)
  }

  /** A falling tone that is felt more than heard. */
  function thump(from: number, to: number, loud: number, seconds: number) {
    const now = context.currentTime
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.frequency.setValueAtTime(from, now)
    tone.frequency.exponentialRampToValueAtTime(to, now + seconds * 0.6)
    gain.gain.setValueAtTime(loud, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    tone.connect(gain).connect(world)
    tone.start(now)
    tone.stop(now + seconds)
  }

  return {
    update(flight, around) {
      if (context.state === 'suspended') void context.resume()
      const pace = clamp((flight.speed - 20) / 75)
      const gust =
        1 + 0.18 * Math.sin(context.currentTime * 1.7) * Math.sin(context.currentTime * 0.61)
      ease(wind.filter.frequency, (260 + pace * 1300) * gust)
      ease(wind.gain.gain, (0.03 + pace * pace * 0.3) * gust)
      ease(rumble.filter.frequency, 80 + pace * 130)
      ease(rumble.gain.gain, 0.1 + pace * 0.34)
      const low = clamp(1 - flight.h / 14)
      ease(water.filter.frequency, 420 + around.falls * 1500 + low * 1400, 0.2)
      ease(water.gain.gain, around.falls * 0.5 + low * 0.16, 0.2)
      for (const side of ['left', 'right'] as const) {
        const close = clamp(1 - flight[side] / NEAR)
        ease(rush[side].filter.frequency, 700 + close * 2300 + pace * 700, 0.04)
        ease(rush[side].gain.gain, close * close * (0.35 + pace * 0.55), 0.04)
      }
      ease(echo.gain, 0.08 + around.echo * 0.75, 0.25)
      const skill = (flight.proximity - 1) / (MAX_PROXIMITY - 1)
      score.play(clamp(Math.sqrt(skill) * 0.85 + pace * 0.25), Math.floor(flight.proximity))
    },
    hush() {
      score.stop()
      for (const { gain } of [wind, rumble, water, rush.left, rush.right]) ease(gain.gain, 0, 0.12)
    },
    crash() {
      ease(echo.gain, 0.8, 0.01)
      thump(120, 26, 1.1, 1.6)
      thump(62, 20, 0.8, 2.4)
      sweep({ type: 'lowpass', from: 5200, to: 60, loud: 1.1, attack: 0.004, seconds: 2.2 })
      sweep({ type: 'highpass', from: 2600, to: 900, loud: 0.4, attack: 0.002, seconds: 0.35 })
      // Rubble and splinters coming down, slowed like the picture.
      for (let i = 0; i < 16; i++) {
        const side = Math.random() * 1.6 - 0.8
        const pitch = 500 + Math.random() * 2600
        sweep({
          type: 'bandpass',
          from: pitch,
          to: pitch * 0.6,
          q: 9,
          loud: 0.5 * (1 - i / 20),
          attack: 0.003,
          seconds: 0.07 + Math.random() * 0.14,
          pan: [side, side],
          after: 0.12 + (i / 16) ** 1.4 * 2.1 + Math.random() * 0.08,
        })
      }
    },
    whoosh(side) {
      // Doppler: high on the way in, low once it has gone by.
      sweep({
        type: 'bandpass',
        from: 2600,
        to: 320,
        q: 1.6,
        loud: 1.1,
        attack: 0.09,
        seconds: 0.55,
        pan: [side * 0.4, side],
      })
      thump(95, 42, 0.45, 0.35)
    },
    setMuted(muted) {
      ease(master.gain, muted ? 0 : 0.8, 0.03)
    },
  }
}

function echoes(context: AudioContext): AudioBuffer {
  const seconds = 3.4
  const length = Math.floor(context.sampleRate * seconds)
  const buffer = context.createBuffer(2, length, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let dull = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      const open = 0.75 * (1 - t) ** 2 + 0.04
      dull += (Math.random() * 2 - 1 - dull) * open
      data[i] = dull * Math.exp(-t * 6.2)
    }
  }
  return buffer
}
