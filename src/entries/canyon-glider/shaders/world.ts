import { BULGE, CELL, KNOT, LANDMARK, NOISE_SCALE, NOISE_SIZE, RIM, SPANS, VAULT } from '../canyon'
import { FRAME } from './frame'

/** Knots and cells uploaded around the camera, and how far rays go within them. */
export const WINDOW_KNOTS = 80
export const WINDOW_CELLS = 12
export const FAR = 1000
/** Floats per cell: its Landmark, then its cave and falls. */
export const CELL_FLOATS = 12
/** Metres after which the rock and water textures repeat, all of them. */
export const TILE = 64

/**
 * The canyon's distance function is canyon.ts's, reading the same course, Landmarks and noise. What
 * is only drawn comes on top: carving, which only ever adds rock so a gap that looks open is open,
 * and the crown of cliffs above RIM, where nothing flies.
 */
export const WORLD = /* wgsl */ `
${FRAME}
struct Cell { place: vec4f, size: vec4f, span: vec4f } // kind, z, offset, height; radius, depth; cave, falls
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> knots: array<vec4f, ${WINDOW_KNOTS}>;
@group(0) @binding(2) var<storage, read> cells: array<Cell, ${WINDOW_CELLS}>;
@group(0) @binding(3) var noiseTile: texture_3d<f32>;
@group(0) @binding(4) var tiled: sampler;
@group(0) @binding(5) var carving: texture_3d<f32>;
@group(0) @binding(6) var surfaces: texture_2d_array<f32>;
@group(0) @binding(7) var panorama: texture_2d<f32>;

const FAR = ${FAR}.0;
const RIM = ${RIM}.0;

struct Course { x: f32, drift: f32, floor: f32, fall: f32, width: f32, openness: f32 }

fn course(z: f32) -> Course {
  let u = clamp(z / ${KNOT}.0, 1.0, ${WINDOW_KNOTS - 3}.0);
  let i = u32(u);
  let t = u - f32(i);
  let s = 1.0 - t;
  let a = s * s * s / 6.0;
  let b = (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0;
  let d = t * t * t / 6.0;
  let c = 1.0 - a - b - d;
  let da = -s * s / 2.0;
  let db = (3.0 * t * t - 4.0 * t) / 2.0;
  let dd = t * t / 2.0;
  let k0 = knots[i - 1u]; let k1 = knots[i]; let k2 = knots[i + 1u]; let k3 = knots[i + 2u];
  let at = k0 * a + k1 * b + k2 * c + k3 * d;
  let slope = (k0.xy * da + k1.xy * db + k2.xy * (-da - db - dd) + k3.xy * dd) / ${KNOT}.0;
  return Course(at.x, slope.x, at.y, -slope.y, at.z, at.w);
}

fn noise(at: vec3f) -> f32 {
  let cell = floor(at);
  let f = at - cell;
  let w = f * f * (3.0 - 2.0 * f);
  return textureSampleLevel(noiseTile, tiled, (cell + w + 0.5) / ${NOISE_SIZE}.0, 0.0).r;
}

fn noiseAt(p: vec3f, h: f32) -> vec3f {
  return vec3f(p.x, h, p.z) / ${NOISE_SCALE}.0 + frame.noise;
}

fn lean(h: f32, openness: f32) -> f32 {
  let bench = clamp(h, 0.0, RIM) / 13.0;
  let rise = clamp((fract(bench) - 0.7) / 0.3, 0.0, 1.0);
  let foot = max(7.0 - h, 0.0);
  return (h * 0.12 + (floor(bench) + rise * rise * (3.0 - 2.0 * rise)) * 1.8) * openness - foot * foot * 0.09;
}

fn join(a: f32, b: f32) -> f32 {
  let blend = max(5.0 - abs(a - b), 0.0);
  return min(a, b) - blend * blend / 20.0;
}

fn cellAt(z: f32) -> u32 {
  return u32(clamp((z - frame.cells) / ${CELL}.0, 0.0, ${WINDOW_CELLS - 1}.0));
}

fn rockAt(p: vec3f, h: f32, c: Course) -> f32 {
  let side = p.x - c.x;
  let steep = max(c.fall - 0.4, 0.0) * 0.5;
  let slant = sqrt(1.0 + c.drift * c.drift + steep * steep);
  var rock = max((c.width + lean(h, c.openness) - abs(side)) / slant, h - RIM);

  let along = (p.z - frame.cells) / ${CELL}.0;
  let cell = cells[cellAt(p.z)];
  if (cell.span.z > 0.0) {
    let roof = (cell.span.z - side * side * ${VAULT} - h) * 0.85;
    rock = join(rock, max(max(cell.span.x - p.z, p.z - cell.span.y), max(roof, h - RIM)));
  }
  let kind = cell.place.x;
  if (kind > 0.5) {
    let dz = p.z - cell.place.y;
    let dx = side - cell.place.z;
    let dh = h - cell.place.w;
    var d: f32;
    if (kind < ${LANDMARK.arch}.5) {
      d = (length(vec2f(dz, dh + side * side * 0.012)) - cell.size.x) * 0.9;
    } else if (kind < ${LANDMARK.pillar}.5) {
      let waist = (h - 40.0) / 62.0;
      d = max((length(vec2f(dz, dx)) - cell.size.x * (1.0 + waist * waist)) * 0.9, h - RIM);
    } else if (kind < ${LANDMARK.gate}.5) {
      d = max(max(abs(dz) - cell.size.y, cell.size.x - length(vec2f(dx, select(dh, dh * 0.55, dh < 0.0)))), h - RIM);
    } else if (kind < ${LANDMARK.bridges}.5) {
      let sag = side * side * 0.01;
      d = (min(length(vec2f(dz + ${SPANS}.0, dh + sag)), length(vec2f(dz - ${SPANS}.0, h - cell.size.y + sag)))
        - cell.size.x) * 0.9;
    } else {
      d = length(vec3f(dz, dx, dh)) - cell.size.x;
    }
    rock = join(rock, d);
  }
  // Landmarks in the next cell aren't looked at, so rays slow down before the border.
  let edge = min(fract(along), 1.0 - fract(along)) * ${CELL}.0 + 14.0;
  return min(rock, max(edge, h - RIM)) + (noise(noiseAt(p, h)) * 2.0 - 1.0) * ${BULGE};
}

/** Terraces and towers behind the rim, far enough back to let the sky and the sun in. */
fn crownAt(p: vec3f, h: f32, c: Course) -> f32 {
  let q = vec3f(p.x, 0.0, p.z) / ${NOISE_SCALE}.0 + frame.noise;
  let broad = noise(q * 0.25);
  let rough = noise(vec3f(q.x, h * 0.02, q.z) * 0.9);
  let up = h - RIM;
  let step = floor(up / 36.0) + smoothstep(0.75, 1.0, fract(up / 36.0));
  let back = c.width + 33.0 * c.openness + 20.0 + broad * 95.0 + up * 0.10 + step * 11.0 + (rough - 0.5) * 16.0;
  let top = RIM + 24.0 + noise(q * 0.4 + 11.0) * 150.0;
  return max((back - abs(p.x - c.x)) * 0.62, (h - top) * 0.7);
}

const DETAIL = 1.15;
fn carved(p: vec3f, h: f32) -> vec4f {
  return textureSampleLevel(carving, tiled, (vec3f(p.x, h, p.z) + vec3f(frame.tile.x, 0.0, frame.tile.z)) / ${TILE}.0, 0.0);
}

/** Distance to rock without carving (x) and to the river (y). */
fn bare(p: vec3f) -> vec2f {
  let c = course(p.z);
  let h = p.y - c.floor;
  var rock = rockAt(p, h, c);
  if (h > RIM - 30.0) { rock = min(rock, crownAt(p, h, c)); }
  return vec2f(rock, h / sqrt(1.0 + c.fall * c.fall));
}

/** Distance to the visible rock (x) and to the river (y). */
fn world(p: vec3f) -> vec2f {
  let c = course(p.z);
  let h = p.y - c.floor;
  var rock = rockAt(p, h, c);
  if (h > RIM - 30.0) { rock = min(rock, crownAt(p, h, c)); }
  let water = h / sqrt(1.0 + c.fall * c.fall);
  if (rock > 2.6) { return vec2f(rock - DETAIL, water); }
  return vec2f(rock - carved(p, h).r * DETAIL, water);
}

fn skyUv(rd: vec3f) -> vec2f {
  let turn = atan2(rd.x, rd.z) / 6.28318 + 0.5;
  let tall = asin(clamp(rd.y, -1.0, 1.0)) / 1.5708;
  return vec2f(turn, sign(tall) * sqrt(abs(tall)) * 0.5 + 0.5);
}
/** The sky, blurred by a mip level. */
fn skyAt(rd: vec3f, blur: f32) -> vec3f { return textureSampleLevel(panorama, tiled, skyUv(rd), blur).rgb; }

/** What far things fade into. */
fn haze(rd: vec3f) -> vec3f {
  let low = normalize(vec3f(rd.x, clamp(rd.y, 0.03, 0.25), rd.z));
  let glow = pow(max(dot(rd, frame.sun), 0.0), 6.0);
  return skyAt(low, 5.0) * 0.85 + frame.sunlight * (0.012 + 0.05 * glow);
}

/** How much sun clears the canyon's rim and the roofs in it, without marching. */
fn rimLight(p: vec3f) -> f32 {
  let c = course(p.z);
  let h = p.y - c.floor;
  // Follow the light up the canyon to where it would have to leave the walls behind.
  let rise = max(RIM - h, 0.0) / frame.sun.y;
  let leaves = p + frame.sun * rise;
  let there = course(leaves.z);
  let half = there.width + 30.0 * there.openness;
  let ragged = noise(noiseAt(p, 0.0).zyx * vec3f(1.0, 0.0, 0.45) + vec3f(0.0, 5.0, 0.0)) * 26.0 - 13.0;
  var lit = smoothstep(-9.0, 9.0, half - abs(leaves.x - there.x) + ragged);
  let middle = p + frame.sun * rise * 0.45;
  let between = course(middle.z);
  lit *= smoothstep(-6.0, 6.0, between.width + 15.0 * between.openness - abs(middle.x - between.x) + ragged * 0.6);
  let cell = cells[cellAt(p.z)];
  if (cell.span.z > 0.0) {
    let deep = min(p.z - cell.span.x, cell.span.y - p.z);
    lit *= 1.0 - smoothstep(-14.0, 6.0, deep) * step(h, cell.span.z);
  }
  return lit;
}

/** How much of the sky's light gets to a place: 1 outside, little deep in a cave. */
fn daylight(p: vec3f, h: f32) -> f32 {
  let cell = cells[cellAt(p.z)];
  if (cell.span.z <= 0.0 || h > cell.span.z + 2.0) { return 1.0; }
  let deep = min(p.z - cell.span.x, cell.span.y - p.z);
  return mix(1.0, 0.10 + 0.55 * exp(-max(deep, 0.0) * 0.024), smoothstep(-8.0, 10.0, deep));
}

fn toGlider(v: vec3f) -> vec3f {
  return vec3f(dot(v, frame.gliderRight), dot(v, frame.gliderUp), dot(v, frame.gliderForward));
}

/** Where a point is on the picture, given a camera; z is the distance in front of it. */
fn project(v: vec3f, right: vec3f, up: vec3f, forward: vec3f, focal: f32) -> vec3f {
  let z = dot(v, forward);
  let near = max(z, 0.01);
  return vec3f(
    dot(v, right) * focal / near / frame.aspect * 0.5 + 0.5,
    0.5 - dot(v, up) * focal / near * 0.5,
    z,
  );
}
fn uvNow(p: vec3f) -> vec3f { return project(p - frame.eye, frame.right, frame.up, frame.forward, frame.focal); }
fn uvThen(p: vec3f) -> vec3f { return project(p - frame.wasEye, frame.wasRight, frame.wasUp, frame.wasForward, frame.wasFocal); }

fn rayAt(pixel: vec2f, size: vec2f) -> vec3f {
  let uv = (pixel * 2.0 - size) / size.y * vec2f(1.0, -1.0);
  return normalize(frame.right * uv.x + frame.up * uv.y + frame.forward * frame.focal);
}
fn dither(at: vec2f) -> f32 {
  let shifted = floor(at) + 5.588238 * (frame.count % 64.0);
  return fract(52.9829189 * fract(dot(shifted, vec2f(0.06711056, 0.00583715))));
}

@vertex fn screen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
`
