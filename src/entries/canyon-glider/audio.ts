import { type Flight, NEAR } from './flight'

export type Sound = {
  update: (flight: Flight) => void
  /** Fades everything out, for a pause or the end. */
  hush: () => void
  crash: () => void
  setMuted: (muted: boolean) => void
}

/** Wind, the rush of rock past each wingtip and the crash, all shaped out of noise. */
export function createSound(signal: AbortSignal): Sound {
  const context = new AudioContext()
  signal.addEventListener('abort', () => void context.close())

  const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  master.connect(limiter).connect(context.destination)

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
    source.connect(filter).connect(gain).connect(panner).connect(master)
    source.start(0, Math.random() * 3)
    return { filter, gain }
  }
  const wind = stream('bandpass', 0)
  const rumble = stream('lowpass', 0)
  const rush = { left: stream('bandpass', -0.85), right: stream('bandpass', 0.85) }

  const ease = (param: AudioParam, value: number, seconds = 0.08) =>
    param.setTargetAtTime(value, context.currentTime, seconds)

  let chimed = 1

  function chime(level: number) {
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.type = 'sine'
    // A pentatonic step up for every whole Proximity.
    const steps = [0, 2, 4, 7, 9, 12, 14, 16]
    tone.frequency.value = 523 * 2 ** ((steps[level - 1] ?? 16) / 12)
    const now = context.currentTime
    gain.gain.setValueAtTime(0.09, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7)
    tone.connect(gain).connect(master)
    tone.start(now)
    tone.stop(now + 0.7)
  }

  return {
    update(flight) {
      if (context.state === 'suspended') void context.resume()
      const pace = Math.min(Math.max((flight.speed - 15) / 50, 0), 1)
      ease(wind.filter.frequency, 280 + pace * 900)
      ease(wind.gain.gain, 0.04 + pace * pace * 0.32)
      ease(rumble.filter.frequency, 90 + pace * 120)
      ease(rumble.gain.gain, 0.12 + pace * 0.2)
      for (const side of ['left', 'right'] as const) {
        const close = Math.min(Math.max(1 - flight[side] / NEAR, 0), 1)
        ease(rush[side].filter.frequency, 900 + close * 2600, 0.04)
        ease(rush[side].gain.gain, close * close * 0.75, 0.04)
      }
      const level = Math.floor(flight.proximity)
      if (level > chimed) chime(level)
      chimed = level
    },
    hush() {
      chimed = 1
      for (const { gain } of [wind, rumble, rush.left, rush.right]) ease(gain.gain, 0, 0.12)
    },
    crash() {
      const now = context.currentTime
      const source = context.createBufferSource()
      source.buffer = noise
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(2400, now)
      filter.frequency.exponentialRampToValueAtTime(70, now + 1.3)
      const gain = context.createGain()
      gain.gain.setValueAtTime(0.9, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6)
      source.connect(filter).connect(gain).connect(master)
      source.start(now, Math.random())
      source.stop(now + 1.6)

      const thump = context.createOscillator()
      const body = context.createGain()
      thump.frequency.setValueAtTime(110, now)
      thump.frequency.exponentialRampToValueAtTime(32, now + 0.35)
      body.gain.setValueAtTime(0.9, now)
      body.gain.exponentialRampToValueAtTime(0.0001, now + 0.5)
      thump.connect(body).connect(master)
      thump.start(now)
      thump.stop(now + 0.5)
    },
    setMuted(muted) {
      ease(master.gain, muted ? 0 : 0.8, 0.03)
    },
  }
}
