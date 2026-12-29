/** The score: eight bars that go round, with layers that come in as a Flight gets bolder. */
export type Score = {
  /** Every frame: `drive` from 0 to 1, and the whole Proximity, which rings a bell when it rises. */
  play: (drive: number, level: number) => void
  stop: () => void
}

/** A sixteenth at 112 beats a minute. */
const STEP = 60 / 112 / 4
const BAR = 16
/** Notes are handed to the audio clock this long before they sound, in seconds. */
const AHEAD = 0.18

/** Semitones above D: the bass, then the chord on top. Two bars each: Dm, B♭, F, C. */
const CHORDS = [
  { bass: 0, notes: [12, 15, 19, 24] },
  { bass: -4, notes: [8, 15, 20, 24] },
  { bass: 3, notes: [10, 15, 19, 22] },
  { bass: -2, notes: [10, 14, 17, 22] },
] as const
/** Which chord note the strings play on each sixteenth. */
const FIGURE = [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 3, 1, 2, 1] as const
/** How hard the low drums hit on each sixteenth. */
const DRUMS = [1, 0, 0, 0.45, 0, 0, 0.7, 0, 0.9, 0, 0, 0.5, 0, 0.4, 0.75, 0.35] as const
const BELLS = [12, 15, 17, 19, 22, 24, 27, 29] as const

const D1 = 36.708
const pitch = (semitones: number, octave = 0) => D1 * 2 ** (octave + semitones / 12)

/** How far a layer has come in once `drive` passes `from`, fully there at `to`. */
const layer = (drive: number, from: number, to: number) =>
  Math.min(Math.max((drive - from) / (to - from), 0), 1)

export function createScore(
  context: AudioContext,
  noise: AudioBuffer,
  output: AudioNode,
  hall: AudioNode,
): Score {
  const bus = context.createGain()
  bus.gain.value = 0
  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 9000
  const send = context.createGain()
  send.gain.value = 0.3
  bus.connect(tone).connect(output)
  tone.connect(send).connect(hall)

  let playing = false
  let step = 0
  let next = 0
  let drive = 0
  let rung = 1

  function envelope(at: number, loud: number, attack: number, seconds: number) {
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(Math.max(loud, 0.0002), at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    return gain
  }

  function voice(
    type: OscillatorType,
    frequency: number,
    detune: number,
    at: number,
    seconds: number,
    into: AudioNode,
  ) {
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.frequency.value = frequency
    oscillator.detune.value = detune
    oscillator.connect(into)
    oscillator.start(at)
    oscillator.stop(at + seconds)
  }

  function lowpass(from: number, to: number, at: number, seconds: number) {
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds)
    return filter
  }

  /** Slow strings under everything, brighter with drive. */
  function pad(chord: (typeof CHORDS)[number], at: number) {
    const seconds = STEP * BAR * 2 + 1.2
    const filter = lowpass(260 + drive * 900, 420 + drive * 1500, at, seconds)
    const gain = envelope(at, 0.05 + drive * 0.035, 1.1, seconds)
    filter.connect(gain).connect(bus)
    for (const [i, note] of chord.notes.entries()) {
      const spread = (i % 2 ? 1 : -1) * 7
      voice('sawtooth', pitch(note, 1), spread, at, seconds, filter)
      voice('sawtooth', pitch(note, 2), -spread, at, seconds, filter)
    }
    const ground = envelope(at, 0.2, 0.4, seconds)
    ground.connect(bus)
    voice('sine', pitch(chord.bass, 0.0), 0, at, seconds, ground)
    voice('triangle', pitch(chord.bass, 1), 3, at, seconds, ground)
  }

  /** One short bow stroke. */
  function stroke(frequency: number, at: number, loud: number, bright: number) {
    const filter = lowpass(bright, bright * 0.25, at, 0.16)
    const gain = envelope(at, loud, 0.006, 0.19)
    filter.connect(gain).connect(bus)
    voice('sawtooth', frequency, -5, at, 0.2, filter)
    voice('sawtooth', frequency, 6, at, 0.2, filter)
  }

  function drum(at: number, loud: number) {
    const gain = envelope(at, loud * 0.75, 0.003, 0.42)
    gain.connect(bus)
    const skin = context.createOscillator()
    skin.frequency.setValueAtTime(128, at)
    skin.frequency.exponentialRampToValueAtTime(46, at + 0.13)
    skin.connect(gain)
    skin.start(at)
    skin.stop(at + 0.45)
    burst(at, loud * 0.28, 900, 'lowpass', 0.09)
  }

  function burst(
    at: number,
    loud: number,
    frequency: number,
    type: BiquadFilterType,
    seconds: number,
  ) {
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    const gain = envelope(at, loud, 0.002, seconds)
    source.connect(filter).connect(gain).connect(bus)
    source.start(at, Math.random() * 3)
    source.stop(at + seconds)
  }

  function compose(at: number) {
    const beat = step % BAR
    const bar = Math.floor(step / BAR)
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length]!
    if (beat === 0 && bar % 2 === 0) pad(chord, at)
    const accent = beat % 4 === 0 ? 1 : 0.68

    const bass = layer(drive, 0.12, 0.4)
    if (bass > 0 && beat % 2 === 0) {
      stroke(pitch(chord.bass, 1), at, 0.2 * bass * accent, 260 + drive * 900)
    }
    const drums = layer(drive, 0.3, 0.6)
    const hit = DRUMS[beat]!
    if (drums > 0 && (hit > 0.6 || (drive > 0.6 && hit > 0))) drum(at, hit * drums)
    const strings = layer(drive, 0.45, 0.8)
    if (strings > 0) {
      stroke(pitch(chord.notes[FIGURE[beat]!], 2), at, 0.075 * strings * accent, 900 + drive * 3200)
    }
    const top = layer(drive, 0.72, 1)
    if (top > 0) {
      if (beat % 2 === 0) burst(at, 0.05 * top * accent, 7000, 'highpass', 0.05)
      if (beat === 8) burst(at, 0.24 * top, 1500, 'bandpass', 0.2)
      const lead = chord.notes[(3 - (bar % 2)) as 2 | 3]
      if (beat === 0) {
        const long = STEP * BAR
        const gain = envelope(at, 0.06 * top, 0.25, long)
        const filter = lowpass(3200, 1400, at, long)
        filter.connect(gain).connect(bus)
        voice('sawtooth', pitch(lead, 3), 8, at, long, filter)
        voice('sawtooth', pitch(lead, 3), -8, at, long, filter)
      }
    }
  }

  /** Struck glass, a step higher for every whole Proximity. */
  function bell(level: number) {
    const now = context.currentTime
    const base = pitch(BELLS[Math.min(level, BELLS.length) - 1]!, 3)
    for (const [ratio, loud, seconds] of [
      [1, 0.09, 1.6],
      [2.76, 0.035, 0.7],
      [5.4, 0.015, 0.3],
    ] as const) {
      const gain = envelope(now, loud, 0.003, seconds)
      gain.connect(bus)
      voice('sine', base * ratio, 0, now, seconds, gain)
    }
  }

  return {
    play(target, level) {
      const now = context.currentTime
      if (!playing) {
        playing = true
        step = Math.floor(step / (BAR * 2)) * BAR * 2
        next = now + 0.08
        drive = 0
        rung = level
        bus.gain.cancelScheduledValues(now)
        bus.gain.setTargetAtTime(1.7, now, 0.3)
        tone.frequency.cancelScheduledValues(now)
        tone.frequency.setTargetAtTime(9000, now, 0.05)
      }
      // Builds up quickly and lets go slowly.
      drive += (target - drive) * (target > drive ? 0.03 : 0.008)
      if (next < now) next = now
      for (; next < now + AHEAD; next += STEP) {
        compose(next)
        step++
      }
      if (level > rung) bell(level)
      rung = level
    },
    stop() {
      if (!playing) return
      playing = false
      const now = context.currentTime
      // As if a door closed on it.
      tone.frequency.setTargetAtTime(160, now, 0.09)
      bus.gain.setTargetAtTime(0, now + 0.15, 0.35)
    },
  }
}
