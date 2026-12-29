/**
 * Runs once at the start: every texture in the game is computed here instead of downloaded. All noise
 * wraps around, so the textures tile.
 */
export const ROCK_SIZE = 1024
export const CARVING_SIZE = 128
export const SKY_SIZE = [2048, 1024] as const

const NOISE = /* wgsl */ `
fn hash3(p: vec3i) -> vec3f {
  var v = vec3u(p) * vec3u(1664525u, 1013904223u, 374761393u) + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777215.0;
}
fn wrapped(p: vec3i, period: i32) -> vec3i { return ((p % period) + period) % period; }

/** Gradient noise from 0 to 1. */
fn soft(p: vec3f, period: i32) -> f32 {
  let i = vec3i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var sum = 0.0;
  for (var k = 0; k < 8; k++) {
    let corner = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    let g = hash3(wrapped(i + corner, period)) * 2.0 - 1.0;
    let w = mix(1.0 - u, u, vec3f(corner));
    sum += dot(g, f - vec3f(corner)) * w.x * w.y * w.z;
  }
  return clamp(sum * 0.75 + 0.5, 0.0, 1.0);
}
fn cloudy(p: vec3f, period: i32, octaves: i32) -> f32 {
  var sum = 0.0; var weight = 0.5; var total = 0.0;
  var q = p; var size = period;
  for (var i = 0; i < octaves; i++) {
    sum += soft(q, size) * weight; total += weight;
    q = q * 2.0 + 17.0; size *= 2; weight *= 0.5;
  }
  return sum / total;
}
/** Distance to the nearest and second nearest of scattered points, and which cell the nearest is in. */
fn cells(p: vec3f, period: i32) -> vec3f {
  let i = vec3i(floor(p));
  let f = p - floor(p);
  var near = vec3f(9.0, 9.0, 0.0);
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z);
    let h = hash3(wrapped(i + o, period));
    let d = length(vec3f(o) + h - f);
    if (d < near.x) { near = vec3f(d, near.x, h.x); } else if (d < near.y) { near.y = d; }
  } } }
  return near;
}
fn cells2(p: vec2f, period: i32) -> vec3f {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  var near = vec3f(9.0, 9.0, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y);
    let h = hash3(vec3i(wrapped(vec3i(i + o, 0), period).xy, 5));
    let d = length(vec2f(o) + h.xy - f);
    if (d < near.x) { near = vec3f(d, near.x, h.z); } else if (d < near.y) { near.y = d; }
  } }
  return near;
}
`

/** Heights of rock faces (layer 0), of gravel ledges (layer 1) and of water (layer 2). */
export const BAKE_HEIGHT = /* wgsl */ `
${NOISE}
@group(0) @binding(0) var heights: texture_storage_2d_array<rgba16float, write>;

fn face(uv: vec2f) -> vec2f {
  let warp = cloudy(vec3f(uv * 4.0, 1.5), 4, 4) - 0.5;
  // Thin beds of sand, some harder than others.
  let bed = uv.y * 40.0 + warp * 5.0;
  let k = i32(floor(bed));
  let a = hash3(vec3i(((k % 40) + 40) % 40, 3, 9)).x;
  let b = hash3(vec3i((((k + 1) % 40) + 40) % 40, 3, 9)).x;
  let beds = mix(a, b, smoothstep(0.55, 1.0, fract(bed)));
  let laminae = soft(vec3f(uv.x * 6.0, uv.y * 150.0 + warp * 18.0, 0.5), 6 * 25);
  // Joints: long cracks around blocks that are wider than high.
  let bent = uv + vec2f(cloudy(vec3f(uv * 8.0, 7.5), 8, 3), cloudy(vec3f(uv * 8.0, 3.5), 8, 3)) * 0.07;
  let block = cells2(bent * vec2f(4.0, 13.0), 52);
  // Only some of the rock has cracked.
  let whole = smoothstep(0.64, 0.55, cloudy(vec3f(uv * 3.0, 9.5), 3, 3));
  let joint = mix(smoothstep(0.0, 0.05, block.y - block.x), 1.0, whole * 0.97);
  // Wind has hollowed out a few spots, mostly where the rock is soft.
  let pits = cells2(bent * 48.0, 48);
  let pit = smoothstep(0.06, 0.40, pits.x + step(0.07 + 0.12 * a, pits.z));
  let grain = cloudy(vec3f(uv * 96.0, 2.5), 96, 3);
  let rough = cloudy(vec3f(uv * 14.0, 5.5), 14, 5);
  let height = beds * 0.24 + laminae * 0.07 + rough * 0.42 + grain * 0.10 + block.z * 0.12
    - (1.0 - joint) * 0.16 - (1.0 - pit) * 0.06;
  return vec2f(height, mix(0.45, 1.0, joint) * mix(0.75, 1.0, pit) * smoothstep(0.1, 0.5, rough + beds * 0.2));
}
fn gravel(uv: vec2f) -> vec2f {
  var height = cloudy(vec3f(uv * 10.0, 8.5), 10, 5) * 0.5;
  var gap = 1.0;
  for (var i = 0; i < 3; i++) {
    let scale = array<i32, 3>(11, 29, 67)[i];
    let stone = cells2(uv * f32(scale) + f32(i) * 3.0, scale);
    let there = step(stone.z, 0.55);
    let dome = sqrt(max(0.0, 1.0 - stone.x * stone.x * 4.6)) * there;
    height = max(height, dome * (0.62 / f32(i + 1)) + height * 0.6);
    gap = min(gap, mix(1.0, smoothstep(0.55, 0.3, stone.x) * 0.5 + 0.5, there));
  }
  return vec2f(height, gap);
}
fn water(uv: vec2f) -> vec2f {
  var sum = 0.0; var weight = 0.5; var size = 5;
  for (var i = 0; i < 6; i++) {
    let n = soft(vec3f(uv * f32(size), f32(i) + 0.5), size);
    sum += (1.0 - abs(n * 2.0 - 1.0)) * weight;
    weight *= 0.52; size *= 2;
  }
  let foam = cells2(uv * 24.0 + cloudy(vec3f(uv * 12.0, 4.5), 12, 3) * 2.0, 24);
  return vec2f(sum, smoothstep(0.55, 0.05, foam.y - foam.x) * cloudy(vec3f(uv * 32.0, 6.5), 32, 4) * 1.6);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / ${ROCK_SIZE}.0;
  var made: vec2f;
  if (id.z == 0u) { made = face(uv); } else if (id.z == 1u) { made = gravel(uv); } else { made = water(uv); }
  textureStore(heights, id.xy, id.z, vec4f(made, 0.0, 1.0));
}
`

/** Turns heights into slope (rg), height (b) and how open to light a spot is (a). */
export const BAKE_SURFACE = /* wgsl */ `
@group(0) @binding(0) var heights: texture_2d_array<f32>;
@group(0) @binding(1) var surface: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2i(id.xy);
  let last = ${ROCK_SIZE - 1};
  let l = textureLoad(heights, (at + vec2i(-1, 0)) & vec2i(last), id.z, 0).r;
  let r = textureLoad(heights, (at + vec2i(1, 0)) & vec2i(last), id.z, 0).r;
  let d = textureLoad(heights, (at + vec2i(0, -1)) & vec2i(last), id.z, 0).r;
  let u = textureLoad(heights, (at + vec2i(0, 1)) & vec2i(last), id.z, 0).r;
  let own = textureLoad(heights, at, id.z, 0);
  var around = 0.0;
  for (var i = 0; i < 12; i++) {
    let angle = f32(i) * 2.4;
    let reach = 3.0 + f32(i) * 2.0;
    let o = vec2i(vec2f(cos(angle), sin(angle)) * reach);
    around += max(textureLoad(heights, (at + o) & vec2i(last), id.z, 0).r - own.r, 0.0);
  }
  let slope = vec2f(r - l, u - d) * array<f32, 3>(9.0, 7.0, 6.0)[id.z];
  let open = clamp(own.g * (1.0 - around * 0.55), 0.0, 1.0);
  textureStore(surface, at, id.z, vec4f(clamp(slope * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), own.r, open));
}
`

/** What erosion left standing on the walls, in metres when scaled by DETAIL (r), plus noise to colour it. */
export const BAKE_CARVING = /* wgsl */ `
${NOISE}
@group(0) @binding(0) var carving: texture_storage_3d<rgba16float, write>;

fn ledges(y: f32, count: i32, salt: i32, sharp: f32) -> f32 {
  let k = i32(floor(y));
  let a = hash3(vec3i(((k % count) + count) % count, salt, 1)).x;
  let b = hash3(vec3i((((k + 1) % count) + count) % count, salt, 1)).x;
  return mix(a, b, smoothstep(sharp, 1.0, fract(y)));
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / ${CARVING_SIZE}.0;
  let warp = cloudy(p * 4.0, 4, 3) - 0.5;
  let broad = cloudy(p * vec3f(6.0, 3.0, 6.0), 6 * 3, 3);
  let big = ledges(p.y * 14.0 + warp * 2.4, 14, 2, 0.6);
  let small = ledges(p.y * 37.0 + warp * 4.0, 37, 5, 0.5);
  // Vertical joints split the ledges into blocks.
  let bent = (cloudy(p * vec3f(8.0, 8.0, 8.0) + 3.0, 8, 3) - 0.5) * 1.6;
  let columns = cells(vec3f(p.x * 8.0 + warp + bent, p.y * 3.0, p.z * 8.0 - warp - bent), 24);
  let joint = mix(1.0, smoothstep(0.0, 0.24, columns.y - columns.x), smoothstep(0.38, 0.6, broad));
  let lumps = cloudy(p * 16.0, 16, 3);
  let height = (big * 0.42 + small * 0.2) * smoothstep(0.25, 0.6, broad + columns.z * 0.25)
    + lumps * 0.3 + columns.z * 0.18;
  let streaks = cloudy(vec3f(p.x * 26.0, p.y * 2.0, p.z * 26.0) , 26 * 2, 3);
  textureStore(carving, id, vec4f(clamp(height * mix(0.5, 1.0, joint), 0.0, 1.0), broad, streaks, lumps));
}
`

/** The sky as a panorama: scattering in clear air, then clouds lit by the sun. */
export const BAKE_SKY = /* wgsl */ `
${NOISE}
struct Sky {
  sun: vec3f, sky: f32,
  sunlight: vec3f, turbidity: f32,
  horizon: vec3f, clouds: f32,
  zenith: vec3f, seed: f32,
}
@group(0) @binding(0) var panorama: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var<uniform> look: Sky;

const GROUND = 6371.0;
const TOP = 6471.0;
const RAYLEIGH = vec3f(0.0058, 0.0135, 0.0331);

fn leave(r: f32, up: f32, radius: f32) -> f32 {
  return -r * up + sqrt(max(r * r * (up * up - 1.0) + radius * radius, 0.0));
}
fn thickness(height: f32) -> vec2f { return exp(-vec2f(height) / vec2f(8.0, 1.2)); }

fn air(rd: vec3f) -> vec3f {
  let ro = vec3f(0.0, GROUND + 1.2, 0.0);
  let span = leave(ro.y, rd.y, TOP);
  let mie = 0.0045 * look.turbidity;
  var depth = vec2f(0.0);
  var red = vec3f(0.0); var white = vec3f(0.0);
  for (var i = 0; i < 24; i++) {
    let a = pow(f32(i) / 24.0, 2.0) * span;
    let b = pow(f32(i + 1) / 24.0, 2.0) * span;
    let p = ro + rd * (a + b) * 0.5;
    let r = length(p);
    let here = thickness(r - GROUND) * (b - a);
    depth += here;
    let up = dot(p / r, look.sun);
    let out = leave(r, up, TOP);
    var beyond = vec2f(0.0);
    for (var j = 0; j < 6; j++) {
      beyond += thickness(length(p + look.sun * out * (f32(j) + 0.5) / 6.0) - GROUND) * out / 6.0;
    }
    let through = exp(-(RAYLEIGH * (depth.x + beyond.x) + mie * 1.1 * (depth.y + beyond.y)));
    red += through * here.x;
    white += through * here.y;
  }
  let c = dot(rd, look.sun);
  let g = 0.76;
  let spread = 0.0597 * (1.0 + c * c);
  let glow = 0.1194 * (1.0 - g * g) * (1.0 + c * c) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * c, 1.5));
  return (red * RAYLEIGH * spread + white * mie * glow) * 22.0;
}

fn density(p: vec3f) -> f32 {
  let q = p / 9000.0 + look.seed;
  let band = smoothstep(0.0, 0.25, (p.y - 2200.0) / 1700.0) * smoothstep(1.0, 0.35, (p.y - 2200.0) / 1700.0);
  let shape = cloudy(q * vec3f(8.0, 14.0, 6.0), 64, 4);
  let detail = cloudy(q * vec3f(60.0, 90.0, 50.0), 512, 3);
  let cover = mix(0.66, 0.36, look.clouds);
  return clamp((shape - cover) * 4.5 - (1.0 - detail) * 0.5, 0.0, 1.0) * band;
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / vec2f(${SKY_SIZE[0]}.0, ${SKY_SIZE[1]}.0);
  let turn = (uv.x - 0.5) * 6.28318;
  // More rows near the horizon, which is what the canyon shows most of.
  let lift = uv.y * 2.0 - 1.0;
  let tall = lift * abs(lift) * 1.5708;
  let rd = vec3f(sin(turn) * cos(tall), sin(tall), cos(turn) * cos(tall));
  let up = max(rd.y, 0.004);
  let above = normalize(vec3f(rd.x, up, rd.z));
  let low = exp(-up * 7.0);
  let facing = 0.5 + 0.5 * dot(normalize(vec3f(rd.x, 0.0, rd.z) + vec3f(0.0, 0.0, 1e-5)), normalize(vec3f(look.sun.x, 0.0, look.sun.z)));
  var color = air(above) * look.sky + look.horizon * low * (0.25 + 0.75 * facing * facing) + look.zenith * (1.0 - low);

  if (rd.y > 0.02) {
    let base = 2200.0 / rd.y;
    let size = 1700.0 / rd.y / 40.0;
    var light = vec3f(0.0); var through = 1.0;
    let c = dot(rd, look.sun);
    let rim = 0.35 + 1.9 * pow(max(c, 0.0), 6.0) + 5.0 * pow(max(c, 0.0), 60.0);
    for (var i = 0; i < 40 && through > 0.02; i++) {
      let p = rd * (base + (f32(i) + 0.5) * size);
      let here = density(p);
      if (here < 0.004) { continue; }
      var shade = 0.0;
      for (var j = 1; j <= 5; j++) { shade += density(p + look.sun * f32(j * j) * 45.0) * f32(j) * 90.0; }
      let lit = exp(-shade * 0.012) * (1.0 - exp(-here * 9.0) * 0.6) + 0.12 * exp(-shade * 0.002);
      let seen = exp(-here * min(size, 220.0) * 0.022);
      let glow = look.sunlight * lit * rim * 0.22 + (look.zenith * 1.2 + look.horizon * 0.35 + vec3f(0.10, 0.13, 0.19) * look.sky);
      light += through * (1.0 - seen) * glow;
      through *= seen;
    }
    // Far clouds sink into the haze.
    let clear = exp(-base / 16000.0);
    color = mix(color, color * through + light, clear);
  }
  textureStore(panorama, id.xy, vec4f(max(color, vec3f(0.0)), 1.0));
}
`

/** Halves a texture level by level. */
export const bakeMips = (format: GPUTextureFormat) => /* wgsl */ `
@group(0) @binding(0) var larger: texture_2d<f32>;
@group(0) @binding(1) var to: texture_storage_2d<${format}, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2i(id.xy) * 2;
  textureStore(to, id.xy, (textureLoad(larger, at, 0) + textureLoad(larger, at + vec2i(1, 0), 0)
    + textureLoad(larger, at + vec2i(0, 1), 0) + textureLoad(larger, at + vec2i(1, 1), 0)) * 0.25);
}
`
