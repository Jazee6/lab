import { GLIDER } from './glider'
import { WORLD } from './world'

/** Pixels per side that share one early ray. */
export const BLOCK = 8

/** Marches one wide ray per block of pixels as far as all of them are sure to be clear. */
export const PROBE = /* wgsl */ `
${WORLD}
@group(1) @binding(0) var starts: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2f(frame.width, frame.height);
  let middle = (vec2f(id.xy) + 0.5) * ${BLOCK}.0;
  let rd = rayAt(middle, size);
  let widen = (${BLOCK / 2}.0 * 1.4143 + 1.0) * 2.0 / (size.y * frame.focal);
  var t = 0.1;
  for (var i = 0; i < 72; i++) {
    let p = frame.eye + rd * t;
    let d = bare(p);
    let clear = min(d.x - DETAIL, d.y) - t * widen;
    if (clear < 0.06 || t > FAR) { break; }
    t += min(clear * 0.8, 40.0);
  }
  textureStore(starts, id.xy, vec4f(t));
}
`

export const SCENE = /* wgsl */ `
${WORLD}
${GLIDER}
@group(1) @binding(0) var starts: texture_2d<f32>;
@group(0) @binding(8) var sharp: sampler;

fn normalAt(p: vec3f, eps: f32) -> vec3f {
  let e = vec2f(1.0, -1.0) * eps;
  return normalize(e.xyy * world(p + e.xyy).x + e.yyx * world(p + e.yyx).x
    + e.yxy * world(p + e.yxy).x + e.xxx * world(p + e.xxx).x);
}

fn shadow(origin: vec3f) -> f32 {
  var t = 0.35;
  var lit = 1.0;
  var done = false;
  for (var i = 0; i < 40; i++) {
    let p = origin + frame.sun * t;
    var d: f32;
    if (t < 14.0) { d = world(p).x; } else { d = bare(p).x - 0.45; }
    lit = min(lit, 22.0 * d / t);
    if (lit < 0.01 || t > 230.0) { done = true; break; }
    t += clamp(d * 0.85, 0.3 + t * 0.018, 18.0);
  }
  // Rays that crawl along a wall never got anywhere; the rim knows better.
  if (!done) { lit = min(lit, rimLight(origin)); }
  lit = clamp(lit, 0.0, 1.0);
  return lit * lit * (3.0 - 2.0 * lit);
}

fn occlusion(p: vec3f, n: vec3f) -> f32 {
  let a = clamp(world(p + n * 0.35).x / 0.35, 0.0, 1.0);
  let b = clamp(world(p + n * 1.6).x / 1.6, 0.0, 1.0);
  let c = clamp(bare(p + n * 6.0).x / 6.0, 0.0, 1.0);
  let d = clamp(bare(p + n * 18.0).x / 18.0, 0.0, 1.0);
  return (0.35 + 0.65 * a) * (0.4 + 0.6 * b) * (0.35 + 0.65 * c) * (0.4 + 0.6 * d);
}

struct Look { albedo: vec3f, normal: vec3f, open: f32, gloss: f32 }

struct Texel { slope: vec2f, height: f32, open: f32 }
fn texel(uv: vec2f, dx: vec2f, dy: vec2f, layer: i32) -> Texel {
  let s = textureSampleGrad(surfaces, sharp, uv, layer, dx, dy);
  return Texel(s.rg * 2.0 - 1.0, s.b, s.a);
}

/** Sandstone, from beds metres high down to grains, projected along the two axes it faces most. */
fn rockLook(p: vec3f, n: vec3f, h: f32, t: f32, rd: vec3f) -> Look {
  let q = vec3f(p.x + frame.tile.x, h, p.z + frame.tile.z);
  // The patch of rock a pixel covers, for filtering that keeps grazing walls sharp.
  let pixel = 1.5 * t / (frame.outHeight * frame.focal);
  let slant = max(abs(dot(rd, n)), 0.06);
  let wide = normalize(cross(n, rd) + vec3f(1e-4, 0.0, 0.0)) * pixel;
  let deep = cross(n, normalize(wide)) * pixel / slant;

  let facing = abs(n);
  let topness = smoothstep(0.5, 0.8, n.y);
  var w = pow(facing, vec3f(6.0));
  w.y = 0.0;
  w /= max(w.x + w.z, 1e-4);

  var tilt = vec3f(0.0); var height = 0.0; var open = 0.0; var near = 0.0;
  let close = smoothstep(46.0, 8.0, t);
  for (var axis = 0; axis < 2; axis++) {
    let weight = select(w.x, w.z, axis == 1);
    if (weight < 0.04 || topness > 0.98) { continue; }
    let uv = select(q.zy, q.xy, axis == 1);
    let dx = select(wide.zy, wide.xy, axis == 1);
    let dy = select(deep.zy, deep.xy, axis == 1);
    let a = texel(uv / 16.0, dx / 16.0, dy / 16.0, 0);
    var slope = a.slope * 0.9; var o = a.open; var hh = a.height;
    if (close > 0.0) {
      let b = texel(uv.yx * vec2f(1.0, 1.0) / 4.0 + 0.37, dx.yx / 4.0, dy.yx / 4.0, 1);
      let c = texel(uv / 4.0, dx / 4.0, dy / 4.0, 0);
      slope += (c.slope * 0.75 + b.slope.yx * 0.18) * close;
      o *= mix(1.0, c.open, close * 0.7);
      hh += (c.height - 0.5) * 0.5 * close;
    }
    tilt += select(vec3f(0.0, slope.y, slope.x), vec3f(slope, 0.0), axis == 1) * weight;
    height += hh * weight; open += o * weight;
  }
  var gravel = Texel(vec2f(0.0), 0.5, 1.0);
  if (topness > 0.02) {
    gravel = texel(q.xz / 8.0, wide.xz / 8.0, deep.xz / 8.0, 1);
    tilt = mix(tilt, vec3f(gravel.slope.x, 0.0, gravel.slope.y) * 0.8, topness);
    height = mix(height, gravel.height, topness);
    open = mix(open, gravel.open, topness);
  }
  let fade = 1.0 / (1.0 + t * 0.004);
  let normal = normalize(n - (tilt - n * dot(tilt, n)) * 0.62 * fade);

  let carve = carved(p, h);
  let m = noiseAt(p, h);
  let warped = h + noise(m * 2.0) * 6.0 + (carve.g - 0.5) * 5.0;
  let band = noise(vec3f(3.0, warped * 0.13, 1.0));
  let thin = noise(vec3f(9.0, warped * 0.9 + height * 0.7, m.z * 0.6));
  var color = mix(vec3f(0.30, 0.095, 0.045), vec3f(0.56, 0.23, 0.10), smoothstep(0.12, 0.55, band));
  color = mix(color, vec3f(0.74, 0.50, 0.31), smoothstep(0.58, 0.88, band));
  color = mix(color, color * vec3f(0.62, 0.50, 0.46), smoothstep(0.62, 0.9, thin) * 0.75);
  color = mix(color, vec3f(0.80, 0.60, 0.42), smoothstep(0.34, 0.1, thin) * 0.35);
  color *= 0.62 + 0.75 * height;
  color *= 0.82 + 0.36 * carve.a;
  // Desert varnish: dark stains that run down from the ledges.
  let stain = smoothstep(0.56, 0.78, carve.b) * smoothstep(0.35, 0.6, noise(m * vec3f(1.3, 0.5, 1.3) + 4.0)) * (1.0 - topness);
  color = mix(color, vec3f(0.075, 0.040, 0.034), stain * 0.72);
  // Sand settles on what faces up.
  let sand = topness * smoothstep(0.7, 0.35, gravel.height + (carve.a - 0.5) * 0.5);
  color = mix(color, vec3f(0.62, 0.36, 0.20) * (0.75 + 0.5 * gravel.height), max(sand * 0.85, topness * 0.4));

  // Damp at the waterline, and everywhere after rain.
  let damp = max(1.0 - smoothstep(0.3, 3.2, h + (height - 0.5) * 1.5),
    frame.wet * (0.35 + 0.65 * smoothstep(0.45, 0.7, carve.b + topness * 0.3)));
  color *= mix(1.0, 0.42, damp);
  return Look(color, normal, open, damp);
}

fn ambient(p: vec3f, n: vec3f, h: f32, sunny: f32) -> vec3f {
  let up = normalize(n + vec3f(0.0, 1.1, 0.0));
  let sky = skyAt(up, 7.0) * (0.45 + 0.55 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0)) * mix(0.55, 1.0, smoothstep(0.0, RIM, h));
  // Sunlit walls throw warm light across the canyon.
  let bounce = frame.sunlight * vec3f(0.62, 0.30, 0.16) * (0.012 + 0.075 * sunny);
  return (sky + bounce) * daylight(p, h);
}

/** The light in the glider's nose, for caves and dusk. */
fn headlight(p: vec3f, n: vec3f) -> f32 {
  if (frame.gliderOn < 0.5) { return 0.0; }
  let away = p - frame.glider - frame.gliderForward * 1.7;
  let gap = length(away);
  let beam = smoothstep(0.80, 0.97, dot(away / gap, frame.gliderForward));
  return beam * (0.25 + 0.75 * max(dot(n, -away / gap), 0.0)) * 700.0 / (60.0 + gap * gap) * exp(-gap * 0.006) * max(frame.lamps - 0.3, 0.0);
}

fn shine(n: vec3f, rd: vec3f, rough: f32) -> f32 {
  let half = normalize(frame.sun - rd);
  let a = rough * rough;
  let c = max(dot(n, half), 0.0);
  let d = c * c * (a * a - 1.0) + 1.0;
  return a * a / (3.14159 * d * d) * 0.25;
}

fn shadeRock(p: vec3f, n: vec3f, h: f32, t: f32, rd: vec3f) -> vec3f {
  let look = rockLook(p, n, h, t, rd);
  let facing = max(dot(look.normal, frame.sun), 0.0) * smoothstep(-0.05, 0.12, dot(n, frame.sun));
  var sun = 0.0;
  let indoors = smoothstep(0.9, 0.35, daylight(p, h));
  if (facing > 0.0 && indoors < 1.0) { sun = shadow(p + n * 0.2) * gliderShade(p) * (1.0 - indoors); }
  let open = occlusion(p, n) * look.open;
  let sunny = rimLight(p + n * 16.0);
  var color = look.albedo * (frame.sunlight * facing * sun / 3.14159 * 1.25 + ambient(p, look.normal, h, sunny) * open);
  color += look.albedo * vec3f(1.0, 0.90, 0.74) * headlight(p, look.normal) * look.open;
  let rough = mix(0.72, 0.26, look.gloss);
  let fresnel = 0.04 + 0.5 * look.gloss * pow(1.0 - max(dot(-rd, look.normal), 0.0), 5.0);
  color += frame.sunlight * shine(look.normal, rd, rough) * facing * sun * 0.5;
  color += skyAt(reflect(rd, look.normal), 5.0) * fresnel * look.gloss * open * daylight(p, h);
  return color;
}

struct Hit { t: f32, water: bool, found: bool }

fn march(ro: vec3f, rd: vec3f, limit: i32, start: f32) -> Hit {
  var t = start;
  let fine = 0.9 / (frame.height * frame.focal);
  for (var i = 0; i < limit; i++) {
    let p = ro + rd * t;
    let d = world(p);
    let near = min(d.x, d.y);
    if (near < 0.006 + fine * t) { return Hit(t, d.y < d.x, true); }
    if (t > FAR || (d.y > RIM + 178.0 && rd.y > 0.0)) { return Hit(FAR, false, false); }
    t += min(min(d.x * 0.78, d.y * 0.95), 34.0);
  }
  // Out of steps: grazing rays end on whatever they skim.
  return Hit(t, false, t < FAR * 0.8);
}

/** White water: 0 on a calm river, 1 in the falls. */
fn churn(z: f32) -> f32 {
  return clamp(max(max(course(z).fall - 0.5, (course(z - 18.0).fall - 0.5) * 0.8), (course(z - 42.0).fall - 0.6) * 0.45), 0.0, 1.0);
}

fn shadeWater(p: vec3f, rd: vec3f, t: f32) -> vec3f {
  let c = course(p.z);
  let white = churn(p.z);
  let flow = frame.time * mix(2.6, 15.0, smoothstep(0.3, 1.0, c.fall));
  let q = vec2f(p.x + frame.tile.x, p.z + frame.tile.z);
  let pixel = 1.5 * t / (frame.outHeight * frame.focal);
  let dx = vec2f(pixel, 0.0);
  let dy = vec2f(0.0, pixel / max(-rd.y, 0.05));
  let a = texel(vec2f(q.x, q.y - flow) / 16.0, dx / 16.0, dy / 16.0, 2);
  let b = texel(vec2f(q.x + 3.0, q.y - flow * 1.35) / 8.0 + 0.4, dx / 8.0, dy / 8.0, 2);
  let d = texel(vec2f(q.y - flow * 0.8, q.x) / 32.0, dy.yx / 32.0, dx.yx / 32.0, 2);
  let calm = 1.0 / (1.0 + t * 0.006);
  // Riffles where the river runs faster than elsewhere.
  let riffle = smoothstep(0.4, 0.75, noise(noiseAt(p, 44.0) * vec3f(1.0, 1.0, 0.5)));
  let tilt = (a.slope * 0.55 + b.slope * 0.5 + d.slope.yx * 0.6) * (0.42 + riffle * 0.34 + white * 0.7) * calm;
  let n = normalize(vec3f(-tilt.x, 1.0, c.fall - tilt.y));
  var r = reflect(rd, n);
  r.y = abs(r.y) + 0.004;
  let lit = rimLight(p);
  let shore = bare(p + vec3f(0.0, 0.4, 0.0)).x;

  var mirrored: vec3f;
  let start = p + vec3f(0.0, 0.25, 0.0);
  let hit = march(start, r, 38, 0.3);
  if (hit.found) {
    let s = start + r * hit.t;
    let sc = course(s.z);
    let h = s.y - sc.floor;
    let side = normalize(vec3f(sc.x - s.x, 5.0, 0.0));
    let m = noiseAt(s, h);
    let band = noise(vec3f(3.0, (h + noise(m * 2.0) * 6.0) * 0.13, 1.0));
    let rock = mix(vec3f(0.33, 0.12, 0.06), vec3f(0.66, 0.38, 0.21), band);
    mirrored = rock * (frame.sunlight * max(dot(side, frame.sun), 0.0) * rimLight(s) * 0.36 + ambient(s, side, h, rimLight(s)) * 0.75);
    mirrored = mix(mirrored, haze(r), 1.0 - exp(-hit.t * frame.haze));
  } else {
    mirrored = skyAt(r, 1.0);
  }
  let own = hitCraft(start, r);
  if (own < hit.t) { mirrored = mix(mirrored, vec3f(0.5) * ambient(p, vec3f(0.0, -1.0, 0.0), 0.0, lit), 0.85); }

  let fresnel = 0.035 + 0.965 * pow(1.0 - max(dot(-rd, n), 0.0), 4.5);
  let light = frame.sunlight * lit * 0.32 + ambient(p, vec3f(0.0, 1.0, 0.0), 6.0, lit) + headlight(p, n) * 0.7;
  // Silty green, sandy where the bed is close.
  let shallow = exp(-max(shore, 0.0) * 0.45);
  let body = mix(vec3f(0.022, 0.105, 0.088), vec3f(0.24, 0.17, 0.095), shallow * 0.75) * light * (0.55 + 0.9 * a.height * d.height * 1.6);
  var color = mix(body, mirrored, clamp(fresnel, 0.0, 1.0));
  color += frame.sunlight * lit * min(shine(n, rd, 0.13), 40.0) * 0.6;

  let lace = a.open * 0.6 + b.open * 0.6;
  let edge = smoothstep(1.5, 0.1, shore + (d.height - 0.5) * 1.6);
  // Falling water tears into strands.
  let plunge = smoothstep(0.55, 1.2, c.fall);
  let strand = texel(vec2f(q.x / 8.0, (q.y - flow * 1.6) / 64.0), dx / 8.0, dy / 64.0, 2);
  let fine = texel(vec2f(q.x / 2.0, (q.y - flow * 2.1) / 32.0 + 0.3), dx / 2.0, dy / 32.0, 2);
  let strands = clamp(strand.height * 0.9 + fine.height * 0.7 - 0.45, 0.0, 1.0);
  let boil = clamp(smoothstep(1.25 - white * 1.0, 1.7 - white * 0.7, lace + d.height * 0.8 + a.height * 0.4) * smoothstep(0.0, 0.25, white), 0.0, 1.0);
  let foam = clamp(mix(boil, 0.25 + strands * 1.1, plunge) + edge * smoothstep(0.35, 0.8, lace) + riffle * smoothstep(1.0, 1.35, lace + a.height * 0.5) * 0.5, 0.0, 1.0);
  let relief = mix(1.0, 0.45 + strands * 0.9, plunge) * (0.75 + 0.5 * a.height);
  return mix(color, vec3f(0.86, 0.88, 0.89) * light * relief * (1.0 + 0.5 * plunge), foam);
}

fn shadeCraft(q: vec3f, rd: vec3f) -> vec3f {
  let e = vec2f(1.0, -1.0) * 0.0025;
  let n = normalize(e.xyy * craft(q + e.xyy).x + e.yyx * craft(q + e.yyx).x
    + e.yxy * craft(q + e.yxy).x + e.xxx * craft(q + e.xxx).x);
  let part = craft(q).y;
  let normal = normalize(frame.gliderRight * n.x + frame.gliderUp * n.y + frame.gliderForward * n.z);
  let place = frame.glider + frame.gliderRight * q.x + frame.gliderUp * q.y + frame.gliderForward * q.z;
  let sun = shadow(frame.glider + frame.sun * 1.5);
  let h = place.y - course(place.z).floor;
  let x = abs(q.x);

  var paint = vec3f(0.80, 0.80, 0.79);
  var rough = 0.22;
  if (part == WING) {
    // Bare carbon behind the leading edge, a warm band near the tips.
    let weave = 0.8 + 0.2 * step(0.5, fract((q.x + q.z) * 22.0)) * step(0.5, fract((q.x - q.z) * 22.0));
    let carbon = smoothstep(0.02, 0.0, abs(q.z - 0.02 + x * 0.012) - 0.035);
    paint = mix(paint, vec3f(0.022) * weave, carbon);
    paint = mix(paint, vec3f(0.80, 0.105, 0.02), smoothstep(0.01, 0.0, abs(x - 2.62) - 0.30));
    paint = mix(paint, vec3f(0.025), smoothstep(0.006, 0.0, abs(x - 1.78) - 0.004) * step(q.z, 0.0));
    paint = mix(paint, vec3f(0.80, 0.105, 0.02), step(3.19, x));
  } else if (part == HULL) {
    paint = mix(paint, vec3f(0.80, 0.105, 0.02), smoothstep(0.012, 0.0, abs(q.y - 0.55) - 0.10) * step(q.z, -1.6));
    paint = mix(paint, vec3f(0.03), smoothstep(0.01, 0.0, abs(q.y + 0.02) - 0.012) * step(-1.5, q.z));
  } else if (part == GLASS) {
    // The pilot's helmet and shoulders behind tinted glass.
    let head = smoothstep(0.02, 0.0, length((q - vec3f(0.0, 0.24, 0.52)) * vec3f(1.0, 1.0, 0.7)) - 0.11);
    paint = mix(vec3f(0.018, 0.022, 0.028), vec3f(0.55, 0.50, 0.42), head * 0.7);
    rough = 0.06;
  }
  let facing = max(dot(normal, frame.sun), 0.0);
  let through = max(-dot(normal, frame.sun), 0.0) * 0.12 * step(part, WING);
  var color = paint * (frame.sunlight * (facing + through) * sun * 0.40 + ambient(place, normal, h, rimLight(place)));
  let fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, normal), 0.0), 5.0);
  let r = reflect(rd, normal);
  let seen = mix(skyAt(r, select(4.0, 1.5, part == GLASS)), haze(r) * vec3f(0.55, 0.36, 0.28), smoothstep(0.35, -0.1, r.y));
  color += seen * fresnel * mix(0.35, 1.0, smoothstep(0.0, RIM, h)) * (1.0 - frame.cave * 0.85);
  color += frame.sunlight * min(shine(normal, rd, rough), 30.0) * facing * sun;
  return color;
}

/** Wingtip and tail lights, brighter as the light goes. */
fn lamps(ro: vec3f, rd: vec3f, depth: f32) -> vec3f {
  if (frame.gliderOn < 0.5) { return vec3f(0.0); }
  var sum = vec3f(0.0);
  for (var i = 0; i < 3; i++) {
    let bend = 10.24 * (0.022 + frame.flex * 0.045) + 0.24;
    let spot = array<vec3f, 3>(vec3f(-3.22, bend, 0.1), vec3f(3.22, bend, 0.1), vec3f(0.0, 0.82, -2.45))[i];
    let hue = array<vec3f, 3>(vec3f(1.0, 0.04, 0.02), vec3f(0.03, 1.0, 0.22), vec3f(1.0, 0.95, 0.9) * frame.strobe * 7.0)[i];
    let at = frame.glider + frame.gliderRight * spot.x + frame.gliderUp * spot.y + frame.gliderForward * spot.z - ro;
    let t = dot(at, rd);
    if (t < 0.0 || t > depth + 0.4) { continue; }
    let gap = length(at - rd * t);
    sum += hue * (exp(-gap * gap * 900.0) * 9.0 + exp(-gap * 9.0) * 0.16);
  }
  return sum * frame.lamps;
}

struct Drawn { @location(0) color: vec4f, @location(1) motion: vec4f }

@fragment fn main(@builtin(position) at: vec4f) -> Drawn {
  let size = vec2f(frame.width, frame.height);
  let ro = frame.eye;
  let rd = rayAt(at.xy + vec2f(frame.jitterX, frame.jitterY), size);

  let start = textureLoad(starts, vec2i(at.xy) / ${BLOCK}, 0).r;
  let craftAt = hitCraft(ro, rd);
  var hit = Hit(FAR, false, false);
  if (start < min(FAR, craftAt)) { hit = march(ro, rd, i32(frame.steps), start); }
  var depth = min(hit.t, FAR);
  var color: vec3f;
  var place = ro + rd * depth;
  var before = uvThen(place);
  var solid = 0.0;
  if (craftAt < depth) {
    depth = craftAt;
    place = ro + rd * depth;
    let q = toGlider(place - frame.glider);
    color = shadeCraft(q, rd);
    before = uvThen(frame.wasGlider + frame.wasGliderRight * q.x + frame.wasGliderUp * q.y + frame.wasGliderForward * q.z);
    solid = 1.0;
  } else if (hit.found) {
    let h = place.y - course(place.z).floor;
    if (hit.water) {
      color = shadeWater(place, rd, depth);
    } else {
      color = shadeRock(place, normalAt(place, 0.05 + 0.0012 * depth), h, depth, rd);
    }
  } else {
    color = skyAt(rd, 0.0);
    let toSun = dot(rd, frame.sun);
    let veil = exp(-dot(color, vec3f(0.12)));
    color += frame.sunlight * (smoothstep(0.99990, 0.99996, toSun) * 60.0 + pow(max(toSun, 0.0), 900.0) * 1.2) * veil;
    before = project(rd, frame.wasRight, frame.wasUp, frame.wasForward, frame.wasFocal);
    depth = FAR;
  }
  color += lamps(ro, rd, depth);

  let now = (at.xy + vec2f(frame.jitterX, frame.jitterY)) / size;
  return Drawn(vec4f(min(color, vec3f(400.0)), 1.0), vec4f(now - before.xy, depth, solid));
}
`

/** Light and shadow in the air, at half the resolution: what it adds (rgb) and lets through (a). */
export const AIR = /* wgsl */ `
${WORLD}
@group(1) @binding(0) var motion: texture_2d<f32>;

@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let size = vec2f(frame.width, frame.height);
  let pixel = vec2i(at.xy * 2.0);
  let depth = textureLoad(motion, min(pixel, vec2i(size) - 1), 0).z;
  let rd = rayAt(vec2f(pixel) + 0.5, size);
  let far = haze(rd);
  let c = dot(rd, frame.sun);
  let phase = 0.05 + 0.10 * pow(max(c, 0.0), 2.0) + 0.55 * pow(max(c, 0.0), 14.0);
  let reach = min(depth, 420.0);
  let count = 14;
  let jitter = dither(at.xy);
  var light = vec3f(0.0);
  var through = 1.0;
  var last = 0.0;
  for (var i = 0; i < count; i++) {
    // Closer samples are closer together.
    let k = (f32(i) + jitter) / f32(count);
    let t = k * k * reach;
    let p = frame.eye + rd * t;
    let step = max(t - last, 0.0);
    last = t;
    let ground = course(p.z);
    let h = p.y - ground.floor;
    var thick = frame.haze * (0.35 + 1.5 * exp(-max(h, 0.0) * 0.022));
    let indoors = daylight(p, h);
    let puff = noise(noiseAt(p, h) - vec3f(0.0, frame.time * 0.12, 0.0));
    thick *= (0.45 + 1.1 * puff) * mix(0.5, 1.0, indoors);
    // Spray hangs in the air below falls.
    let cell = cells[cellAt(p.z)];
    var spray = 0.0;
    if (cell.span.w > 0.0) {
      let past = p.z - cell.span.w - 26.0;
      let cloud = exp(-past * past / select(3600.0, 380.0, past < 0.0)) * exp(-max(h, 0.0) / (16.0 + max(past, 0.0) * 0.2));
      spray = cloud * smoothstep(0.2, 0.85, noise(noiseAt(p, h) * vec3f(2.0, 1.5, 1.5) - vec3f(0.0, frame.time * 0.5, frame.time * 0.35)) + cloud * 0.4) * 0.055;
    }
    let lit = rimLight(p);
    let all = thick + spray;
    let seen = exp(-all * step);
    let glow = frame.sunlight * lit * phase * (frame.shafts * thick * 2.6 + spray * 1.6) / max(all, 1e-6)
      + mix(far, vec3f(dot(far, vec3f(0.3, 0.6, 0.1))) * 1.35, spray / max(all, 1e-6)) * (0.35 + 0.3 * smoothstep(0.0, RIM, h)) * indoors;
    light += through * (1.0 - seen) * glow;
    through *= seen;
  }
  let rest = exp(-max(depth - reach, 0.0) * frame.haze * 0.9);
  if (depth < FAR) {
    light += through * (1.0 - rest) * far;
    through *= rest;
  } else {
    through = mix(1.0, through, 0.55);
    light *= 0.55;
  }
  return vec4f(light, through);
}
`
