import { FRAME } from './frame'

/**
 * Builds the full picture out of this frame's few pixels and the pictures before it. Every frame looks
 * through slightly different points, so over a few of them each pixel gets its own.
 */
export const RESOLVE = /* wgsl */ `
${FRAME}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var scene: texture_2d<f32>;
@group(0) @binding(2) var motion: texture_2d<f32>;
@group(0) @binding(3) var past: texture_2d<f32>;
@group(0) @binding(4) var smooth_: sampler;
@group(0) @binding(5) var picture: texture_storage_2d<rgba16float, write>;

fn squash(c: vec3f) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b))); }
fn unsquash(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.002); }

/** A sharper read than bilinear, which would blur the picture a bit more every frame. */
fn recall(uv: vec2f, size: vec2f) -> vec3f {
  let at = uv * size;
  let middle = floor(at - 0.5) + 0.5;
  let f = at - middle;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let a = (middle - 1.0) / size;
  let b = (middle + w2 / w12) / size;
  let c = (middle + 2.0) / size;
  var sum = squash(textureSampleLevel(past, smooth_, b, 0.0).rgb) * w12.x * w12.y;
  sum += squash(textureSampleLevel(past, smooth_, vec2f(a.x, b.y), 0.0).rgb) * w0.x * w12.y;
  sum += squash(textureSampleLevel(past, smooth_, vec2f(c.x, b.y), 0.0).rgb) * w3.x * w12.y;
  sum += squash(textureSampleLevel(past, smooth_, vec2f(b.x, a.y), 0.0).rgb) * w12.x * w0.y;
  sum += squash(textureSampleLevel(past, smooth_, vec2f(b.x, c.y), 0.0).rgb) * w12.x * w3.y;
  return max(sum / (w12.x * w12.y + (w0.x + w3.x) * w12.y + w12.x * (w0.y + w3.y)), vec3f(0.0));
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let out = vec2f(frame.outWidth, frame.outHeight);
  let size = vec2f(frame.width, frame.height);
  if (f32(id.x) >= out.x || f32(id.y) >= out.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) / out;
  // Where this pixel is among the jittered samples.
  let at = uv * size - vec2f(frame.jitterX, frame.jitterY);
  let middle = vec2i(floor(at));
  let last = vec2i(size) - 1;
  var sum = vec3f(0.0); var weights = 0.0; var best = 0.0;
  var mean = vec3f(0.0); var square = vec3f(0.0);
  var nearest = vec4f(0.0, 0.0, 1e9, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let k = clamp(middle + vec2i(x, y), vec2i(0), last);
    let c = squash(textureLoad(scene, k, 0).rgb);
    let away = vec2f(middle + vec2i(x, y)) + 0.5 - at;
    let w = exp(-dot(away, away) * 2.6);
    sum += c * w; weights += w; best = max(best, w);
    mean += c; square += c * c;
    let m = textureLoad(motion, k, 0);
    if (m.z < nearest.z) { nearest = m; }
  } }
  let now = sum / weights;
  mean /= 9.0;
  let spread = sqrt(max(square / 9.0 - mean * mean, vec3f(0.0)));
  let source = uv - nearest.xy;
  var color = now;
  if (frame.fresh < 0.5 && all(source > vec2f(0.0)) && all(source < vec2f(1.0))) {
    let speed = length(nearest.xy * out);
    let slack = spread * mix(1.5, 0.9, clamp(speed / 40.0, 0.0, 1.0)) + 0.002;
    let old = clamp(recall(source, out), mean - slack, mean + slack);
    let share = clamp(mix(0.035, 0.16, best) + clamp(speed / 500.0, 0.0, 0.10), 0.0, 1.0);
    color = mix(old, now, share);
  }
  textureStore(picture, id.xy, vec4f(unsquash(color), 1.0));
}
`

const SCREEN = /* wgsl */ `
struct Corner { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Corner {
  let p = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  return Corner(vec4f(p, 0.0, 1.0), p * vec2f(0.5, -0.5) + 0.5);
}
`

/** Bloom goes down through ever smaller pictures and back up, adding them together. */
export const BLOOM_DOWN = /* wgsl */ `
${SCREEN}
@group(0) @binding(0) var larger: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;
fn tap(uv: vec2f) -> vec4f {
  let c = min(textureSampleLevel(larger, smooth_, uv, 0.0).rgb, vec3f(120.0));
  let w = 1.0 / (1.0 + dot(c, vec3f(0.2, 0.7, 0.1)) * 0.25);
  return vec4f(c * w, w);
}
@fragment fn down(in: Corner) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(larger));
  var sum = tap(in.uv) * 4.0;
  sum += tap(in.uv + vec2f(-1.0, -1.0) * px) + tap(in.uv + vec2f(1.0, -1.0) * px)
    + tap(in.uv + vec2f(-1.0, 1.0) * px) + tap(in.uv + vec2f(1.0, 1.0) * px);
  sum += (tap(in.uv + vec2f(-2.0, 0.0) * px) + tap(in.uv + vec2f(2.0, 0.0) * px)
    + tap(in.uv + vec2f(0.0, -2.0) * px) + tap(in.uv + vec2f(0.0, 2.0) * px)) * 0.5;
  return vec4f(sum.rgb / sum.a, 1.0);
}
@fragment fn up(in: Corner) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(larger));
  var sum = textureSampleLevel(larger, smooth_, in.uv, 0.0).rgb * 4.0;
  for (var i = 0; i < 4; i++) {
    let side = array<vec2f, 4>(vec2f(1.0, 0.0), vec2f(-1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, -1.0))[i] * px;
    sum += textureSampleLevel(larger, smooth_, in.uv + side, 0.0).rgb * 2.0;
    sum += textureSampleLevel(larger, smooth_, in.uv + side + vec2f(side.y, side.x), 0.0).rgb;
  }
  return vec4f(sum / 16.0, 1.0);
}
`

/** Eyes adjust: slowly to the dark of a cave, quickly to the light at its end. */
export const EXPOSE = /* wgsl */ `
${FRAME}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var small: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> exposure: array<f32>;
@compute @workgroup_size(1) fn main() {
  let size = vec2i(textureDimensions(small));
  var sum = 0.0; var weights = 0.0;
  for (var y = 0; y < size.y; y++) { for (var x = 0; x < size.x; x++) {
    let c = textureLoad(small, vec2i(x, y), 0).rgb;
    let uv = (vec2f(vec2i(x, y)) + 0.5) / vec2f(size) - 0.5;
    let w = exp(-dot(uv, uv) * 5.0);
    sum += log2(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.0005)) * w;
    weights += w;
  } }
  let average = sum / weights;
  // Dark places stay darker and bright ones brighter than the middle.
  let goal = clamp(-2.25 - average * 0.74, -4.5, 3.6) + frame.exposure;
  let before = exposure[0];
  let rate = select(1.3, 3.2, goal < before);
  exposure[0] = select(mix(before, goal, 1.0 - exp(-frame.elapsed * rate)), goal, frame.fresh > 0.5);
}
`

/** Shutter, lens and film. */
export const FINISH = /* wgsl */ `
${FRAME}
${SCREEN}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var motion: texture_2d<f32>;
@group(0) @binding(4) var smooth_: sampler;
@group(0) @binding(5) var<storage, read> exposure: array<f32>;

fn dither(at: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(floor(at) + 5.588238 * (frame.count % 64.0), vec2f(0.06711056, 0.00583715))));
}

/** ACES as fitted by Stephen Hill, which keeps bright colours from turning into neon. */
fn film(color: vec3f) -> vec3f {
  let into = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let back = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let v = into * color;
  return clamp(back * ((v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)), vec3f(0.0), vec3f(1.0));
}
fn encode(c: vec3f) -> vec3f {
  return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308));
}

@fragment fn main(in: Corner) -> @location(0) vec4f {
  let size = vec2f(frame.width, frame.height);
  let out = vec2f(frame.outWidth, frame.outHeight);
  let own = textureLoad(motion, clamp(vec2i(in.uv * size), vec2i(0), vec2i(size) - 1), 0);
  let noise = dither(in.position.xy);

  // Motion blur, except for the glider, which the camera follows.
  var along = own.xy * frame.blur * (1.0 - own.w);
  along *= min(1.0, 0.09 / max(length(along), 1e-6));
  var sum = textureSampleLevel(picture, smooth_, in.uv, 0.0).rgb;
  var weights = 1.0;
  if (length(along * out) > 1.5) {
    for (var i = 0; i < 9; i++) {
      let uv = in.uv + along * ((f32(i) + noise) / 9.0 - 0.5);
      if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { continue; }
      let there = textureLoad(motion, vec2i(uv * size), 0);
      let w = 1.0 - there.w;
      sum += textureSampleLevel(picture, smooth_, uv, 0.0).rgb * w;
      weights += w;
    }
  }
  var color = sum / weights;

  let edge = in.uv - 0.5;
  // Speed and shocks pull the colours apart towards the corners.
  let split = edge * dot(edge, edge) * (0.004 + 0.012 * frame.speed + 0.03 * frame.flash);
  if (own.w < 0.5) {
    color.r = mix(color.r, textureSampleLevel(picture, smooth_, in.uv + split, 0.0).r, 0.6 / sqrt(weights));
    color.b = mix(color.b, textureSampleLevel(picture, smooth_, in.uv - split, 0.0).b, 0.6 / sqrt(weights));
  }
  // Bring back the crispness upscaling costs.
  if (weights < 2.0) {
    let px = 1.0 / out;
    let around = (textureSampleLevel(picture, smooth_, in.uv + vec2f(px.x, 0.0), 0.0).rgb + textureSampleLevel(picture, smooth_, in.uv - vec2f(px.x, 0.0), 0.0).rgb
      + textureSampleLevel(picture, smooth_, in.uv + vec2f(0.0, px.y), 0.0).rgb + textureSampleLevel(picture, smooth_, in.uv - vec2f(0.0, px.y), 0.0).rgb) * 0.25;
    color = max(color + clamp(color - around, -color * 0.35, color * 0.35 + 0.02) * 0.55, vec3f(0.0));
  }

  let glow = textureSampleLevel(bloom, smooth_, in.uv, 0.0).rgb;
  color = mix(color, glow, 0.075 + 0.05 * frame.flash);
  color *= exp2(exposure[0]) * (1.0 + frame.flash * 0.35);
  // A crash whites out for an instant; a near miss is too weak to.
  color += vec3f(1.0, 0.82, 0.60) * pow(frame.flash, 4.0) * 1.6;
  let aspect = vec2f(frame.aspect, 1.0) / max(frame.aspect, 1.0) * 1.3;
  color *= 1.0 - smoothstep(0.25, 1.05, length(edge * aspect * 1.35)) * (0.42 + 0.2 * frame.speed);

  var shown = film(color);
  if (frame.hdr > 0.5) {
    // What film would clip keeps climbing on a screen that can show it.
    let over = max(color - 1.1, vec3f(0.0));
    shown += over / (1.0 + over * 0.22) * 0.55;
  }
  // A cool lean in the shadows, a warm one in the light.
  let luma = dot(shown, vec3f(0.2126, 0.7152, 0.0722));
  shown *= mix(vec3f(0.95, 0.99, 1.07), vec3f(1.025, 1.0, 0.965), smoothstep(0.0, 0.55, luma));
  shown = mix(vec3f(luma), shown, 1.10);
  shown = max(shown, vec3f(0.0)) * frame.fade;
  let grain = (dither(in.position.yx + 31.0) - 0.5) * mix(0.022, 0.006, smoothstep(0.0, 0.6, luma));
  return vec4f(encode(shown) + grain + (noise - 0.5) / 255.0, 1.0);
}
`
