/**
 * A Canyon, generated from its seed. Rendering, collision and the Worker's check of a Recording all
 * read it, so every browser and the Worker must get the same numbers: only + - * / and Math.floor,
 * Math.sqrt, Math.imul here, which IEEE 754 and the spec pin down. Math.sin and friends may differ
 * between engines.
 *
 * Heights are above the river, which itself runs downhill. Any change that moves rock needs a new
 * SIM_VERSION (see recording.ts).
 */

/** Metres between the control points of the canyon's course. */
export const KNOT = 16
/** Each stretch this long holds at most one Landmark. */
export const CELL = 128
/** Knots generated behind the start, which the camera sees and the spline needs. */
export const PAD = 8
/** Height where the walls end. */
export const RIM = 64

export const NOISE_SIZE = 32
/** Metres per noise lattice cell; the pattern repeats every NOISE_SIZE cells. */
export const NOISE_SCALE = 22
/** How far the noise moves the rock either way. */
export const BULGE = 2.4

export const LANDMARK = { none: 0, arch: 1, pillar: 2, gate: 3 } as const

export type Landmark = {
  kind: (typeof LANDMARK)[keyof typeof LANDMARK]
  z: number
  /** Sideways offset from the canyon's centre. */
  offset: number
  height: number
  radius: number
  /** A gate's half thickness. */
  depth: number
}

/** An integer hash of two integers, from 0 up to but not including 1. */
export function hash(a: number, b: number): number {
  let n = (Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1)) | 0
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d)
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39)
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296
}

export function seedNumber(seed: string): number {
  let n = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) n = Math.imul(n ^ seed.charCodeAt(i), 0x01000193)
  return n | 0
}

let noiseBytes: Uint8Array<ArrayBuffer> | undefined
/** One tile of value noise, shared by every Canyon; the GPU samples the same bytes. */
export function noiseTile(): Uint8Array<ArrayBuffer> {
  if (!noiseBytes) {
    noiseBytes = new Uint8Array(NOISE_SIZE ** 3)
    for (let i = 0; i < noiseBytes.length; i++) noiseBytes[i] = Math.floor(hash(i, 7) * 256)
  }
  return noiseBytes
}

function noise(x: number, y: number, z: number): number {
  const bytes = noiseTile()
  const mask = NOISE_SIZE - 1
  const fx = Math.floor(x)
  const fy = Math.floor(y)
  const fz = Math.floor(z)
  let u = x - fx
  let v = y - fy
  let w = z - fz
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  w = w * w * (3 - 2 * w)
  const x0 = fx & mask
  const x1 = (fx + 1) & mask
  const y0 = (fy & mask) * NOISE_SIZE
  const y1 = ((fy + 1) & mask) * NOISE_SIZE
  const z0 = (fz & mask) * NOISE_SIZE * NOISE_SIZE
  const z1 = ((fz + 1) & mask) * NOISE_SIZE * NOISE_SIZE
  const at = (i: number) => bytes[i]!
  const near = mix(
    mix(at(x0 + y0 + z0), at(x1 + y0 + z0), u),
    mix(at(x0 + y1 + z0), at(x1 + y1 + z0), u),
    v,
  )
  const far = mix(
    mix(at(x0 + y0 + z1), at(x1 + y0 + z1), u),
    mix(at(x0 + y1 + z1), at(x1 + y1 + z1), u),
    v,
  )
  return mix(near, far, w) / 255
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (value: number, low: number, high: number) =>
  value < low ? low : value > high ? high : value

/** 0 at the start, half way at 5 km, towards 1 forever. */
export const difficulty = (z: number) => (z <= 0 ? 0 : z / (z + 5000))

/** How much the walls lean back at a height: a steady slope with sandstone benches. */
function lean(h: number): number {
  const bench = clamp(h, 0, RIM) / 13
  const step = Math.floor(bench)
  const rise = clamp((bench - step - 0.7) / 0.3, 0, 1)
  const foot = h < 7 ? (7 - h) * (7 - h) * 0.09 : 0
  return h * 0.12 + (step + rise * rise * (3 - 2 * rise)) * 1.8 - foot
}

export class Canyon {
  readonly seed: number
  /** Control points of the course: index i sits at z = (i - PAD) * KNOT. */
  readonly xs: number[] = []
  readonly floors: number[] = []
  readonly widths: number[] = []
  readonly #landmarks = new Map<number, Landmark>()
  #heading = 0
  #goal = 0
  #turnAt = 0
  #turns = 0

  /** What `locate` found: the course at one z. */
  x = 0
  /** Sideways metres per metre forward. */
  drift = 0
  floor = 0
  /** Metres the river drops per metre forward. */
  fall = 0
  width = 0

  constructor(seed: string) {
    this.seed = seedNumber(seed)
  }

  /** Generates the course up to a knot. */
  reach(index: number) {
    while (this.xs.length <= index) {
      const i = this.xs.length
      const z = (i - PAD) * KNOT
      const hard = difficulty(z)
      if (i >= this.#turnAt) {
        const n = this.#turns++
        this.#turnAt = i + 4 + Math.floor(hash(this.seed, n * 4 + 1) * 5)
        const calm = clamp((z - 60) / 200, 0, 1)
        this.#goal = (hash(this.seed, n * 4 + 2) * 2 - 1) * (0.35 + 0.6 * hard) * calm
      }
      this.#heading += (this.#goal - this.#heading) * 0.4
      this.xs.push((this.xs[i - 1] ?? 0) + this.#heading * KNOT)
      this.floors.push((this.floors[i - 1] ?? 0) - (0.14 + 0.22 * hard) * KNOT)
      const breadth = 0.85 + 0.35 * hash(this.seed ^ 0x5bd1e995, i)
      this.widths.push((21 - 11 * hard) * breadth)
    }
  }

  /** Reads the course at z into `x`, `drift`, `floor`, `fall` and `width`: a uniform cubic B-spline. */
  locate(z: number) {
    const u = Math.max(z / KNOT + PAD, 1)
    const i = Math.floor(u)
    const t = u - i
    this.reach(i + 2)
    const s = 1 - t
    const a = (s * s * s) / 6
    const b = (3 * t * t * t - 6 * t * t + 4) / 6
    const d = (t * t * t) / 6
    const c = 1 - a - b - d
    const { xs, floors, widths } = this
    this.x = xs[i - 1]! * a + xs[i]! * b + xs[i + 1]! * c + xs[i + 2]! * d
    this.floor = floors[i - 1]! * a + floors[i]! * b + floors[i + 1]! * c + floors[i + 2]! * d
    this.width = widths[i - 1]! * a + widths[i]! * b + widths[i + 1]! * c + widths[i + 2]! * d
    const da = (-s * s) / 2
    const db = (3 * t * t - 4 * t) / 2
    const dd = (t * t) / 2
    const dc = -da - db - dd
    this.drift = (xs[i - 1]! * da + xs[i]! * db + xs[i + 1]! * dc + xs[i + 2]! * dd) / KNOT
    this.fall =
      -(floors[i - 1]! * da + floors[i]! * db + floors[i + 1]! * dc + floors[i + 2]! * dd) / KNOT
  }

  landmark(cell: number): Landmark {
    let found = this.#landmarks.get(cell)
    if (!found) {
      found = this.#build(cell)
      this.#landmarks.set(cell, found)
    }
    return found
  }

  #build(cell: number): Landmark {
    const pick = (n: number) => hash(this.seed ^ 0x3c6ef372, cell * 8 + n)
    const z = (cell + 0.5 + (pick(0) - 0.5) * 0.4) * CELL
    const hard = difficulty(z)
    const landmark: Landmark = { kind: LANDMARK.none, z, offset: 0, height: 0, radius: 0, depth: 0 }
    if (cell < 2 || pick(1) > 0.6 + 0.4 * hard) return landmark
    this.locate(z)
    const kind = pick(2)
    if (kind < 0.42) {
      landmark.kind = LANDMARK.arch
      landmark.height = 14 + pick(3) * 24
      landmark.radius = 3 + pick(4) * 2.5
    } else if (kind < 0.75) {
      landmark.kind = LANDMARK.pillar
      landmark.offset = (pick(3) * 2 - 1) * this.width * 0.5
      landmark.radius = 2.4 + pick(4) * this.width * 0.1
    } else {
      landmark.kind = LANDMARK.gate
      landmark.offset = (pick(3) * 2 - 1) * this.width * 0.25
      landmark.height = 17 + pick(4) * 15
      landmark.radius = 13.5 - 4 * hard
      landmark.depth = 3 + pick(5) * 5
    }
    return landmark
  }

  /** Metres from a point to the nearest rock, roughly; negative inside it. The river isn't rock. */
  distance(x: number, h: number, z: number): number {
    this.locate(z)
    const side = x - this.x
    const slant = Math.sqrt(1 + this.drift * this.drift)
    let rock = Math.max((this.width + lean(h) - Math.abs(side)) / slant, h - RIM)

    const mark = this.landmark(Math.floor(z / CELL))
    if (mark.kind !== LANDMARK.none) {
      const dz = z - mark.z
      let d: number
      if (mark.kind === LANDMARK.arch) {
        const dh = h - mark.height + side * side * 0.012
        d = (Math.sqrt(dz * dz + dh * dh) - mark.radius) * 0.9
      } else if (mark.kind === LANDMARK.pillar) {
        const dx = side - mark.offset
        const waist = (h - 26) / 40
        d = (Math.sqrt(dz * dz + dx * dx) - mark.radius * (1 + waist * waist)) * 0.9
      } else {
        const dx = side - mark.offset
        const dh = h - mark.height
        d = Math.max(Math.abs(dz) - mark.depth, mark.radius - Math.sqrt(dx * dx + dh * dh), h - RIM)
      }
      const blend = Math.max(5 - Math.abs(rock - d), 0)
      rock = Math.min(rock, d) - (blend * blend) / 20
    }
    const bulge = noise(
      x / NOISE_SCALE + (this.seed & 31),
      h / NOISE_SCALE + ((this.seed >>> 5) & 31),
      z / NOISE_SCALE + ((this.seed >>> 10) & 31),
    )
    return rock + (bulge * 2 - 1) * BULGE
  }
}
