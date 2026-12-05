/** The rate the audio Models listen at. */
export const SAMPLE_RATE = 16_000

/** The longest clip an audio Model takes. */
export const AUDIO_MAX_SECONDS = 30

/** Decodes and resamples to SAMPLE_RATE; an offline context needs no audio device. */
async function decode(blob: Blob): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await blob.arrayBuffer())
}

/** Mono samples at SAMPLE_RATE, cut to AUDIO_MAX_SECONDS; workers can't decode audio, so this runs on the page. */
export async function decodeAudio(blob: Blob): Promise<Float32Array> {
  const buffer = await decode(blob)
  const length = Math.min(buffer.length, AUDIO_MAX_SECONDS * SAMPLE_RATE)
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
