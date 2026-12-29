/** The rate the audio Models listen at. */
export const SAMPLE_RATE = 16_000

/** The longest clip a chat Model takes. */
export const AUDIO_MAX_SECONDS = 30

/** The longest recording or file the speech recognition Task reads, in pieces of CHUNK_SECONDS. */
export const TRANSCRIBE_MAX_SECONDS = 20 * 60

/** Speech recognition Models hear at most about 30 seconds at once. */
const CHUNK_SECONDS = 28

/** How far back from a piece's end to look for a pause to cut at. */
const CUT_WINDOW_SECONDS = 4

/** The stretch whose loudness is compared when looking for a pause. */
const FRAME_SECONDS = 0.05

/** Decodes and resamples to SAMPLE_RATE; an offline context needs no audio device. */
async function decode(blob: Blob): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await blob.arrayBuffer())
}

/** Mono samples at SAMPLE_RATE, cut to `maxSeconds`; workers can't decode audio, so this runs on the page. */
export async function decodeAudio(
  blob: Blob,
  maxSeconds = AUDIO_MAX_SECONDS,
): Promise<Float32Array> {
  const buffer = await decode(blob)
  const length = Math.min(buffer.length, maxSeconds * SAMPLE_RATE)
  const mono = new Float32Array(length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) mono[i]! += channel[i]! / buffer.numberOfChannels
  }
  return mono
}

/** The clip's length in seconds. */
export async function audioDuration(blob: Blob): Promise<number> {
  return (await decode(blob)).duration
}

/** The frame in `[from, to)` with the least energy, as a sample index. */
function quietest(samples: Float32Array, from: number, to: number, frame: number): number {
  let best = to
  let bestEnergy = Infinity
  for (let start = from; start + frame <= to; start += frame) {
    let energy = 0
    for (let i = start; i < start + frame; i++) energy += samples[i]! * samples[i]!
    if (energy < bestEnergy) {
      bestEnergy = energy
      best = start + Math.floor(frame / 2)
    }
  }
  return best
}

/**
 * Splits a long recording into pieces a speech recognition Model can hear at once, cutting each at
 * the quietest moment near its end so words aren't split.
 */
export function splitSpeech(samples: Float32Array, rate = SAMPLE_RATE): Float32Array[] {
  const max = CHUNK_SECONDS * rate
  const window = CUT_WINDOW_SECONDS * rate
  const frame = Math.max(1, Math.round(FRAME_SECONDS * rate))
  const pieces: Float32Array[] = []
  let start = 0
  while (samples.length - start > max) {
    const cut = quietest(samples, start + max - window, start + max, frame)
    pieces.push(samples.subarray(start, cut))
    start = cut
  }
  if (start < samples.length) pieces.push(samples.subarray(start))
  return pieces
}

/** Scripts written without spaces between words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const PUNCTUATION = /\p{P}/u

const unspaced = (c: string) => UNSPACED.test(c)
const punctuation = (c: string) => PUNCTUATION.test(c)

/** Whether two pieces meet without a space: inside Chinese or Japanese text, punctuation included. */
function tight(before: string, after: string): boolean {
  return (
    (unspaced(before) && (unspaced(after) || punctuation(after))) ||
    (punctuation(before) && unspaced(after))
  )
}

/** Joins the text of consecutive pieces: with a space, except inside Chinese or Japanese text. */
export function joinSpeech(parts: readonly string[]): string {
  let text = ''
  for (const raw of parts) {
    const part = raw.trim()
    if (!part) continue
    text += !text || tight(text.at(-1)!, part[0]!) ? part : ` ${part}`
  }
  return text
}
