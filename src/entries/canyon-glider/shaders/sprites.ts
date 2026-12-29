import { TILE, WORLD } from './world'

/** Sprites thrown up by a Flight, in a ring: the oldest make way. Three vec4f each. */
export const SPRITES = 1536
export const SPRITE_FLOATS = 12
/** Specks that always hang in the air, so speed shows even far from the walls. */
export const MOTES = 700
export const SPRITE = { dust: 0, spray: 1, chip: 2, shard: 3, spark: 4, mist: 5 } as const
/** Points along each wingtip's trail. */
export const TRAIL_POINTS = 48

const LIGHT = /* wgsl */ `
@group(1) @binding(0) var motion: texture_2d<f32>;
fn airLight(p: vec3f) -> vec3f {
  let h = p.y - course(p.z).floor;
  return frame.sunlight * rimLight(p) * 0.17 + skyAt(vec3f(0.0, 1.0, 0.0), 7.0) * mix(0.35, 0.9, smoothstep(0.0, RIM, h)) * (1.0 - frame.cave * 0.8);
}
/** 0 behind something solid, 1 well in front of it. */
fn clearOf(at: vec2f, depth: f32, soft: f32) -> f32 {
  return clamp((textureLoad(motion, vec2i(at), 0).z - depth) / soft, 0.0, 1.0);
}
`

export const SPRITE_PASS = /* wgsl */ `
${WORLD}
${LIGHT}
struct Sprite { place: vec4f, speed: vec4f, look: vec4f } // born; life; size, kind, drag, seed
@group(1) @binding(1) var<storage, read> sprites: array<Sprite>;

struct Corner {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
  @location(2) @interpolate(flat) kind: f32,
  @location(3) depth: f32,
  @location(4) @interpolate(flat) seed: f32,
}

fn random(n: f32) -> vec3f { return fract(sin(vec3f(n, n + 1.7, n + 3.1) * vec3f(12.9898, 78.233, 37.719)) * 43758.5453); }

@vertex fn corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Corner {
  let square = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
  var out: Corner;
  out.position = vec4f(0.0, 0.0, -1.0, 1.0);
  out.uv = square;
  var p: vec3f; var moved: vec3f; var size: f32; var color: vec4f;
  if (i < ${MOTES}u) {
    let r = random(f32(i));
    let drift = vec3f(sin(frame.time * 0.3 + r.x * 40.0), cos(frame.time * 0.4 + r.y * 30.0), frame.time * 0.9 * r.z) * 0.8;
    let half = ${TILE / 2}.0;
    let around = r * ${TILE}.0 + drift - frame.tile - frame.eye;
    p = frame.eye + around - floor(around / ${TILE}.0 + 0.5) * ${TILE}.0;
    size = 0.012 + 0.018 * r.y;
    moved = vec3f(0.0);
    let reach = length(p - frame.eye);
    color = vec4f(airLight(p) * mix(vec3f(1.0), vec3f(1.0, 0.72, 0.5), frame.grit), 
      (0.30 + 0.5 * frame.grit) * smoothstep(half, half * 0.5, reach) * smoothstep(1.0, 4.0, reach));
    out.kind = -1.0;
    out.seed = r.z;
  } else {
    let s = sprites[i - ${MOTES}u];
    let age = frame.time - s.place.w;
    if (age < 0.0 || age > s.speed.w || s.speed.w <= 0.0) { return out; }
    let left = 1.0 - age / s.speed.w;
    let drag = max(s.look.z, 0.01);
    let carried = (1.0 - exp(-drag * age)) / drag;
    let kind = s.look.y;
    let weight = array<f32, 6>(0.4, 7.0, 13.0, 13.0, 9.0, 3.0)[u32(kind)];
    p = s.place.xyz - frame.origin + s.speed.xyz * carried - vec3f(0.0, weight * age * age * 0.5 / (1.0 + drag * age * 0.5), 0.0);
    moved = s.speed.xyz * exp(-drag * age) - vec3f(0.0, weight * age / (1.0 + drag * age), 0.0);
    size = s.look.x;
    var alpha = 1.0;
    let light = airLight(p);
    let puff = kind < 0.5 || kind > 4.5;
    if (puff) {
      size *= 1.0 + 4.5 * (1.0 - exp(-age * 2.2));
      alpha = left * left * 0.42 * min(age * 14.0, 1.0);
      color = vec4f(light * mix(vec3f(0.50, 0.19, 0.09), vec3f(1.05, 0.52, 0.29), s.look.w), alpha);
      if (kind > 4.5) { color = vec4f(light * vec3f(1.0, 1.08, 1.1), alpha * 1.3); }
    } else if (kind < 1.5) {
      size *= 1.0 + 1.6 * age;
      color = vec4f(light * vec3f(1.05, 1.12, 1.15), left * 0.55);
    } else if (kind < 2.5) {
      color = vec4f(light * vec3f(0.56, 0.20, 0.09) * (0.5 + 0.8 * abs(sin(age * 11.0 + s.look.w * 30.0))), min(left * 4.0, 1.0));
    } else if (kind < 3.5) {
      let paint = select(select(vec3f(0.92), vec3f(0.05), s.look.w < 0.25), vec3f(0.9, 0.16, 0.03), s.look.w > 0.75);
      color = vec4f(light * paint * (0.35 + 1.1 * abs(sin(age * (7.0 + s.look.w * 9.0) + s.look.w * 20.0))), min(left * 5.0, 1.0));
    } else {
      color = vec4f(vec3f(60.0, 20.0, 4.0) * left * left, left);
    }
    out.kind = select(kind, 0.0, puff);
    out.seed = s.look.w;
  }
  // Seen during the shutter's opening, a speck is a streak.
  let a = uvNow(p);
  let b = uvThen(p - moved * frame.elapsed);
  if (a.z < 0.4 || b.z < 0.4) { return out; }
  let ndc = vec2f(a.x * 2.0 - 1.0, 1.0 - a.y * 2.0);
  let was = vec2f(b.x * 2.0 - 1.0, 1.0 - b.y * 2.0);
  let aspect = vec2f(frame.aspect, 1.0);
  let half = size * frame.focal / a.z;
  var streak = (ndc - was) * aspect * frame.blur * 0.5;
  if (out.kind > -0.5 && out.kind < 0.5) { streak *= 0.0; }
  let length2 = length(streak);
  streak *= min(1.0, 0.35 / max(length2, 1e-5));
  let along = select(vec2f(0.0, 1.0), normalize(streak), length2 > 1e-5);
  let across = vec2f(-along.y, along.x);
  let thin = max(half, 0.7 / frame.height);
  let long = thin + length(streak);
  var spin = 0.0;
  var shape = square;
  if (out.kind > 1.5 && out.kind < 3.5) {
    spin = (frame.time + out.seed * 9.0) * (3.0 + out.seed * 6.0);
    // Tumbling, a flat piece shows its edge twice a turn; pieces of the wings are long.
    shape.x *= 0.12 + 0.88 * abs(cos(spin * 1.7 + out.seed * 40.0));
    if (out.kind > 2.5) { shape.y *= 1.0 + 5.0 * fract(out.seed * 7.3); }
  }
  let turned = vec2f(shape.x * cos(spin) - shape.y * sin(spin), shape.x * sin(spin) + shape.y * cos(spin));
  let offset = across * turned.x * thin + along * turned.y * long;
  // A streak spreads the same light over a longer line.
  out.color = vec4f(color.rgb, color.a * min(half / thin, 1.0) * mix(1.0, thin / long, 0.6));
  out.position = vec4f(ndc + offset / aspect, 0.5, 1.0);
  out.depth = a.z;
  return out;
}

@fragment fn paint(in: Corner) -> @location(0) vec4f {
  let r = length(in.uv);
  var body: f32;
  var light = 1.0;
  var soft = 0.4;
  if (in.kind > 1.5 && in.kind < 3.5) {
    let corner = abs(in.uv.x) + abs(in.uv.y) * (0.6 + in.seed) + 0.25 * sin(in.uv.x * 5.0 + in.seed * 50.0);
    body = smoothstep(1.3, 1.15, corner) * smoothstep(1.0, 0.9, max(abs(in.uv.x), abs(in.uv.y)));
  } else if (in.kind > -0.5 && in.kind < 0.5) {
    let turn = in.seed * 40.0;
    let swirl = noise(vec3f(in.uv * 1.5 + turn, frame.time * 0.5 + turn)) * 0.6 + noise(vec3f(in.uv * 3.6 - turn, turn)) * 0.4;
    body = smoothstep(1.0, 0.15, r + (0.5 - swirl) * 1.3) * smoothstep(1.0, 0.7, r);
    soft = 1.6;
    // Lit like a ball of dust, with the sun on one side and shade in its folds.
    let sunward = vec2f(dot(frame.sun, frame.right), dot(frame.sun, frame.up));
    light = clamp(0.62 + 0.55 * dot(in.uv, sunward), 0.2, 1.3) * (0.45 + 1.1 * swirl);
  } else {
    body = exp(-r * r * 3.5) - 0.03;
  }
  let alpha = clamp(body, 0.0, 1.0) * in.color.a * clearOf(in.position.xy, in.depth, soft);
  if (alpha < 0.003) { discard; }
  return vec4f(in.color.rgb * light * alpha, alpha);
}
`

/** Vapour the wingtips leave where they flew close to rock. */
export const TRAIL_PASS = /* wgsl */ `
${WORLD}
${LIGHT}
@group(1) @binding(1) var<storage, read> points: array<vec4f>; // strength in w

struct Edge { @builtin(position) position: vec4f, @location(0) across: f32, @location(1) color: vec4f, @location(2) depth: f32 }

@vertex fn edge(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Edge {
  var out: Edge;
  out.position = vec4f(0.0, 0.0, -1.0, 1.0);
  let tip = i / ${TRAIL_POINTS - 1}u;
  let at = tip * ${TRAIL_POINTS}u + i % ${TRAIL_POINTS - 1}u;
  let here = points[at + (v >> 1u)];
  let a = uvNow(points[at].xyz - frame.origin);
  let b = uvNow(points[at + 1u].xyz - frame.origin);
  let own = select(a, b, (v >> 1u) == 1u);
  if (a.z < 0.6 || b.z < 0.6 || points[at].w + points[at + 1u].w < 0.01) { return out; }
  let aspect = vec2f(frame.aspect, 1.0);
  let line = (b.xy - a.xy) * vec2f(1.0, -1.0) * aspect;
  let along = select(vec2f(0.0, 1.0), normalize(line), length(line) > 1e-6);
  let age = 1.0 - f32(i % ${TRAIL_POINTS - 1}u + (v >> 1u)) / ${TRAIL_POINTS - 1}.0;
  let side = f32(v & 1u) * 2.0 - 1.0;
  let width = (0.025 + age * 0.22) * frame.focal / own.z;
  let ndc = vec2f(own.x * 2.0 - 1.0, 1.0 - own.y * 2.0) + vec2f(-along.y, along.x) * side * width / aspect;
  out.position = vec4f(ndc, 0.5, 1.0);
  out.across = side;
  out.depth = own.z;
  out.color = vec4f(airLight(here.xyz - frame.origin) * 1.3 + 0.02, here.w * (1.0 - age) * (1.0 - age) * 0.42);
  return out;
}
@fragment fn paint(in: Edge) -> @location(0) vec4f {
  let alpha = (exp(-in.across * in.across * 4.0) - 0.018) * in.color.a * clearOf(in.position.xy, in.depth, 0.3);
  return vec4f(in.color.rgb * alpha, alpha);
}
`

/** The scene seen through the air; sprites go on top. */
export const COMPOSE = /* wgsl */ `
${WORLD}
@group(1) @binding(0) var scene: texture_2d<f32>;
@group(1) @binding(1) var air: texture_2d<f32>;
@group(1) @binding(2) var smooth_: sampler;
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let fog = textureSampleLevel(air, smooth_, at.xy / vec2f(frame.width, frame.height), 0.0);
  return vec4f(textureLoad(scene, vec2i(at.xy), 0).rgb * fog.a + fog.rgb, 1.0);
}
`
