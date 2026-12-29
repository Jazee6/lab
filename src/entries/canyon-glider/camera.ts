import type { Canyon } from './canyon'
import type { Pose, Vec3 } from './renderer'

/** Metres the camera trails behind, along the path the glider flew, so it never cuts through rock. */
const TRAIL = 9.5
const ABOVE = 2.1
/** Speeds, in m/s, between which the view widens. */
const CALM = 40
const FAST = 100

export type Shot = {
  eye: Vec3
  right: Vec3
  up: Vec3
  forward: Vec3
  focal: number
}

export type Camera = {
  /** Follows a glider that flew along `path`. */
  chase: (
    subject: Pose & { bank: number; speed: number; skim: number },
    path: Vec3[],
    canyon: Canyon,
    elapsed: number,
  ) => Shot
  /** Circles the place of a crash, `since` seconds after it. */
  mourn: (site: Vec3, canyon: Canyon, since: number, elapsed: number) => Shot
  /** Shakes the picture: 0 to 1. */
  jolt: (strength: number) => void
  reset: () => void
}

/** `still` keeps everything out that isn't needed to fly. */
export function createCamera(still: boolean): Camera {
  let trauma = 0
  let clock = 0
  let wide = 0
  let roll = 0
  let last: Shot | undefined

  /** Smooth, aimless wandering between -1 and 1. */
  const wander = (n: number, pace: number) =>
    (Math.sin(clock * pace * 1.31 + n * 17.1) + Math.sin(clock * pace * 2.17 + n * 5.3)) / 2

  function aim(eye: Vec3, target: Vec3, tilt: number, focal: number, shake: number): Shot {
    const ahead = normalize([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]])
    const side = normalize([ahead[2], 0, -ahead[0]])
    const top = cross(ahead, side)
    const yaw = wander(1, 23) * shake
    const nod = wander(2, 27) * shake
    const forward = normalize([
      ahead[0] + side[0] * yaw + top[0] * nod,
      ahead[1] + side[1] * yaw + top[1] * nod,
      ahead[2] + side[2] * yaw + top[2] * nod,
    ])
    const flat = normalize([forward[2], 0, -forward[0]])
    const above = cross(forward, flat)
    const lean = tilt + wander(3, 19) * shake * 1.4
    return { eye, forward, right: turn(flat, above, -lean), up: turn(above, flat, lean), focal }
  }

  return {
    chase({ position, forward, bank, speed, skim }, path, canyon, elapsed) {
      clock += elapsed
      trauma = Math.max(trauma - elapsed * 1.7, 0)
      const quick = clamp((speed - CALM) / (FAST - CALM))
      const ease = 1 - Math.exp(-elapsed * 2.6)
      wide += (quick - wide) * ease
      roll += (bank - roll) * (1 - Math.exp(-elapsed * 5))

      const eye = along(path, position, position[2] - TRAIL - wide * 1.5)
      canyon.locate(eye[2])
      const ground = canyon.floor
      const room = canyon.distance(eye[0], eye[1] - ground + ABOVE, eye[2])
      eye[1] = Math.max(eye[1] + ABOVE + Math.min(room - 1.4, 0), ground + 0.9)

      const target: Vec3 = [
        position[0] + forward[0] * 16,
        position[1] + forward[1] * 16 + 1.2,
        position[2] + forward[2] * 16,
      ]
      const buffet = still
        ? 0
        : quick * quick * 0.0035 + skim * skim * 0.004 + trauma * trauma * 0.05
      const focal = still ? 1.5 : 1.7 - wide * 0.72
      last = aim(eye, target, still ? 0 : roll * 0.42, focal, buffet)
      return last
    },
    mourn(site, canyon, since, elapsed) {
      clock += elapsed
      trauma = Math.max(trauma - elapsed * 0.9, 0)
      const from = last?.eye ?? site
      const gone = still ? 0 : 1 - Math.exp(-since * 0.9)
      canyon.locate(site[2])
      const inwards = Math.sign(canyon.x - site[0]) || 1
      // Away from the wall and up, as far as there is air.
      let eye = from
      for (const share of [1, 0.7, 0.4, 0.15]) {
        const at: Vec3 = [
          from[0] + ((site[0] - from[0]) * 0.3 + inwards * 5) * gone * share,
          from[1] + ((site[1] - from[1]) * 0.3 + 1.5) * gone * share,
          from[2] + (site[2] - from[2]) * 0.3 * gone * share,
        ]
        canyon.locate(at[2])
        if (canyon.distance(at[0], at[1] - canyon.floor, at[2]) < 1.6) continue
        eye = at
        break
      }
      const shake = still ? 0 : trauma * trauma * 0.055
      const focal = still ? 1.5 : (last?.focal ?? 1.5) + gone * 0.5
      return aim(eye, [site[0], site[1] + 0.6, site[2]], 0, focal, shake)
    },
    jolt(strength) {
      trauma = Math.min(Math.max(trauma, strength), 1)
    },
    reset() {
      trauma = 0
      wide = 0
      roll = 0
      last = undefined
    },
  }
}

/** The point on the flown path at a z behind the glider. */
function along(path: Vec3[], position: Vec3, z: number): Vec3 {
  let after = position
  for (let i = path.length - 1; i >= 0; i--) {
    const point = path[i]!
    if (point[2] <= z) {
      const t = (z - point[2]) / Math.max(after[2] - point[2], 1e-6)
      return [point[0] + (after[0] - point[0]) * t, point[1] + (after[1] - point[1]) * t, z]
    }
    after = point
  }
  return [...after]
}

const clamp = (value: number) => Math.min(Math.max(value, 0), 1)

export function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

/** x right, y up, z forward is left-handed, so this gives up from forward and right. */
export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** `a` turned towards `b`, which is at a right angle to it. */
export function turn(a: Vec3, b: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]
}
