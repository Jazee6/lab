import { TABLE_SIZE } from './shapes'

/**
 * World units are the icon's own (a 24×24 box centred on the origin, y up, z towards the viewer).
 * Every particle is a single ink: form comes only from its opacity, so draw order doesn't matter.
 */
const COMMON = /* wgsl */ `
struct Frame {
  center: vec2f,      // the icon's centre, in clip space
  unit: vec2f,        // one world unit, in clip space
  yaw: f32,
  pitch: f32,
  time: f32,
  dt: f32,
  pointer: vec2f,
  pointerVelocity: vec2f,
  ink: vec3f,
  dark: f32,          // 1 when the ink is light on a dark page
  flask: f32,         // 1 for the flask, 0 for an icon table
  since: f32,         // seconds since the shape changed
  alpha: f32,
  pointerOn: f32,
  slosh: vec2f,
  point: vec2f,       // a particle's radius, in clip space
}
struct Particle {
  position: vec3f,
  shade: f32,
  velocity: vec3f,
  unused: f32,
}
@group(0) @binding(0) var<uniform> frame: Frame;
`

export const SIMULATE = /* wgsl */ `
${COMMON}
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read> shape: array<vec4f, ${TABLE_SIZE}>;

const TAU = 6.2831853;
const LIGHT = vec3f(-0.42, 0.68, 0.6);
const LIQUID_LEVEL = -2.6;

struct Goal {
  position: vec3f,
  normal: vec3f,
  shade: f32,
  lit: f32,       // how much the light direction matters, 0–1
  snap: bool,     // jump there instead of travelling
}

fn hash(value: u32) -> u32 {
  let state = value * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
fn random4(seed: u32) -> vec4f {
  let a = hash(seed);
  let b = hash(a);
  let c = hash(b);
  return vec4f(vec4u(a, b, c, hash(c))) / 4294967295.0;
}

/** The flask's inner radius at a height. */
fn flaskRadius(y: f32) -> f32 {
  let cone = 2.245 + (3.04 - y) * 0.5466;
  let corner = 6.0 + sqrt(max(0.0, 4.0 - pow(min(y + 8.0, 0.0), 2.0)));
  return clamp(min(cone, corner), 2.0, 8.0) * 0.93;
}

fn liquidLevel(xz: vec2f) -> f32 {
  let ripple = sin(xz.x * 1.1 + frame.time * 2.1) * 0.12 + sin(xz.y * 1.4 - frame.time * 1.7) * 0.1;
  return LIQUID_LEVEL + clamp(dot(xz, frame.slosh), -2.4, 2.4) + ripple;
}

fn flaskGoal(r: vec4f, q: vec4f) -> Goal {
  let angle = r.y * TAU;
  let around = vec2f(cos(angle), sin(angle));
  if (r.x < 0.42) {
    let glass = shape[u32(r.z * ${TABLE_SIZE - 1}.0)];
    return Goal(
      vec3f(around.x * glass.x, glass.y, around.y * glass.x),
      vec3f(around.x * glass.z, glass.w, around.y * glass.z),
      1.0, 0.0, false,
    );
  }
  if (r.x < 0.9) {
    // Liquid: a third of it on the surface, the rest filling the volume below.
    let surface = q.x < 0.34;
    let depth = select(pow(q.y, 0.8), 0.0, surface);
    let flat_ = mix(LIQUID_LEVEL, -9.7, depth);
    let reach = flaskRadius(flat_) * sqrt(r.z);
    let xz = around * reach;
    let y = mix(liquidLevel(xz), -9.7, depth);
    let inside = min(1.0, flaskRadius(y) / max(length(xz), 0.001));
    return Goal(
      vec3f(xz.x * inside, y, xz.y * inside),
      vec3f(0.0, 1.0, 0.0),
      select(0.34 + 0.3 * depth, 0.95, surface), 0.0, false,
    );
  }
  // Bubbles: hollow spheres rising through the liquid, thinning into vapour up the neck.
  let bubble = random4(u32(r.z * 26.0) + 7919u);
  let life = fract(frame.time * mix(0.07, 0.16, bubble.x) + bubble.y);
  let y = mix(-9.0, 11.5, life);
  let vapour = smoothstep(LIQUID_LEVEL, LIQUID_LEVEL + 5.0, y);
  let radius = mix(0.22, 0.62, bubble.z) * (1.0 + vapour * 1.6);
  let drift = vec2f(sin(frame.time * 1.3 + bubble.w * TAU), cos(frame.time * 1.1 + bubble.y * TAU));
  let lane = vec2f(cos(bubble.w * TAU), sin(bubble.w * TAU)) * sqrt(bubble.z) * 0.72;
  let axis = (lane + drift * 0.08) * max(flaskRadius(y) - radius, 0.2);
  let z = q.x * 2.0 - 1.0;
  let normal = vec3f(sqrt(1.0 - z * z) * around, z);
  return Goal(
    vec3f(axis.x, y, axis.y) + normal * radius,
    normal,
    1.4 * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.45, 0.9, life)), 0.0, life < 0.03,
  );
}

fn iconGoal(r: vec4f, q: vec4f) -> Goal {
  let slot = r.x * ${TABLE_SIZE - 1}.0;
  var entry = shape[u32(slot)];
  // Fill the gap to the next sample, unless that one belongs to another stroke.
  let next = shape[min(u32(slot) + 1u, ${TABLE_SIZE - 1}u)];
  if (distance(entry.xy, next.xy) < 0.2) {
    entry = vec4f(mix(entry.xy, next.xy, fract(slot)), entry.zw);
  }
  let along = vec2f(cos(entry.z), sin(entry.z));
  let across = vec2f(-along.y, along.x);
  let half_ = vec2f(0.9, 1.5);  // half the stroke's width and depth
  // Walk the strip's cross-section: front and back faces, then the two sides.
  var side = 1.0;
  var section: vec2f;
  var normal: vec2f;
  if (r.y < half_.x / (half_.x + half_.y)) {
    side = select(-1.0, 1.0, r.z < 0.62);
    section = vec2f(q.x * 2.0 - 1.0, side);
    normal = vec2f(0.0, side);
  } else {
    side = select(-1.0, 1.0, r.z < 0.5);
    section = vec2f(side, q.x * 2.0 - 1.0);
    normal = vec2f(side, 0.0);
  }
  // A share of the particles draws the edges, which keeps the icon crisp.
  let edge = q.y < 0.3;
  if (edge) { section = sign(section + vec2f(0.0001)); }
  var plane = across * section.x;
  var outward = across * normal.x;
  if (entry.w > 0.5) {
    // Round end: bend the strip's width around a half circle.
    let turn = section.x * TAU * 0.25;
    let spread = select(sqrt(q.z), 1.0, edge || abs(normal.x) > 0.5);
    let bend = select(turn, (q.w - 0.5) * TAU * 0.5, edge || abs(normal.x) > 0.5);
    let ray = along * cos(bend) + across * sin(bend);
    plane = ray * spread;
    outward = ray * abs(normal.x);
  }
  return Goal(
    vec3f(entry.xy + plane * half_.x, section.y * half_.y),
    vec3f(outward, normal.y),
    select(0.85, 1.25, edge), 1.0, false,
  );
}

fn dustGoal(r: vec4f, q: vec4f) -> Goal {
  let angle = r.y * TAU + frame.time * mix(0.02, 0.09, q.x);
  let radius = mix(9.0, 19.0, sqrt(r.z));
  let height = (q.y * 2.0 - 1.0) * 12.0 + sin(frame.time * 0.3 + q.z * TAU);
  return Goal(
    vec3f(cos(angle) * radius, height, sin(angle) * radius * 0.6),
    vec3f(0.0, 0.0, 1.0), 0.5 * (1.0 - r.z * 0.6), 0.0, false,
  );
}

fn turn(v: vec3f) -> vec3f {
  let y = vec2f(cos(frame.yaw), sin(frame.yaw));
  let p = vec2f(cos(frame.pitch), sin(frame.pitch));
  let a = vec3f(v.x * y.x + v.z * y.y, v.y, v.z * y.x - v.x * y.y);
  return vec3f(a.x, a.y * p.x - a.z * p.y, a.y * p.y + a.z * p.x);
}

/** Divergence-free, so particles swirl instead of clumping. */
fn flow(p: vec3f, t: f32) -> vec3f {
  return vec3f(
    sin(p.y * 0.55 + t) + cos(p.z * 0.43 - t * 0.7),
    sin(p.z * 0.51 + t * 1.1) + cos(p.x * 0.47 + t * 0.6),
    sin(p.x * 0.59 - t * 0.9) + cos(p.y * 0.41 + t * 0.8),
  );
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) invocation: vec3u) {
  let id = invocation.x;
  if (id >= arrayLength(&particles)) { return; }
  let r = random4(id);
  let q = random4(id ^ 0x9e3779b9u);
  let dust = q.w > 0.975;

  var goal: Goal;
  if (dust) { goal = dustGoal(r, q); }
  else if (frame.flask > 0.5) { goal = flaskGoal(r, q); }
  else { goal = iconGoal(r, q); }

  let target_ = turn(goal.position);
  let normal = turn(goal.normal);
  var shade = goal.shade;
  if (goal.lit > 0.5) {
    let light = max(dot(normal, normalize(LIGHT)), 0.0);
    shade *= mix(1.25 - light, 0.3 + light, frame.dark);
  } else if (!dust && frame.flask > 0.5 && r.x < 0.42) {
    // Glass is only visible where it turns away from the viewer.
    shade *= 0.1 + 1.3 * pow(1.0 - abs(normal.z), 2.0);
  }
  shade *= clamp(1.0 + target_.z * 0.03, 0.55, 1.3);

  var particle = particles[id];
  if (goal.snap && frame.since > 1.0) {
    particle.position = target_;
    particle.velocity = vec3f(0.0);
  }

  // After a change each particle lets go for a moment, drifts, then is pulled in.
  let delay = r.w * 0.22;
  let grip = smoothstep(delay, delay + 0.4, frame.since);
  let loose = 1.0 - smoothstep(0.1, 0.9, frame.since);
  var force = (target_ - particle.position) * mix(38.0, 70.0, q.z) * grip;
  force += flow(particle.position, frame.time) * (0.5 + 60.0 * loose);

  let away = particle.position.xy - frame.pointer;
  let near = exp(-dot(away, away) / 6.5) * frame.pointerOn;
  let push = away / max(length(away), 0.05) * 95.0 + frame.pointerVelocity * 5.0;
  force += vec3f(push, (r.y - 0.5) * 120.0) * near;

  particle.velocity = (particle.velocity + force * frame.dt) * exp(-10.5 * frame.dt);
  particle.position += particle.velocity * frame.dt;
  particle.shade = mix(particle.shade, shade, 1.0 - exp(-7.0 * frame.dt));
  particles[id] = particle;
}
`

export const DRAW = /* wgsl */ `
${COMMON}
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

const CAMERA = 64.0;

struct Varying {
  @builtin(position) position: vec4f,
  @location(0) corner: vec2f,
  @location(1) @interpolate(flat) alpha: f32,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) id: u32) -> Varying {
  let particle = particles[id];
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2.0 - 1.0;
  let scale = CAMERA / max(CAMERA - particle.position.z, 8.0);
  let place = frame.center + particle.position.xy * frame.unit * scale;
  return Varying(
    vec4f(place + corner * frame.point * scale, 0.0, 1.0),
    corner,
    clamp(particle.shade * frame.alpha, 0.0, 1.0),
  );
}

@fragment
fn fragment(in: Varying) -> @location(0) vec4f {
  let alpha = in.alpha * (1.0 - smoothstep(0.45, 1.0, length(in.corner)));
  return vec4f(frame.ink * alpha, alpha);
}
`
