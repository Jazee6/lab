import { BULGE, CELL, KNOT, LANDMARK, NOISE_SCALE, NOISE_SIZE, RIM } from './canyon'

/** Knots and cells uploaded around the camera, and how far rays go within them. */
export const WINDOW_KNOTS = 64
export const WINDOW_CELLS = 10
const FAR = 820

/**
 * The canyon's distance function is canyon.ts's, reading the same course, Landmarks and noise.
 * Surface detail only ever adds rock on top of it, so a gap that looks open is open. Positions are
 * relative to a window that travels with the camera, which keeps 32-bit floats precise.
 */
export const SCENE = /* wgsl */ `
struct Frame {
  resolution: vec2f, time: f32, steps: f32,
  eye: vec3f, focal: f32,
  right: vec3f, shafts: f32,
  up: vec3f, dust: f32,          // seconds since the crash, or -1
  forward: vec3f, cells: f32,    // where the first cell starts
  noise: vec3f, gliderOn: f32,
  glider: vec3f, glowLeft: f32,
  gliderRight: vec3f, glowRight: f32,
  gliderUp: vec3f, unused0: f32,
  gliderForward: vec3f, unused1: f32,
}
struct Mark { place: vec4f, size: vec4f }  // kind, z, offset, height; radius, depth
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> knots: array<vec4f, ${WINDOW_KNOTS}>;
@group(0) @binding(2) var<storage, read> marks: array<Mark, ${WINDOW_CELLS}>;
@group(0) @binding(3) var noiseTile: texture_3d<f32>;
@group(0) @binding(4) var tiled: sampler;

const SUN = vec3f(0.5378, 0.6062, 0.5866);
const SUNLIGHT = vec3f(1.0, 0.56, 0.28) * 4.3;
const FAR = ${FAR}.0;

struct Course { x: f32, drift: f32, floor: f32, width: f32 }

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
  let drift = (k0.x * da + k1.x * db + k2.x * (-da - db - dd) + k3.x * dd) / ${KNOT}.0;
  return Course(at.x, drift, at.y, at.z);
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

fn lean(h: f32) -> f32 {
  let bench = clamp(h, 0.0, ${RIM}.0) / 13.0;
  let rise = clamp((fract(bench) - 0.7) / 0.3, 0.0, 1.0);
  let foot = max(7.0 - h, 0.0);
  return h * 0.12 + (floor(bench) + rise * rise * (3.0 - 2.0 * rise)) * 1.8 - foot * foot * 0.09;
}

fn rockAt(p: vec3f, h: f32, c: Course) -> f32 {
  let side = p.x - c.x;
  let slant = sqrt(1.0 + c.drift * c.drift);
  var rock = max((c.width + lean(h) - abs(side)) / slant, h - ${RIM}.0);

  let along = (p.z - frame.cells) / ${CELL}.0;
  let cell = clamp(i32(floor(along)), 0, ${WINDOW_CELLS - 1});
  let mark = marks[cell];
  let kind = mark.place.x;
  if (kind > 0.5) {
    let dz = p.z - mark.place.y;
    let dx = side - mark.place.z;
    var d: f32;
    if (kind < ${LANDMARK.arch}.5) {
      d = (length(vec2f(dz, h - mark.place.w + side * side * 0.012)) - mark.size.x) * 0.9;
    } else if (kind < ${LANDMARK.pillar}.5) {
      let waist = (h - 26.0) / 40.0;
      d = (length(vec2f(dz, dx)) - mark.size.x * (1.0 + waist * waist)) * 0.9;
    } else {
      let hole = mark.size.x - length(vec2f(dx, h - mark.place.w));
      d = max(max(abs(dz) - mark.size.y, hole), h - ${RIM}.0);
    }
    let blend = max(5.0 - abs(rock - d), 0.0);
    rock = min(rock, d) - blend * blend / 20.0;
  }
  // Landmarks in the next cell aren't looked at, so rays slow down before the border.
  let edge = min(fract(along), 1.0 - fract(along)) * ${CELL}.0 + 16.0;
  return min(rock, edge) + (noise(noiseAt(p, h)) * 2.0 - 1.0) * ${BULGE};
}

const DETAIL = 1.15;
fn detail(p: vec3f, h: f32) -> f32 {
  let n = noiseAt(p, h);
  let layers = noise(vec3f(n.x * 2.0, h * 0.62, n.z * 2.0));
  let lumps = noise(n * vec3f(7.0, 9.0, 7.0));
  return smoothstep(0.25, 0.75, layers) * 0.75 + lumps * 0.4;
}

/** Distance to the visible rock (x) and to the river (y). */
fn world(p: vec3f) -> vec2f {
  let c = course(p.z);
  let h = p.y - c.floor;
  let rock = rockAt(p, h, c);
  if (rock > 3.0) { return vec2f(rock - DETAIL, h); }
  return vec2f(rock - detail(p, h), h);
}

fn normalAt(p: vec3f, eps: f32) -> vec3f {
  let e = vec2f(1.0, -1.0) * eps;
  return normalize(e.xyy * world(p + e.xyy).x + e.yyx * world(p + e.yyx).x
    + e.yxy * world(p + e.yxy).x + e.xxx * world(p + e.xxx).x);
}

fn sky(rd: vec3f) -> vec3f {
  let up = clamp(rd.y * 1.4 + 0.12, 0.0, 1.0);
  let toSun = max(dot(rd, SUN), 0.0);
  var color = mix(vec3f(0.95, 0.42, 0.24), vec3f(0.17, 0.20, 0.42), sqrt(up));
  color = mix(color, vec3f(1.0, 0.70, 0.42), pow(toSun, 5.0) * 0.6);
  color += vec3f(1.0, 0.75, 0.45) * (pow(toSun, 60.0) * 0.7 + pow(toSun, 1800.0) * 14.0);
  if (rd.y > 0.02) {
    let q = rd.xz / (rd.y + 0.16) * 2.2;
    let wisps = noise(vec3f(q.x * 0.6, 3.0 + frame.time * 0.01, q.y * 1.7)) * 0.65
      + noise(vec3f(q.x * 1.7, 9.0, q.y * 4.6)) * 0.35;
    color = mix(color, vec3f(1.0, 0.50, 0.36), smoothstep(0.5, 0.85, wisps) * 0.6 * smoothstep(0.02, 0.25, rd.y));
  }
  return color;
}

fn haze(rd: vec3f) -> vec3f {
  let toSun = max(dot(rd, SUN), 0.0);
  return mix(vec3f(0.42, 0.25, 0.30), vec3f(1.05, 0.55, 0.28), pow(toSun, 2.5));
}

/** How much sun clears the canyon's rim, without marching: enough for light shafts. */
fn rimLight(p: vec3f) -> f32 {
  let c = course(p.z);
  let h = p.y - c.floor;
  let reach = (c.width + 12.0 - (p.x - c.x)) * SUN.y / SUN.x;
  let ragged = noise(vec3f(p.z * 0.045 + frame.noise.z * 2.0, 5.0, p.x * 0.01)) * 30.0 - 12.0;
  return smoothstep(-4.0, 6.0, h + reach - ${RIM}.0 + ragged);
}

fn gliderShade(p: vec3f) -> f32 {
  if (frame.gliderOn < 0.5) { return 1.0; }
  let away = p - frame.glider;
  let rise = dot(SUN, frame.gliderUp);
  if (abs(rise) < 0.05) { return 1.0; }
  let t = -dot(away, frame.gliderUp) / rise;
  if (t < 0.0) { return 1.0; }
  let q = away + SUN * t;
  let x = abs(dot(q, frame.gliderRight));
  let z = dot(q, frame.gliderForward);
  let soft = 0.12 + t * 0.012;
  let inside = min(min(1.3 - 0.55 * x - z, z + 0.9 + 0.12 * x), 3.2 - x);
  return 1.0 - 0.85 * smoothstep(-soft, soft, inside);
}

fn shadow(origin: vec3f) -> f32 {
  var t = 0.4;
  var lit = 1.0;
  for (var i = 0; i < 34; i++) {
    let p = origin + SUN * t;
    let d = world(p).x;
    lit = min(lit, 11.0 * d / t);
    if (lit < 0.01 || t > 130.0) { break; }
    t += clamp(d * 0.85, 0.35, 12.0);
  }
  return clamp(lit, 0.0, 1.0);
}

fn occlusion(p: vec3f, n: vec3f) -> f32 {
  var total = 0.0;
  var weight = 1.0;
  for (var i = 1; i <= 4; i++) {
    let d = f32(i * i) * 0.32;
    total += (d - min(world(p + n * d).x, d)) / d * weight;
    weight *= 0.72;
  }
  return clamp(1.0 - total * 0.42, 0.0, 1.0);
}

fn sandstone(p: vec3f, h: f32) -> vec3f {
  let n = noiseAt(p, h);
  let warped = h + noise(n * 2.0) * 7.0;
  let band = noise(vec3f(3.0, warped * 0.23, 1.0));
  let fine = noise(vec3f(n.x * 3.0, warped * 1.9, n.z * 3.0));
  var color = mix(vec3f(0.40, 0.13, 0.075), vec3f(0.74, 0.33, 0.16), smoothstep(0.15, 0.6, band));
  color = mix(color, vec3f(0.88, 0.63, 0.42), smoothstep(0.62, 0.92, band));
  color *= 0.72 + 0.5 * fine;
  return color * (0.85 + 0.3 * noise(n * 23.0));
}

fn shadeRock(p: vec3f, n: vec3f, h: f32, sun: f32, open: f32) -> vec3f {
  let base = sandstone(p, h);
  let direct = max(dot(n, SUN), 0.0) * sun;
  let above = vec3f(0.30, 0.31, 0.56) * (0.35 + 0.65 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
  // Sunlit walls throw warm light across the canyon.
  let bounce = vec3f(0.80, 0.30, 0.13) * (0.20 + 0.34 * clamp(h / 50.0, 0.0, 1.0));
  return base * (SUNLIGHT * direct + (above + bounce) * open);
}

struct Hit { t: f32, water: bool, found: bool }

fn march(ro: vec3f, rd: vec3f, limit: i32, start: f32) -> Hit {
  var t = start;
  for (var i = 0; i < limit; i++) {
    let p = ro + rd * t;
    let d = world(p);
    let near = min(d.x, d.y);
    if (near < 0.012 + 0.0011 * t) { return Hit(t, d.y < d.x, true); }
    if (t > FAR || (d.y > ${RIM}.0 + 6.0 && rd.y > -0.1)) { return Hit(FAR, false, false); }
    t += min(min(d.x * 0.72, d.y * 0.92), 30.0);
  }
  // Out of steps: grazing rays end on whatever they skim.
  return Hit(t, false, t < FAR * 0.9);
}

fn ripples(p: vec3f, t: f32) -> vec3f {
  let q = vec2f(p.x * 0.55, (p.z + frame.noise.z * ${NOISE_SCALE}.0) * 0.32 + frame.time * 0.9);
  let e = 0.35;
  let a = noise(vec3f(q.x, 1.0, q.y)) + 0.5 * noise(vec3f(q.x * 2.7, frame.time * 0.4, q.y * 2.7));
  let b = noise(vec3f(q.x + e, 1.0, q.y)) + 0.5 * noise(vec3f((q.x + e) * 2.7, frame.time * 0.4, q.y * 2.7));
  let c = noise(vec3f(q.x, 1.0, q.y + e)) + 0.5 * noise(vec3f(q.x * 2.7, frame.time * 0.4, (q.y + e) * 2.7));
  let strength = 0.16 / (1.0 + t * 0.012);
  return normalize(vec3f((a - b) * strength, 1.0, (a - c) * strength));
}

fn shadeWater(p: vec3f, rd: vec3f, t: f32) -> vec3f {
  let n = ripples(p, t);
  var r = reflect(rd, n);
  r.y = abs(r.y) + 0.01;
  let hit = march(p + vec3f(0.0, 0.3, 0.0), r, 40, 0.4);
  var mirrored = sky(r);
  if (hit.found) {
    let q = p + r * hit.t;
    let h = q.y - course(q.z).floor;
    let side = normalize(vec3f(course(q.z).x - q.x, 6.0, 0.0));
    mirrored = shadeRock(q, side, h, rimLight(q), 0.8);
    mirrored = mix(mirrored, haze(r), 1.0 - exp(-hit.t * 0.003));
  }
  let fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
  let deep = vec3f(0.05, 0.10, 0.10) * (0.5 + rimLight(p));
  let glint = pow(max(dot(r, SUN), 0.0), 260.0) * 7.0 * rimLight(p);
  return mix(deep, mirrored, clamp(fresnel + 0.12, 0.0, 1.0)) + SUNLIGHT * glint;
}

/** The glider in its own space: x right, y up, z forward. */
fn craft(q: vec3f) -> vec2f {
  let x = abs(q.x);
  let y = q.y - 0.02 - x * x * 0.035;
  let chord = max(q.z - (1.3 - 0.55 * x), -0.9 - 0.12 * x - q.z);
  let wing = max(max(chord * 0.86, x - 3.2), abs(y) - (0.085 - 0.02 * x));
  let hull = (length(q * vec3f(1.0, 1.1, 0.16)) - 0.27) * 0.8;
  let fin = max(max(abs(q.x) - 0.03, abs(q.z + 1.25) - 0.42 + q.y * 0.35), abs(q.y - 0.32) - 0.42);
  let body = min(hull, fin);
  return select(vec2f(wing, 0.0), vec2f(body, 1.0), body < wing);
}

fn toCraft(v: vec3f) -> vec3f {
  return vec3f(dot(v, frame.gliderRight), dot(v, frame.gliderUp), dot(v, frame.gliderForward));
}

fn shadeCraft(q: vec3f, rd: vec3f) -> vec3f {
  let e = vec2f(1.0, -1.0) * 0.004;
  let n = normalize(e.xyy * craft(q + e.xyy).x + e.yyx * craft(q + e.yyx).x
    + e.yxy * craft(q + e.yxy).x + e.xxx * craft(q + e.xxx).x);
  let light = toCraft(SUN);
  let sun = shadow(frame.glider + SUN * 1.5);
  let part = craft(q).y;
  var paint = vec3f(0.66, 0.62, 0.56);
  let stripe = smoothstep(0.02, 0.0, abs(abs(q.x) - 2.55) - 0.28);
  paint = mix(paint, vec3f(0.85, 0.16, 0.07), stripe * (1.0 - part));
  paint = mix(paint, vec3f(0.10, 0.12, 0.16), part * smoothstep(0.35, 0.6, q.z) * smoothstep(1.35, 1.1, q.z) * step(0.05, q.y));
  let through = max(-dot(n, light), 0.0) * 0.35 * (1.0 - part);
  let half = normalize(light - toCraft(rd));
  let gloss = pow(max(dot(n, half), 0.0), 50.0) * 0.5;
  let above = vec3f(0.40, 0.38, 0.62) * (0.55 + 0.45 * n.y) + vec3f(0.5, 0.24, 0.13) * (0.6 - 0.4 * n.y);
  return paint * (SUNLIGHT * (max(dot(n, light), 0.0) + through) * sun + above) + SUNLIGHT * gloss * sun;
}

fn hitCraft(ro: vec3f, rd: vec3f) -> f32 {
  if (frame.gliderOn < 0.5) { return FAR * 2.0; }
  let away = ro - frame.glider;
  let b = dot(away, rd);
  let c = dot(away, away) - 3.6 * 3.6;
  let inside = b * b - c;
  if (inside < 0.0) { return FAR * 2.0; }
  let o = toCraft(away);
  let d = toCraft(rd);
  var t = max(-b - sqrt(inside), 0.0);
  let end = -b + sqrt(inside);
  for (var i = 0; i < 48 && t < end; i++) {
    let near = craft(o + d * t).x;
    if (near < 0.0015 + 0.0002 * t) { return t; }
    t += max(near * 0.8, 0.002);
  }
  return FAR * 2.0;
}

/** Vapour off a wingtip that skims the rock. */
fn vapour(ro: vec3f, rd: vec3f, side: f32, strength: f32, depth: f32) -> f32 {
  if (strength < 0.01) { return 0.0; }
  let tip = frame.glider + frame.gliderRight * side * 3.2 + frame.gliderUp * 0.36 - frame.gliderForward * 1.1;
  var glow = 0.0;
  for (var i = 0; i < 9; i++) {
    let back = f32(i) / 9.0;
    let p = tip - frame.gliderForward * back * 5.5 - ro;
    let t = dot(p, rd);
    if (t < 0.0 || t > depth) { continue; }
    let gap = length(p - rd * t);
    glow += (1.0 - back) * exp(-gap * gap * 60.0);
  }
  return glow * strength;
}

@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = (at.xy * 2.0 - frame.resolution) / frame.resolution.y * vec2f(1.0, -1.0);
  let ro = frame.eye;
  let rd = normalize(frame.right * uv.x + frame.up * uv.y + frame.forward * frame.focal);

  let hit = march(ro, rd, i32(frame.steps), 0.2);
  let craftAt = hitCraft(ro, rd);
  var depth = min(hit.t, FAR);
  var color = sky(rd);
  if (craftAt < depth) {
    depth = craftAt;
    color = shadeCraft(toCraft(ro + rd * craftAt - frame.glider), rd);
  } else if (hit.found) {
    let p = ro + rd * hit.t;
    let h = p.y - course(p.z).floor;
    if (hit.water) {
      color = shadeWater(p, rd, hit.t);
    } else {
      // Texture filtering has 8 bits of precision, which shows as ridges when sampled any closer.
      let n = normalAt(p, 0.11 + 0.0011 * hit.t);
      let sun = select(0.0, shadow(p + n * 0.25) * gliderShade(p), dot(n, SUN) > 0.0);
      color = shadeRock(p, n, h, sun, occlusion(p, n));
      // Damp rock at the waterline.
      color *= mix(0.45, 1.0, smoothstep(0.1, 1.6, h));
    }
  }

  let air = haze(rd);
  let thick = 1.0 - exp(-pow(depth * 0.0031, 1.35));
  color = mix(color, select(air, mix(air, color, 0.65), !hit.found && craftAt > FAR), thick);

  // Shafts of light where the sun gets past the rim.
  let reach = min(depth, 260.0);
  let jitter = fract(52.9829189 * fract(dot(floor(at.xy), vec2f(0.06711056, 0.00583715))));
  var shafts = 0.0;
  let count = i32(frame.shafts);
  for (var i = 0; i < count; i++) {
    let t = (f32(i) + jitter) / frame.shafts * reach;
    shafts += rimLight(ro + rd * t);
  }
  let phase = 0.035 + 0.5 * pow(max(dot(rd, SUN), 0.0), 4.0);
  color += vec3f(1.0, 0.60, 0.33) * shafts / frame.shafts * (1.0 - exp(-reach * 0.0065)) * phase;

  let mist = vapour(ro, rd, -1.0, frame.glowLeft, depth + 0.5) + vapour(ro, rd, 1.0, frame.glowRight, depth + 0.5);
  color += vec3f(1.0, 0.86, 0.70) * mist * 0.6;

  if (frame.dust >= 0.0) {
    let toward = frame.glider - ro;
    let t = max(dot(toward, rd), 0.0);
    let size = 1.5 + 9.0 * (1.0 - exp(-frame.dust * 2.6));
    let q = ro + rd * t;
    let puff = noise(q * 0.45 + vec3f(0.0, -frame.dust, 0.0)) * 0.6 + noise(q * 1.3) * 0.4;
    let body = smoothstep(size, size * 0.2, length(q - frame.glider) + puff * size * 0.8);
    color = mix(color, vec3f(0.86, 0.52, 0.32), body * exp(-frame.dust * 0.8) * 0.95);
  }

  // ACES, then gamma.
  let c = color * 0.62;
  let mapped = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}
`

/** Scales the scene up to the canvas, smoothing edges (FXAA) on the way. */
export const PRESENT = /* wgsl */ `
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;

struct Corner { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Corner {
  let p = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  return Corner(vec4f(p, 0.0, 1.0), p * vec2f(0.5, -0.5) + 0.5);
}

fn at(uv: vec2f) -> vec3f { return textureSampleLevel(scene, smooth_, uv, 0.0).rgb; }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }

@fragment fn fragment(in: Corner) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(scene));
  let middle = at(in.uv);
  let nw = luma(at(in.uv + vec2f(-0.5, -0.5) * px));
  let ne = luma(at(in.uv + vec2f(0.5, -0.5) * px));
  let sw = luma(at(in.uv + vec2f(-0.5, 0.5) * px));
  let se = luma(at(in.uv + vec2f(0.5, 0.5) * px));
  let m = luma(middle);
  let low = min(m, min(min(nw, ne), min(sw, se)));
  let high = max(m, max(max(nw, ne), max(sw, se)));
  var color = middle;
  if (high - low > max(0.03, high * 0.09)) {
    var dir = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    let ease = max((nw + ne + sw + se) * 0.03, 0.008);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + ease), vec2f(-6.0), vec2f(6.0)) * px;
    let a = 0.5 * (at(in.uv - dir / 6.0) + at(in.uv + dir / 6.0));
    let b = a * 0.5 + 0.25 * (at(in.uv - dir * 0.5) + at(in.uv + dir * 0.5));
    let l = luma(b);
    color = select(b, a, l < low || l > high);
  }
  let edge = in.uv - 0.5;
  color *= 1.0 - dot(edge, edge) * 0.55;
  let grain = fract(52.9829189 * fract(dot(floor(in.position.xy), vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(color + grain / 255.0, 1.0);
}
`
