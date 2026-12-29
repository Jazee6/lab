/**
 * What every pass knows about the picture being drawn. Each row is 16 bytes: a vec3f and a number, or
 * four numbers. Positions are relative to a window that travels with the camera, which keeps 32-bit
 * floats precise.
 */
const ROWS = [
  ['eye', 'time'],
  ['right', 'focal'],
  ['up', 'aspect'],
  ['forward', 'steps'],
  ['wasEye', 'wasFocal'],
  ['wasRight', 'flash'],
  ['wasUp', 'fade'],
  ['wasForward', 'blur'],
  ['width', 'height', 'outWidth', 'outHeight'],
  ['jitterX', 'jitterY', 'count', 'fresh'],
  // Where the noise starts, where the first cell does, and the window's place in the tiled textures.
  ['noise', 'cells'],
  ['tile', 'hdr'],
  ['origin', 'padding'],
  ['sun', 'haze'],
  ['sunlight', 'shafts'],
  ['wet', 'grit', 'exposure', 'elapsed'],
  ['glider', 'gliderOn'],
  ['gliderRight', 'flex'],
  ['gliderUp', 'roll'],
  ['gliderForward', 'pitch'],
  ['wasGlider', 'speed'],
  ['wasGliderRight', 'cave'],
  ['wasGliderUp', 'lamps'],
  ['wasGliderForward', 'strobe'],
] as const

type Row = (typeof ROWS)[number]
type Vectors = Extract<Row, readonly [string, string]>[0]
type Numbers =
  | Extract<Row, readonly [string, string]>[1]
  | Extract<Row, readonly [string, string, string, string]>[number]
export type FrameValues = Record<Vectors, readonly [number, number, number]> &
  Record<Numbers, number>

export const FRAME_FLOATS = ROWS.length * 4

export const FRAME = /* wgsl */ `
struct Frame {
${ROWS.map((row) =>
  row.length === 2
    ? `  ${row[0]}: vec3f, ${row[1]}: f32,`
    : `  ${row.map((name) => `${name}: f32`).join(', ')},`,
).join('\n')}
}
`

export function packFrame(values: FrameValues, into: Float32Array) {
  ROWS.forEach((row, i) => {
    if (row.length === 2) into.set([...values[row[0]], values[row[1]]], i * 4)
    else {
      into.set(
        row.map((name) => values[name]),
        i * 4,
      )
    }
  })
}
