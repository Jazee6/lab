import { hash, seedNumber } from './canyon'
import type { Vec3 } from './renderer'

/** The light and air of a whole Canyon. Only drawn and heard: the physics never read it. */
export type Weather = {
  name: 'golden' | 'cleared' | 'dusk' | 'dust'
  /** Towards the sun, or the last of its glow. */
  sun: Vec3
  sunlight: Vec3
  /** How bright the baked sky is, and how much dust scatters the light around the sun. */
  sky: number
  turbidity: number
  /** Added to the sky, bottom and top, for what a clear atmosphere doesn't do by itself. */
  horizon: Vec3
  zenith: Vec3
  /** 0–1 */
  clouds: number
  /** How much light a metre of air loses, and how visible the shafts in it are. */
  haze: number
  shafts: number
  /** 0–1, for puddled ledges and dark, glossy rock. */
  wet: number
  /** 0–1, for grit in the wind. */
  grit: number
  /** Stops added to the automatic exposure. */
  exposure: number
}

const towards = (across: number, up: number, along: number): Vec3 => {
  const length = Math.hypot(across, up, along)
  return [across / length, up / length, along / length]
}

const WEATHERS: Weather[] = [
  {
    name: 'golden',
    sun: towards(0.42, 0.56, 0.78),
    sunlight: [15, 8.8, 4.6],
    sky: 1,
    turbidity: 1,
    horizon: [0.5, 0.24, 0.1],
    zenith: [0, 0, 0.02],
    clouds: 0.42,
    haze: 0.0011,
    shafts: 1,
    wet: 0,
    grit: 0.25,
    exposure: 0,
  },
  {
    name: 'cleared',
    sun: towards(-0.5, 0.74, 0.62),
    sunlight: [15.5, 13.4, 10.6],
    sky: 1.15,
    turbidity: 0.5,
    horizon: [0.12, 0.16, 0.2],
    zenith: [0, 0.01, 0.03],
    clouds: 0.62,
    haze: 0.0012,
    shafts: 0.8,
    wet: 1,
    grit: 0,
    exposure: 0,
  },
  {
    name: 'dusk',
    sun: towards(-0.3, 0.36, 0.9),
    sunlight: [3.4, 1.35, 1.1],
    sky: 0.3,
    turbidity: 1.4,
    horizon: [0.62, 0.2, 0.2],
    zenith: [0.05, 0.08, 0.24],
    clouds: 0.5,
    haze: 0.0012,
    shafts: 0.8,
    wet: 0.35,
    grit: 0.1,
    exposure: -0.35,
  },
  {
    name: 'dust',
    sun: towards(0.24, 0.5, 0.88),
    sunlight: [13, 7.6, 3.4],
    sky: 0.7,
    turbidity: 3,
    horizon: [0.95, 0.5, 0.2],
    zenith: [0.3, 0.17, 0.08],
    clouds: 0.12,
    haze: 0.0026,
    shafts: 1.5,
    wet: 0,
    grit: 1,
    exposure: -0.1,
  },
]

export const weatherOf = (seed: string): Weather =>
  WEATHERS[Math.floor(hash(seedNumber(seed), 0x51ed27) * WEATHERS.length)]!
