/** A sailplane in its own space: x right, y up, z forward. Its wings span what flight.ts collides. */
export const GLIDER = /* wgsl */ `
const WING = 1.0; const HULL = 2.0; const GLASS = 3.0; const TAIL = 4.0;

fn hullRadius(z: f32) -> f32 {
  let nose = sqrt(clamp(1.0 - pow(max(z - 0.45, 0.0) / 1.2, 2.0), 0.0, 1.0));
  let boom = mix(0.055, 0.25, smoothstep(-1.15, 0.45, z));
  let end = sqrt(clamp((z + 2.34) * 3.0, 0.0, 1.0));
  return boom * nose * end;
}

/** Bends space instead of the wings, so they flex up under load. */
fn unbend(q: vec3f) -> vec3f {
  let x = abs(q.x);
  return vec3f(q.x, q.y - x * x * (0.022 + frame.flex * 0.045) - x * 0.03, q.z);
}

fn craft(at: vec3f) -> vec2f {
  let q = unbend(at);
  let x = abs(q.x);
  // Wings: an elliptical taper, thin, with a rounded nose and ailerons that move.
  let out = clamp(x / 3.2, 0.0, 1.0);
  let chord = mix(0.50, 0.17, out * out * 0.6 + out * 0.4);
  let front = 0.34 - out * out * 0.16;
  let along = clamp((front - q.z) / chord, 0.0, 1.0);
  let thick = chord * 0.15 * (1.4845 * sqrt(along) - 0.63 * along - 1.758 * along * along + 1.4215 * along * along * along - 0.5 * along * along * along * along);
  let hinge = max(along - 0.72, 0.0) * chord;
  let aileron = hinge * frame.roll * sign(q.x) * 0.55 * smoothstep(1.75, 1.8, x) * smoothstep(3.02, 2.98, x);
  let camber = 0.035 * chord * (1.0 - (along * 2.0 - 0.8) * (along * 2.0 - 0.8));
  var wing = max(abs(q.y - 0.10 - camber - aileron) - thick - 0.003, max(q.z - front, front - chord - q.z));
  wing = max(wing, x - 3.2) * 0.72;
  // Winglets.
  let tip = vec3f(x - 3.17 - (q.y - 0.1) * 0.22, q.y - 0.26, q.z - 0.08 + (q.y - 0.1) * 0.42);
  let winglet = max(max(abs(tip.x) - 0.011, abs(tip.y) - 0.18), abs(tip.z) - 0.085 + tip.y * 0.13) * 0.85;
  wing = min(wing, winglet);

  let r = hullRadius(at.z);
  let hull = max((length(at.xy * vec2f(1.12, 0.92) - vec2f(0.0, 0.02)) - r) * 0.72, max(at.z - 1.66, -2.32 - at.z));
  let bubble = (length((at - vec3f(0.0, 0.13, 0.72)) * vec3f(1.0, 1.0, 0.36)) - 0.215) * 0.62;

  // A tall fin with the tailplane on top.
  let high = at.y - 0.04;
  let fin = max(max(abs(at.x) - 0.022 + high * 0.012, abs(at.z + 2.06 + high * 0.24) - 0.21 + high * 0.09), max(-high, high - 0.78)) * 0.9;
  let rear = max(-(at.z + 2.32), 0.0);
  let plane = vec3f(abs(at.x), at.y - 0.80 - rear * frame.pitch * 0.5, at.z + 2.27);
  let tail = max(max(abs(plane.y) - 0.016, plane.x - 0.66), abs(plane.z + plane.x * 0.05) - 0.14 + plane.x * 0.07) * 0.9;

  var near = vec2f(wing, WING);
  let body = min(hull, fin);
  if (body < near.x) { near = vec2f(body, HULL); }
  if (tail < near.x) { near = vec2f(tail, TAIL); }
  if (bubble < near.x) { near = vec2f(bubble, GLASS); }
  return near;
}

/** Distance along a ray to the glider, or something beyond everything. */
fn hitCraft(ro: vec3f, rd: vec3f) -> f32 {
  if (frame.gliderOn < 0.5) { return FAR * 2.0; }
  let away = ro - frame.glider;
  let b = dot(away, rd);
  let c = dot(away, away) - 3.6 * 3.6;
  let inside = b * b - c;
  if (inside < 0.0) { return FAR * 2.0; }
  let o = toGlider(away);
  let d = toGlider(rd);
  var t = max(-b - sqrt(inside), 0.0);
  let end = -b + sqrt(inside);
  for (var i = 0; i < 56 && t < end; i++) {
    let near = craft(o + d * t).x;
    if (near < 0.0012 + 0.0002 * t) { return t; }
    t += max(near, 0.003);
  }
  return FAR * 2.0;
}

/** The glider's shadow, from its outline seen by the sun. */
fn gliderShade(p: vec3f) -> f32 {
  if (frame.gliderOn < 0.5) { return 1.0; }
  let rise = dot(frame.sun, frame.gliderUp);
  if (abs(rise) < 0.05) { return 1.0; }
  let away = p - frame.glider;
  let t = -dot(away, frame.gliderUp) / rise;
  if (t < 0.0 || t > 160.0) { return 1.0; }
  let q = away + frame.sun * t;
  let x = abs(dot(q, frame.gliderRight));
  let z = dot(q, frame.gliderForward);
  let soft = 0.05 + t * 0.010;
  let wing = min(min(0.36 - x * 0.05 - z, z + 0.18 - x * 0.05), 3.2 - x);
  let hull = min(0.22 - x, min(1.6 - z, z + 2.3));
  return 1.0 - 0.9 * smoothstep(-soft, soft, max(wing, hull)) * exp(-t * 0.012);
}
`
