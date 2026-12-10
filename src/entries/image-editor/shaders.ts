/** WGSL for the editing pipeline (ADR-0014). Every pass draws one full-screen triangle. */

const VERTEX = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let corners = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(corners[i], 0.0, 1.0);
}
`

/** One mip level from the one above it: a bilinear tap in the middle of each 2×2 block averages it. */
export const MIP = /* wgsl */ `
${VERTEX}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src));
  return textureSampleLevel(src, samp, pos.xy * 2.0 / dims, 0.0);
}
`

/**
 * Geometry and Redaction: each target pixel looks up where it comes from in the source. Redactions
 * are tested in source space and read from a coarse mip level, so what they hide is averaged away
 * rather than merely covered.
 */
export const GEOMETRY = /* wgsl */ `
${VERTEX}
struct Geo {
  m: vec4f,     // target → source: a, b, c, d
  t: vec4f,     // e, f, source width, source height
  extra: vec4f, // mip level to read, Redaction count
}
struct Red {
  rect: vec4f,   // x0, y0, x1, y1 in source pixels
  params: vec4f, // style (0 mosaic, 1 blur), block size in source pixels
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> g: Geo;
@group(0) @binding(3) var<storage, read> reds: array<Red>;

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy;
  let s = vec2f(g.m.x * p.x + g.m.z * p.y + g.t.x, g.m.y * p.x + g.m.w * p.y + g.t.y);
  let size = g.t.zw;
  if (s.x < 0.0 || s.y < 0.0 || s.x > size.x || s.y > size.y) {
    return vec4f(0.0);
  }
  var color = textureSampleLevel(src, samp, s / size, g.extra.x);
  let count = u32(g.extra.y);
  for (var i = 0u; i < count; i++) {
    let r = reds[i];
    if (all(s >= r.rect.xy) && all(s <= r.rect.zw)) {
      let block = r.params.y;
      let level = max(g.extra.x, log2(block));
      if (r.params.x < 0.5) {
        let centre = (floor(s / block) + 0.5) * block;
        color = textureSampleLevel(src, samp, clamp(centre, vec2f(0.0), size) / size, level);
      } else {
        var sum = vec4f(0.0);
        for (var y = -2; y <= 2; y++) {
          for (var x = -2; x <= 2; x++) {
            let at = s + vec2f(f32(x), f32(y)) * block * 0.5;
            sum += textureSampleLevel(src, samp, clamp(at, vec2f(0.0), size) / size, level + 1.0);
          }
        }
        color = sum / 25.0;
      }
    }
  }
  return color;
}
`

/** One direction of a Gaussian blur. */
export const BLUR = /* wgsl */ `
${VERTEX}
struct Blur {
  dir: vec2f,
  sigma: f32,
  step: f32,
  taps: f32,
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> b: Blur;

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src));
  let n = i32(b.taps);
  var sum = vec4f(0.0);
  var total = 0.0;
  for (var i = -n; i <= n; i++) {
    let d = f32(i) * b.step;
    let w = exp(-(d * d) / (2.0 * b.sigma * b.sigma));
    sum += textureSampleLevel(src, samp, (pos.xy + b.dir * d) / dims, 0.0) * w;
    total += w;
  }
  return sum / total;
}
`

/** The Adjustments, per pixel; values arrive scaled to −1…1 (sharpen 0…1). */
export const COLOR = /* wgsl */ `
${VERTEX}
struct Color {
  a: vec4f, // exposure, contrast, highlights, shadows
  b: vec4f, // temperature, tint, saturation, vibrance
  c: vec4f, // sharpen, vignette, premultiply, blurred
}
@group(0) @binding(0) var sharp: texture_2d<f32>;
@group(0) @binding(1) var blurred: texture_2d<f32>;
@group(0) @binding(2) var<uniform> u: Color;

const LUMA = vec3f(0.2126, 0.7152, 0.0722);

fn to_linear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}

fn to_gamma(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ip = vec2i(pos.xy);
  let dims = vec2i(textureDimensions(sharp));
  let centre = textureLoad(sharp, ip, 0);
  var base = select(centre, textureLoad(blurred, ip, 0), u.c.w > 0.5);

  if (u.c.x > 0.0) {
    var around = vec3f(0.0);
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        around += textureLoad(sharp, clamp(ip + vec2i(x, y), vec2i(0), dims - 1), 0).rgb;
      }
    }
    base = vec4f(base.rgb + (centre.rgb - around / 9.0) * u.c.x * 2.5, base.a);
  }

  // Exposure and white balance act on light, so in linear terms.
  var lin = to_linear(clamp(base.rgb, vec3f(0.0), vec3f(1.0)));
  lin *= exp2(u.a.x * 2.0);
  lin *= vec3f(1.0 + 0.25 * u.b.x, 1.0 - 0.2 * u.b.y, 1.0 - 0.25 * u.b.x);
  var rgb = to_gamma(clamp(lin, vec3f(0.0), vec3f(1.0)));

  let luma = dot(rgb, LUMA);
  let shadows = 1.0 - smoothstep(0.0, 0.5, luma);
  let highlights = smoothstep(0.5, 1.0, luma);
  rgb += (u.a.w * shadows + u.a.z * highlights) * 0.25;

  let contrast = 1.0 + u.a.y * select(0.5, 1.0, u.a.y > 0.0);
  rgb = clamp((rgb - 0.5) * contrast + 0.5, vec3f(0.0), vec3f(1.0));

  let grey = dot(rgb, LUMA);
  let chroma = max(rgb.r, max(rgb.g, rgb.b)) - min(rgb.r, min(rgb.g, rgb.b));
  let amount = (1.0 + u.b.z) * (1.0 + u.b.w * (1.0 - chroma));
  rgb = mix(vec3f(grey), rgb, amount);

  let uv = pos.xy / vec2f(dims) - 0.5;
  let edge = smoothstep(0.35, 1.0, length(uv) * 1.414);
  if (u.c.y < 0.0) {
    rgb *= 1.0 + u.c.y * edge * 0.9;
  } else {
    rgb = mix(rgb, vec3f(1.0), u.c.y * edge * 0.7);
  }

  rgb = clamp(rgb, vec3f(0.0), vec3f(1.0));
  let alpha = base.a;
  return select(vec4f(rgb, alpha), vec4f(rgb * alpha, alpha), u.c.z > 0.5);
}
`
