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
/** Stretches are whole cells long, and each cell holds at most one Landmark. */
export const CELL = 128
/** Knots generated behind the start, which the camera sees and the spline needs. */
export const PAD = 8
/** Height where the walls end. Nothing flies this high, so whatever stands above is only drawn. */
export const RIM = 128

export const NOISE_SIZE = 32
/** Metres per noise lattice cell; the pattern repeats every NOISE_SIZE cells. */
export const NOISE_SCALE = 22
/** How far the noise moves the rock either way. */
export const BULGE = 2.4

export const STRETCH = { open: 0, slot: 1, cave: 2, falls: 3 } as const

export type Stretch = {
  kind: (typeof STRETCH)[keyof typeof STRETCH]
  /** The cells it runs from and to, both included. */
  first: number
  last: number
  /** 0–1, sets this Stretch apart from others of its kind. */
  character: number
  /** Where a cave's rock begins and ends, and the height of its roof; 0 for the others. */
  from: number
  to: number
  roof: number
}
/** Metres of open air at both ends of a cave's cells, so a ray only has to look at its own cell. */
const MOUTH = 24
/** How fast a cave's roof drops towards its sides. */
export const VAULT = 0.02

export const LANDMARK = {
  none: 0,
  arch: 1,
  pillar: 2,
  gate: 3,
  bridges: 4,
  chokestone: 5,
} as const
/** Metres before and after the middle of a bridges Landmark where its two spans cross. */
export const SPANS = 24

export type Landmark = {
  kind: (typeof LANDMARK)[keyof typeof LANDMARK]
  z: number
  /** Sideways offset from the canyon's centre. */
  offset: number
  height: number
  radius: number
  /** A gate's half thickness, or the height of the second bridge. */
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

/** 0 at the start, half way at 6 km, towards 1 forever. */
export const difficulty = (z: number) => (z <= 0 ? 0 : z / (z + 6000))

/** Metres the river drops per metre forward, leaving out the falls. */
export const grade = (z: number) => 0.17 + 0.2 * difficulty(z)

/** How much the walls lean back at a height: a steady slope with sandstone benches, less in a slot. */
function lean(h: number, openness: number): number {
  const bench = clamp(h, 0, RIM) / 13
  const step = Math.floor(bench)
  const rise = clamp((bench - step - 0.7) / 0.3, 0, 1)
  const foot = h < 7 ? (7 - h) * (7 - h) * 0.09 : 0
  return (h * 0.12 + (step + rise * rise * (3 - 2 * rise)) * 1.8) * openness - foot
}

export class Canyon {
  readonly seed: number
  /** Control points of the course: index i sits at z = (i - PAD) * KNOT. */
  readonly xs: number[] = []
  readonly floors: number[] = []
  readonly widths: number[] = []
  /** How far the walls lean back: 1 in the open, less in a slot. */
  readonly leans: number[] = []
  readonly #landmarks = new Map<number, Landmark>()
  /** The Stretch of every cell so far. */
  readonly #stretches: Stretch[] = []
  #kinds = 0
  #heading = 0
  #goal = 0
  #turnAt = 0
  #turns = 0
  #located = NaN

  /** What `locate` found: the course at one z. */
  x = 0
  /** Sideways metres per metre forward. */
  drift = 0
  floor = 0
  width = 0
  openness = 1

  constructor(seed: string) {
    this.seed = seedNumber(seed)
  }

  /** Generates the course up to a knot. */
  reach(index: number) {
    while (this.xs.length <= index) {
      const i = this.xs.length
      const z = (i - PAD) * KNOT
      const hard = difficulty(z)
      const stretch = this.stretch(Math.floor(z / CELL))
      if (i >= this.#turnAt) {
        const n = this.#turns++
        this.#turnAt = i + 4 + Math.floor(hash(this.seed, n * 4 + 1) * 5)
        const calm = clamp((z - 60) / 200, 0, 1)
        const winding = stretch.kind === STRETCH.open ? 1 : 0.7
        this.#goal = (hash(this.seed, n * 4 + 2) * 2 - 1) * (0.35 + 0.55 * hard) * calm * winding
      }
      this.#heading += (this.#goal - this.#heading) * 0.4
      this.xs.push((this.xs[i - 1] ?? 0) + this.#heading * KNOT)

      // The river drops half way through the falls, over two knots.
      const past = stretch.kind === STRETCH.falls ? z - (stretch.first + 1) * CELL : -1
      const plunge = past >= 0 && past < 2 * KNOT ? 18 + 12 * stretch.character : 0
      this.floors.push((this.floors[i - 1] ?? 0) - grade(z) * KNOT - plunge)

      const [breadth, openness] = shape(stretch, hard)
      const ragged = 0.88 + 0.24 * hash(this.seed ^ 0x5bd1e995, i)
      const width = this.widths[i - 1] ?? breadth
      const before = this.leans[i - 1] ?? openness
      this.widths.push(width + (breadth * ragged - width) * 0.45)
      this.leans.push(before + (openness - before) * 0.45)
    }
  }

  /** Reads the course at z into the fields above: a uniform cubic B-spline. */
  locate(z: number) {
    if (z === this.#located) return
    this.#located = z
    const u = Math.max(z / KNOT + PAD, 1)
    const i = Math.floor(u)
    const t = u - i
    this.reach(i + 2)
    const s = 1 - t
    const a = (s * s * s) / 6
    const b = (3 * t * t * t - 6 * t * t + 4) / 6
    const d = (t * t * t) / 6
    const c = 1 - a - b - d
    const { xs, floors, widths, leans } = this
    this.x = xs[i - 1]! * a + xs[i]! * b + xs[i + 1]! * c + xs[i + 2]! * d
    this.floor = floors[i - 1]! * a + floors[i]! * b + floors[i + 1]! * c + floors[i + 2]! * d
    this.width = widths[i - 1]! * a + widths[i]! * b + widths[i + 1]! * c + widths[i + 2]! * d
    this.openness = leans[i - 1]! * a + leans[i]! * b + leans[i + 1]! * c + leans[i + 2]! * d
    const da = (-s * s) / 2
    const db = (3 * t * t - 4 * t) / 2
    const dd = (t * t) / 2
    const dc = -da - db - dd
    this.drift = (xs[i - 1]! * da + xs[i]! * db + xs[i + 1]! * dc + xs[i + 2]! * dd) / KNOT
  }

  /** The Stretch a cell belongs to. Cells behind the start belong to the first one. */
  stretch(cell: number): Stretch {
    const at = Math.max(cell, 0)
    while (this.#stretches.length <= at) {
      const stretch = this.#survey(this.#stretches.length, this.#kinds++)
      for (let i = stretch.first; i <= stretch.last; i++) this.#stretches.push(stretch)
    }
    return this.#stretches[at]!
  }

  /** Every Canyon opens the same way, so even a short Flight gets to see a slot and falls. */
  #survey(first: number, n: number): Stretch {
    const pick = (k: number) => hash(this.seed ^ 0x1b873593, n * 8 + k)
    const before = this.#stretches[first - 1]?.kind
    let kind: Stretch['kind']
    if (n < 3) kind = ([STRETCH.open, STRETCH.slot, STRETCH.falls] as const)[n]!
    else {
      const luck = pick(0)
      if (before === STRETCH.falls) kind = luck < 0.55 ? STRETCH.cave : STRETCH.open
      else if (luck < 0.3) kind = STRETCH.open
      else if (luck < 0.62) kind = STRETCH.slot
      else if (luck < 0.8) kind = STRETCH.falls
      else kind = STRETCH.cave
      if (kind === before) kind = kind === STRETCH.open ? STRETCH.slot : STRETCH.open
    }
    let cells = 2
    if (n === 0) cells = 4
    else if (n === 1) cells = 3
    else if (kind === STRETCH.open) cells = 2 + Math.floor(pick(1) * 3)
    else if (kind !== STRETCH.falls) cells = 1 + Math.floor(pick(1) * 3)
    const last = first + cells - 1
    const cave = kind === STRETCH.cave
    return {
      kind,
      first,
      last,
      character: pick(2),
      from: cave ? first * CELL + MOUTH : 0,
      to: cave ? (last + 1) * CELL - MOUTH : 0,
      roof: cave ? 36 + pick(3) * 12 : 0,
    }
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
    const z = (cell + 0.5 + (pick(0) - 0.5) * 0.3) * CELL
    const hard = difficulty(z)
    const landmark: Landmark = { kind: LANDMARK.none, z, offset: 0, height: 0, radius: 0, depth: 0 }
    const { kind: stretch } = this.stretch(cell)
    if (cell < 2 || stretch === STRETCH.falls || pick(1) > 0.6 + 0.4 * hard) return landmark
    this.locate(z)
    const { width } = this
    const kind = pick(2)
    if (stretch === STRETCH.cave) {
      // Off to one side, since a cave leaves no room to climb over trouble.
      landmark.kind = LANDMARK.pillar
      landmark.offset = (pick(3) < 0.5 ? -1 : 1) * width * (0.5 + pick(4) * 0.3)
      landmark.radius = 1.8 + pick(5) * 1.4
    } else if (stretch === STRETCH.open && kind < 0.3) {
      landmark.kind = LANDMARK.pillar
      landmark.offset = (pick(3) * 2 - 1) * width * 0.5
      landmark.radius = 2.2 + pick(4) * width * 0.1
    } else if (stretch === STRETCH.open && kind < 0.55) {
      landmark.kind = LANDMARK.gate
      landmark.offset = (pick(3) * 2 - 1) * width * 0.25
      landmark.height = 26 + pick(4) * 24
      landmark.radius = 14.5 - 4 * hard
      landmark.depth = 3 + pick(5) * 6
    } else if (kind < 0.7) {
      landmark.kind = LANDMARK.arch
      landmark.height = 24 + pick(3) * 40
      landmark.radius = 3 + pick(4) * 3
    } else if (stretch === STRETCH.open || kind < 0.8) {
      landmark.kind = LANDMARK.bridges
      landmark.height = 18 + pick(3) * 18
      landmark.radius = 2.4 + pick(4) * 1.6
      landmark.depth = landmark.height + 24 + pick(5) * 16
      if (pick(6) < 0.5) {
        const { height } = landmark
        landmark.height = landmark.depth
        landmark.depth = height
      }
    } else {
      landmark.kind = LANDMARK.chokestone
      landmark.offset = (pick(3) * 2 - 1) * width * 0.4
      landmark.height = 26 + pick(4) * 36
      landmark.radius = width * (0.5 + pick(5) * 0.25)
    }
    return landmark
  }

  /** Metres from a point to the nearest rock, roughly; negative inside it. The river isn't rock. */
  distance(x: number, h: number, z: number): number {
    this.locate(z)
    const side = x - this.x
    const slant = Math.sqrt(1 + this.drift * this.drift)
    let rock = Math.max((this.width + lean(h, this.openness) - Math.abs(side)) / slant, h - RIM)

    const cell = Math.floor(z / CELL)
    const { roof, from, to } = this.stretch(cell)
    if (roof > 0) {
      rock = join(rock, Math.max(from - z, z - to, roof - side * side * VAULT - h, h - RIM))
    }
    const mark = this.landmark(cell)
    if (mark.kind !== LANDMARK.none) {
      const dz = z - mark.z
      const dx = side - mark.offset
      const dh = h - mark.height
      let d: number
      if (mark.kind === LANDMARK.arch) {
        const sag = dh + side * side * 0.012
        d = (Math.sqrt(dz * dz + sag * sag) - mark.radius) * 0.9
      } else if (mark.kind === LANDMARK.pillar) {
        const waist = (h - 40) / 62
        d = Math.max(
          (Math.sqrt(dz * dz + dx * dx) - mark.radius * (1 + waist * waist)) * 0.9,
          h - RIM,
        )
      } else if (mark.kind === LANDMARK.gate) {
        // The way through reaches further down than up, like an arch the river once cut.
        const dy = dh < 0 ? dh * 0.55 : dh
        d = Math.max(Math.abs(dz) - mark.depth, mark.radius - Math.sqrt(dx * dx + dy * dy), h - RIM)
      } else if (mark.kind === LANDMARK.bridges) {
        const sag = side * side * 0.01
        const near = Math.sqrt((dz + SPANS) * (dz + SPANS) + (dh + sag) * (dh + sag))
        const other = h - mark.depth + sag
        const far = Math.sqrt((dz - SPANS) * (dz - SPANS) + other * other)
        d = (Math.min(near, far) - mark.radius) * 0.9
      } else {
        d = Math.sqrt(dz * dz + dx * dx + dh * dh) - mark.radius
      }
      rock = join(rock, d)
    }
    const bulge = noise(
      x / NOISE_SCALE + (this.seed & 31),
      h / NOISE_SCALE + ((this.seed >>> 5) & 31),
      z / NOISE_SCALE + ((this.seed >>> 10) & 31),
    )
    return rock + (bulge * 2 - 1) * BULGE
  }
}

/** The nearer of two rocks, rounded off where they meet. */
function join(a: number, b: number): number {
  const blend = Math.max(5 - Math.abs(a - b), 0)
  return Math.min(a, b) - (blend * blend) / 20
}

/** Half the width at the river, and how far the walls lean back. */
function shape({ kind, character }: Stretch, hard: number): [breadth: number, openness: number] {
  if (kind === STRETCH.slot) return [12.5 - 3 * hard, 0.22]
  if (kind === STRETCH.cave) return [18 - 5 * hard, 0.5]
  if (kind === STRETCH.falls) return [27 - 7 * hard, 0.9]
  return [(27 - 9 * hard) * (0.9 + 0.5 * character), 1]
}
