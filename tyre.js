import { painted } from "./underfoot.js";

// Rubber on the ground. Each tyre answers for itself: the carcass winds up over
// a short length of rolling, holds hardest at a certain slip, then lets go and
// slides. Pulling and cornering share one friction ellipse, so power, brakes
// and steering all take from the same grip.
// Metres and seconds; forces are newtons per kilo of chair. `along` is the way
// the wheel points, `across` is to its left.
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const mix = (a, b, t) => a + (b - a) * t;

// along, across: slip at which the tyre holds hardest. keep: share of the grip
// left in a full slide. bite: grip against bare stone. plough: loose ground
// pushed aside by a tyre that moves sideways, as a share of its load.
const FEEL = {
  stone: { along: 0.1, across: 0.15, keep: 0.8, bite: 1, plough: 0 },
  road: { along: 0.12, across: 0.17, keep: 0.82, bite: 1, plough: 0 },
  ledge: { along: 0.1, across: 0.15, keep: 0.8, bite: 1, plough: 0 },
  gravel: { along: 0.3, across: 0.36, keep: 0.97, bite: 0.7, plough: 0.2 },
  grass: { along: 0.2, across: 0.26, keep: 0.76, bite: 0.76, plough: 0.12 },
  water: { along: 0.1, across: 0.14, keep: 0.64, bite: 1, plough: 0 },
};
const DRY = { kind: "stone", grip: 1, rolling: 0, wet: 0, rough: 0, loose: 0 };
const WIND = 0.11; // Rolling distance over which the carcass winds up.
const MOST = 2.6; // Slip never counts for more than this.

// Settle what a tyre stands on for this step: feel, friction and drag.
export function lay(w, ground = DRY, speed, friction, rated) {
  const feel = FEEL[ground.kind] ?? (ground.loose > 0.5 ? FEEL.gravel : FEEL.stone),
    wet = ground.wet ?? 0;
  w.ground = ground;
  w.feel = feel;
  w.rated = rated;
  // Standing water lifts a fast tyre; paint is nearly as smooth as glass when wet.
  let mu = friction * ground.grip * feel.bite * (1 - 0.14 * wet * smooth((speed - 6) / 14));
  if (ground.kind === "road" && painted(w.px, w.pz)) mu *= 0.92 - 0.3 * wet;
  w.mu = mu;
  w.keep = feel.keep * (1 - 0.12 * wet);
  w.drag = ground.rolling + 0.0025 * wet * speed * speed;
}

// Force for a given wind-up (ux, uy), written to `out` together with the ratio
// of force to wind-up, which the solver below needs.
const out = { x: 0, y: 0, kx: 0, ky: 0, rho: 0 };
function answer(w, ux, uy, N) {
  const { along, across } = w.feel,
    a = ux / (WIND * along),
    b = uy / (WIND * across),
    rho = Math.hypot(a, b);
  const hump = (2 * rho) / (1 + rho * rho),
    f = rho < 1 ? hump : w.keep + (1 - w.keep) * hump;
  // Gripping, the stiffer direction wins. Sliding, the force simply opposes the slide.
  const t = smooth((rho - 1) / 2),
    p = mix(1, along * 8, t),
    q = mix(1, across * 8, t),
    size = Math.hypot(a * p, b * q),
    // Pressed harder, rubber holds a little less for each newton.
    k = w.mu * w.grab * N * (1.07 - 0.07 * Math.min(4, N / w.rated)) * (size > 1e-6 ? f / size : 2);
  out.kx = (k * p) / (WIND * along);
  out.ky = (k * q) / (WIND * across);
  out.x = out.kx * ux;
  out.y = out.ky * uy;
  out.rho = rho;
  return out;
}

// One substep of a driven tyre. (vt, vl) is how the ground contact travels,
// `pull` the motor's force at the rim, `inertia` the wheel's share of the
// chair's mass. The rim speed is solved together with the force it causes, or
// so light a wheel would ring. `most` caps the slide the motor may cause, and
// `parked` holds the rim still.
export function drivenTyre(w, vt, vl, N, pull, inertia, most, parked, h) {
  const slide = Math.hypot(w.rim - vt, vl),
    fade = (Math.abs(vt) + slide / MOST) / WIND,
    d = Math.exp(-fade * h),
    g = fade > 1e-4 ? (1 - d) / fade : h;
  const uy = d * w.uy - g * vl;
  let rim = w.rim,
    ux = w.ux;
  for (let i = 0; i < 3 && !parked; i++) {
    ux = d * w.ux + g * (rim - vt);
    const { kx } = answer(w, ux, uy, N);
    rim = (w.rim + (h / inertia) * (pull - kx * (d * w.ux - g * vt))) / (1 + (h / inertia) * kx * g);
    rim = Math.max(vt - most, Math.min(vt + most, rim));
  }
  if (parked) rim = 0;
  ux = d * w.ux + g * (rim - vt);
  answer(w, ux, uy, N);
  w.rim = rim;
  w.ux = ux;
  w.uy = uy;
  finish(w, vt, vl, N);
  // Locked, the carcass must not rock the chair to and fro.
  if (parked) w.fx -= 0.7 * N * vt;
}
function finish(w, vt, vl, N) {
  w.rho = out.rho;
  w.slipLong = w.rim - vt;
  w.slipLat = vl;
  // At a crawl the carcass is a bare spring; its own hysteresis calms it.
  const calm = 0.7 * N * (1 - smooth(Math.abs(vt) / 1.5)),
    room = w.mu * w.grab * N,
    push = w.feel.plough * N * (1 + w.ground.loose);
  w.fx = out.x;
  w.fy = Math.max(-room, Math.min(room, out.y - calm * vl)) - push * (vl / (1.2 + Math.abs(vl)));
  w.work = Math.abs(w.fx * w.slipLong) + Math.abs(w.fy * vl);
}

// One substep of a caster. Its wheel stands a little behind the pivot, so the
// ground swings it into line; while it has to turn round it scrubs and holds
// the chair back. (vt, vl) is the travel of the pivot in the chair's own frame.
const TRAIL = 0.04;
const SWIVEL = 3.6e-5; // Moment of inertia about the pivot.
export function casterTyre(w, vt, vl, turning, N, nudge, h) {
  const c = Math.cos(w.turn),
    s = Math.sin(w.turn),
    ahead = vl * s + vt * c,
    aside = vl * c - vt * s;
  const slide = Math.abs(aside),
    wind = 0.45 * WIND,
    fade = (Math.abs(ahead) + slide / MOST) / wind,
    d = Math.exp(-fade * h),
    g = fade > 1e-4 ? (1 - d) / fade : h;
  const free = d * w.uy - g * (aside - turning * TRAIL);
  // The tyre's own wind-up is shorter, hence the factor on its stiffness.
  const { ky } = answer(w, 0, free / 0.45, N),
    k = ky / 0.45,
    damp = 5e-5 + 4e-4 * N + 1.5e-5 * Math.abs(ahead);
  // Swing rate, solved together with the side force it relieves.
  let rate = (w.swing - (h / SWIVEL) * (TRAIL * k * free - nudge)) / (1 + (h / SWIVEL) * (TRAIL * TRAIL * k * g + damp));
  const stick = Math.min(Math.abs(rate), (h / SWIVEL) * 0.0007 * N);
  rate -= Math.sign(rate) * stick;
  w.swing = Math.max(-60, Math.min(60, rate));
  w.uy = free + g * w.swing * TRAIL;
  w.ux = 0;
  answer(w, 0, w.uy / 0.45, N);
  w.turn += w.swing * h;
  if (Math.abs(w.turn) > Math.PI) w.turn -= Math.sign(w.turn) * 2 * Math.PI;
  w.rim = ahead;
  finish(w, ahead, aside - (turning + w.swing) * TRAIL, N);
  w.slipLong = 0;
  w.work = Math.abs(w.fy * w.slipLat);
  // Back to the chair's frame: force along and across, drag included.
  const drag = (0.012 * N + (N / 9.81) * w.drag) * Math.max(-1, Math.min(1, ahead * 4));
  w.fx = w.fy * -s - drag * c;
  w.fy = w.fy * c - drag * s;
}
