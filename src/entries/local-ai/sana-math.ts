/** The numeric pieces of SANA-Sprint's pipeline (ADR-0012), kept apart so they can be tested. */

/** Hidden size of the Gemma 2 text encoder, and so of each token embedding. */
export const HIDDEN = 2304

/** Each embedding row is quantized in blocks of this many values, one scale per block. */
const BLOCK = 32

export function float16ToNumber(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1
  const exponent = (bits >> 10) & 0x1f
  const mantissa = bits & 0x3ff
  if (exponent === 0) return sign * mantissa * 2 ** -24
  if (exponent === 0x1f) return mantissa ? Number.NaN : sign * Infinity
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15)
}

/**
 * Looks up token embeddings in the 4-bit table: two values per byte, the even column in the low
 * nibble, stored plus 8, with one float16 scale per block of 32.
 */
export function embed(
  ids: readonly number[],
  table: Uint8Array,
  scales: Uint16Array,
): Float32Array {
  const blocks = HIDDEN / BLOCK
  const out = new Float32Array(ids.length * HIDDEN)
  ids.forEach((id, row) => {
    for (let b = 0; b < blocks; b++) {
      const scale = float16ToNumber(scales[id * blocks + b]!)
      for (let j = 0; j < BLOCK; j++) {
        const col = b * BLOCK + j
        const byte = table[(id * HIDDEN + col) >> 1]!
        const value = (col & 1 ? byte >> 4 : byte & 0x0f) - 8
        out[row * HIDDEN + col] = value * scale
      }
    }
  })
  return out
}

/** A seeded source of standard normal numbers, so a seed always gives the same picture. */
export function normals(seed: number): (n: number) => Float32Array {
  let state = seed >>> 0
  const uniform = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state + 0.5) / 4294967296
  }
  return (n) => {
    const out = new Float32Array(n)
    for (let i = 0; i < n; i += 2) {
      const r = Math.sqrt(-2 * Math.log(uniform()))
      const angle = 2 * Math.PI * uniform()
      out[i] = r * Math.cos(angle)
      if (i + 1 < n) out[i + 1] = r * Math.sin(angle)
    }
    return out
  }
}
