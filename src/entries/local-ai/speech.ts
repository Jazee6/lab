/** Splits text into pieces of at most `max` characters, at sentence ends where it can, then at commas or spaces. */
export function splitText(text: string, max: number): string[] {
  const pieces: string[] = []
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?。！？…])\s*/u)
    .filter(Boolean)
  let current = ''
  const flush = () => {
    if (current.trim()) pieces.push(current.trim())
    current = ''
  }
  for (const sentence of sentences) {
    if (current && (current + ' ' + sentence).length > max) flush()
    if (sentence.length <= max) {
      current = current ? `${current} ${sentence}` : sentence
      continue
    }
    // A sentence too long on its own: cut it at the last comma or space that fits.
    let rest = sentence
    while (rest.length > max) {
      const window = rest.slice(0, max)
      const cut = Math.max(window.search(/[,，、;；:：][^,，、;；:：]*$/u), window.lastIndexOf(' '))
      const at = cut > 0 ? cut + 1 : max
      pieces.push(rest.slice(0, at).trim())
      rest = rest.slice(at).trim()
    }
    current = rest
  }
  flush()
  return pieces
}

/** Joins clips end to end with `gap` seconds of silence between them. */
export function joinClips(clips: readonly Float32Array[], rate: number, gap: number): Float32Array {
  const silence = Math.round(rate * gap)
  const length = clips.reduce((n, c) => n + c.length, 0) + silence * Math.max(0, clips.length - 1)
  const out = new Float32Array(length)
  let offset = 0
  clips.forEach((clip, i) => {
    out.set(clip, offset)
    offset += clip.length + (i < clips.length - 1 ? silence : 0)
  })
  return out
}

/** 16-bit mono PCM WAV, which every browser plays and saves. */
export function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}
