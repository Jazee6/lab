import type { Canyon } from './canyon'
import type { Flight } from './flight'
import type { Renderer, Vec3 } from './renderer'
import { SPRITE } from './shaders/sprites'

const HALF_SPAN = 3.2
/** Metres from rock within which a wingtip throws up dust, and above the river, spray. */
const DUSTY = 5
const SPLASHY = 9

const spread = (size: number) => (Math.random() - 0.5) * 2 * size

/** Where the wingtips are, like flight.ts places them. */
function tips(flight: Flight, floor: number): [left: Vec3, right: Vec3] {
  const tilt = flight.bank * 1.1
  const across = HALF_SPAN / Math.hypot(1, tilt)
  const y = floor + flight.h
  return [
    [flight.x - across, y + across * tilt + 0.5, flight.z],
    [flight.x + across, y - across * tilt + 0.5, flight.z],
  ]
}

/** What a Flight stirs up. None of it is part of the simulation, so it may as well be random. */
export function createEffects(renderer: Renderer) {
  return {
    /** Once per tick. */
    stir(flight: Flight, canyon: Canyon, born: number) {
      canyon.locate(flight.z)
      const { floor } = canyon
      const ends = tips(flight, floor)
      const pace = flight.speed / 60
      ends.forEach((tip, i) => {
        const room = i === 0 ? flight.left : flight.right
        const out = i === 0 ? -1 : 1
        const close = 1 - room / DUSTY
        if (close <= 0) return
        for (let n = close * pace * 5; n > Math.random(); n--) {
          const chip = Math.random() < 0.45
          renderer.spawn({
            kind: chip ? SPRITE.chip : SPRITE.dust,
            at: [
              tip[0] + out * Math.max(room - 0.4, 0),
              tip[1] + spread(1.2),
              tip[2] - Math.random() * 2,
            ],
            speed: [
              -out * (2 + Math.random() * 6),
              1 + spread(4),
              flight.speed * (0.15 + Math.random() * 0.35),
            ],
            life: chip ? 0.9 + Math.random() * 0.7 : 0.9 + Math.random() * 0.9,
            size: chip ? 0.02 + Math.random() * 0.05 : 0.35 + close * 0.5,
            drag: chip ? 0.6 : 2.6,
            born,
          })
        }
      })
      const low = 1 - flight.h / SPLASHY
      if (low > 0) {
        for (let n = low * pace * 14; n > Math.random(); n--) {
          const out = Math.random() < 0.5 ? -1 : 1
          renderer.spawn({
            kind: SPRITE.spray,
            at: [flight.x + out * Math.random() * 2.6, floor + 0.1, flight.z - Math.random() * 2],
            speed: [
              out * (2 + Math.random() * 5),
              3 + low * 9 * Math.random(),
              flight.speed * (0.25 + Math.random() * 0.3),
            ],
            life: 0.5 + Math.random() * 0.7,
            size: 0.03 + Math.random() * 0.09,
            drag: 1.1,
            born,
          })
        }
      }
    },

    /** Draws the wingtips' vapour on, every frame; `grow` once per tick. */
    trail(left: Vec3, right: Vec3, skim: [number, number], load: number, grow: boolean) {
      renderer.trail(
        [...left, Math.min(skim[0] * 1.4 + load, 1)],
        [...right, Math.min(skim[1] * 1.4 + load, 1)],
        grow,
      )
    },

    /** `wet` for a crash into the river. */
    crash(site: Vec3, heading: Vec3, away: Vec3, wet: boolean, born: number) {
      const burst = (
        kind: number,
        count: number,
        [push, scatter]: [number, number],
        life: number,
        [small, large]: [number, number],
        drag: number,
      ) => {
        for (let i = 0; i < count; i++) {
          const force = push * (0.3 + Math.random() * 0.9)
          renderer.spawn({
            kind,
            at: [site[0] + spread(0.9), site[1] + spread(0.6), site[2] + spread(0.9)],
            speed: [
              away[0] * force + heading[0] * force * 0.7 + spread(scatter),
              away[1] * force + heading[1] * force * 0.7 + Math.abs(spread(scatter)),
              away[2] * force + heading[2] * force * 0.7 + spread(scatter),
            ],
            life: life * (0.6 + Math.random() * 0.7),
            size: small + Math.random() * (large - small),
            drag,
            born,
          })
        }
      }
      if (wet) {
        burst(SPRITE.mist, 70, [15, 9], 2.6, [0.25, 0.9], 1.6)
        burst(SPRITE.spray, 520, [17, 9], 2.2, [0.015, 0.09], 0.5)
      } else burst(SPRITE.dust, 64, [17, 15], 3.4, [0.35, 1.1], 2.4)
      if (!wet) burst(SPRITE.chip, 220, [17, 13], 2.6, [0.02, 0.2], 0.4)
      burst(SPRITE.shard, 54, [15, 10], 3, [0.04, 0.24], 0.5)
      if (!wet) burst(SPRITE.spark, 220, [26, 22], 0.8, [0.012, 0.035], 1.2)
    },
  }
}
