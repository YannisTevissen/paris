import { levels } from "./levels.js";
import { map } from "./geodata.js";
import { BRIDGE, brookAt, sculptGround, turfLift } from "./park-plan.js";
import { crossings, cut } from "./avenues.js";
// Metres, facing the tower along -Z. A 2 m scanline index keeps even the
// narrow medians in the same vector outline used by the renderer.
const rows = new Map();
for (const region of map.roads)
  for (const path of region)
    path.forEach(([x, z], i) => {
      const [u, v] = path[(i + 1) % path.length];
      if (v === z) return;
      for (let k = Math.floor(Math.min(z, v) / 2); k <= Math.floor(Math.max(z, v) / 2); k++) {
        if (!rows.has(k)) rows.set(k, []);
        rows.get(k).push({ x, z, v, dx: (u - x) / (v - z) });
      }
    });
export function carriageway(x, z) {
  let inside = false;
  const row = rows.get(Math.floor(z / 2));
  if (row) for (const e of row) if (e.z > z !== e.v > z && x < e.x + e.dx * (z - e.z)) inside = !inside;
  return inside;
}
// Dropped kerbs. Where a zebra meets the pavement the kerb stone sinks almost
// to the gutter and the pavement slopes down to it: 1.2 m long, 3.8 m wide.
const DROP = 0.115;
export const ramps = [];
const rampCells = new Map();
const rampKey = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
function rampAt(x, z, nx, nz) {
  // Fit the local line of the kerb, which need not be square to the crossing.
  const kerb = (u) => {
    let v = 2.2;
    const probe = () => carriageway(x + nz * u + nx * v, z - nx * u + nz * v);
    while (v > -2.2 && !probe()) v -= 0.02;
    return v;
  };
  const a = kerb(-1.5),
    b = kerb(1.5),
    skew = Math.atan2(b - a, 3),
    c = Math.cos(skew),
    s = Math.sin(skew),
    m = (a + b) / 2;
  if (Math.abs(a) > 2 || Math.abs(b) > 2) return;
  const tx = nz * c + nx * s,
    tz = -nx * c + nz * s;
  const r = { x: x + nx * m, z: z + nz * m, tx, tz, nx: -tz, nz: tx };
  ramps.push(r);
  const seen = new Set();
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) seen.add(rampKey(r.x + i, r.z + j));
  for (const k of seen) rampCells.set(k, [...(rampCells.get(k) ?? []), r]);
}
for (const [x, z, a] of crossings) {
  const dx = -Math.sin(a),
    dz = Math.cos(a);
  let on = carriageway(x - 17 * dx, z - 17 * dz);
  for (let d = -17; d <= 17; d += 0.05) {
    const next = carriageway(x + d * dx, z + d * dz);
    if (next !== on) rampAt(x + d * dx, z + d * dz, next ? -dx : dx, next ? -dz : dz);
    on = next;
  }
}
export const rampFall = (u, v) =>
  DROP *
  Math.max(0, Math.min(1, (2.4 - Math.abs(u)) / 0.5)) *
  Math.max(0, Math.min(1, (1.35 - v) / 1.2));
export function dropped(x, z) {
  const near = rampCells.get(rampKey(x, z));
  let fall = 0;
  if (near)
    for (const r of near) {
      const u = (x - r.x) * r.tx + (z - r.z) * r.tz,
        v = (x - r.x) * r.nx + (z - r.z) * r.nz;
      if (v > -0.8) fall = Math.max(fall, rampFall(u, v));
    }
  return fall;
}
export function inPool(x, z) {
  if (x > 88 && brookAt(x, z) < 0) return Math.hypot(x - BRIDGE.x, z - BRIDGE.z) > 2.6;
  if (z > -96 || z < -219 || Math.abs(x) > 31) return false;
  let on = false;
  const p = map.basin;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [u, v] = p[i],
      [a, b] = p[j];
    if (v > z !== b > z && x < ((a - u) * (z - v)) / (b - v) + u) on = !on;
  }
  return on;
}
// Each flight is defined once. The middle terrace stops above the gardens,
// while the two longer lateral flights flank the retaining wall.
export const flights = [
  [12, 9.8, 5, 0.67],
  [-0.6, -2.6, 4, 0.58],
  [-20.6, -35.35, 38, 5.65],
  [-36.5, -50, 41, 6.1],
];
export const gardenY = -13;
export const steps = [];
let y = 0;
for (const [start, end, n, drop] of flights) {
  for (let i = 0; i < n; i++) steps.push([start + ((end - start) * i) / n, (y -= drop / n)]);
}
// Six metro stairs cut into the pavement. x and z mark the middle of the top step, a and b
// point out of the stair, towards the street. 17 risers of 15 cm lead to a short landing.
export const stair = { length: 6.2, half: 1.3, tread: 0.31, rise: 0.15, count: 17 };
export const wells = [
  [-71.1, 68.3, 0],
  [-55.3, 170.2, 0.863],
  [-46.3, 180.9, 0.693],
  [15.6, 196.6, -0.12],
  [70.45, 117.5, 1.52],
  [67.7, 67.4, 0.05],
].map(([x, z, turn]) => ({ x, z, a: Math.cos(turn), b: Math.sin(turn) }));
// How far below the pavement the stair is here, or 0 beside it. margin widens the opening.
export function wellDepth(x, z, margin = 0) {
  if (z < 60 || z > 200) return 0;
  for (const w of wells) {
    const dx = x - w.x,
      dz = z - w.z,
      down = -dx * w.a - dz * w.b;
    if (down > -margin && down < stair.length + margin && Math.abs(dx * w.b - dz * w.a) < stair.half + margin)
      return stairDepth(down / stair.tread);
  }
  return 0;
}
// Tyres roll along the nosings and only feel the steps as a ripple. The foot is eased out: the
// drive wheels sit in the middle of the chair and would hang in the air over a sharp one.
function stairDepth(steps) {
  const { count, rise } = stair,
    ease = 1.9,
    mix = Math.max(0, Math.min(1, 0.5 + (count - steps) / (2 * ease))),
    line = count + (steps - count) * mix - ease * mix * (1 - mix),
    ripple = steps < count ? Math.floor(steps) + 1 - steps : 0;
  return rise * Math.max(0.1, line + 0.2 * ripple);
}
// Outlines of the stairs, to cut out of the paving and out of the roadbed under it.
export function openings(ring) {
  const { length, half } = stair;
  return wells
    .filter((w) => !ring || encloses(ring, w.x, w.z))
    .map(({ x, z, a, b }) =>
      [
        [0, -half],
        [0, half],
        [length, half],
        [length, -half],
      ].map(([u, v]) => [x - u * a + v * b, z - u * b - v * a])
    );
}
function encloses(ring, x, z) {
  let on = false;
  ring.forEach(([u, v], i) => {
    const [c, d] = ring[(i + 1) % ring.length];
    if (v > z !== d > z && x < ((c - u) * (z - v)) / (d - v) + u) on = !on;
  });
  return on;
}
export function baseHeight(x, z) {
  if (z >= 12) return -wellDepth(x, z) || (carriageway(x, z) ? -0.13 : -dropped(x, z));
  if (z <= -50) return gardenY;
  if (Math.abs(x) > 72) return ((z - 12) * 13) / 62;
  if (Math.abs(x) < 36 && z < -20.6) return z >= -35.35 ? -1.25 : gardenY;
  let h = 0;
  for (const [edge, level] of steps) {
    if (z >= edge) break;
    h = level;
  }
  return h;
}

// Catmull-Rom interpolation of the smoothed PVP spot heights. Keep the
// engineered terraces and the basin level, blending at the landscaped banks.
function cubic(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
function survey(x, z) {
  const u = Math.max(0, Math.min(20, x / 25 + 10)),
    v = Math.max(0, Math.min(22, z / 25 + 9));
  const i = Math.floor(u),
    j = Math.floor(v);
  function row(k) {
    const r = levels[Math.max(0, Math.min(22, k))];
    return cubic(r[Math.max(0, i - 1)], r[i], r[Math.min(20, i + 1)], r[Math.min(20, i + 2)], u - i);
  }
  return 0.01 * cubic(row(j - 1), row(j), row(j + 1), row(j + 2), v - j);
}
const mix = (a, b, t) => a + (b - a) * t;
function ease(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
export const poolGrade = -8.7;
function irregularity(x, z) {
  return Math.sin(0.47 * x + 0.31 * z) * Math.cos(0.68 * z - 0.17 * x) + 0.47 * Math.sin(1.09 * x + 0.61 * z);
}
function contour(x, z) {
  const side = ease(72, 130, Math.abs(x));
  const uneven = irregularity(x, z);
  if (z >= 12) {
    // The stone forecourt has a shallow drainage crown and low spots.
    // Leave the threshold, stair nosings and statue bases undisturbed.
    const apron = ease(12, 18, z) * (1 - ease(36, 44, z)) * (1 - ease(13, 20, Math.abs(x)));
    const drainage = -0.0028 * Math.abs(x) + 0.013 * (uneven - irregularity(0, 26));
    return Math.max(side, ease(44, 88, z)) * (survey(x, z) - 61 + 0.026 * uneven) + apron * drainage;
  }
  if (z > -50)
    return side * mix(survey(x, 12) - 61 + 0.026 * irregularity(x, 12), survey(x, -50) - 48, (12 - z) / 62);
  const garden = Math.max(side, ease(55, 100, -z)) * (survey(x, z) - 48 + 0.1 * uneven);
  const rim = ease(50, 94, -z);
  // One uninterrupted approach to the pool. Do not accumulate the garden
  // grade and the drop to the basin on top of one another.
  return mix(poolGrade * rim + 0.032 * uneven * (4 * rim * (1 - rim)), garden, ease(32, 86, Math.abs(x)));
}
// Render and sample the very same 2 m triangles. This prevents kerbs,
// markings and small contact shadows from drifting above steep streets.
const pitch = 2,
  width = 257,
  heights = new Float32Array(width * 353);
for (let j = 0; j < 353; j++)
  for (let i = 0; i < width; i++) {
    const x = i * pitch - 256,
      z = j * pitch - 352;
    heights[j * width + i] = sculptGround(x, z, contour(x, z), contour);
  }
// Roads are crowned: water runs from the middle of the street to the gutters.
const kerbLines = map.roads
  .flat()
  .flatMap((ring) => ring.map(([x, z], i) => [x, z, ...ring[(i + 1) % ring.length]]))
  .filter((e) => !cut(...e));
for (let j = 182; j < 353; j++)
  for (let i = 0; i < width; i++) {
    const x = i * pitch - 256,
      z = j * pitch - 352;
    if (!carriageway(x, z)) continue;
    let near = 6.5 ** 2;
    for (const [ax, az, bx, bz] of kerbLines) {
      if (Math.min(ax, bx) - x > 6.5 || x - Math.max(ax, bx) > 6.5) continue;
      if (Math.min(az, bz) - z > 6.5 || z - Math.max(az, bz) > 6.5) continue;
      const u = bx - ax,
        v = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * u + (z - az) * v) / (u * u + v * v || 1)));
      near = Math.min(near, (x - ax - u * t) ** 2 + (z - az - v * t) ** 2);
    }
    heights[j * width + i] += 0.12 * (1 - (1 - Math.sqrt(near) / 6.5) ** 2);
  }
export function grade(x, z) {
  const u = Math.min(255.99999, Math.max(0, x / pitch + 128)),
    v = Math.min(351.99999, Math.max(0, z / pitch + 176));
  const i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    k = j * width + i;
  if (a + b <= 1) return heights[k] * (1 - a - b) + heights[k + 1] * a + heights[k + width] * b;
  return heights[k + 1] * (1 - b) + heights[k + width] * (1 - a) + heights[k + width + 1] * (a + b - 1);
}
export function groundHeight(x, z) {
  return baseHeight(x, z) + grade(x, z) + turfLift(x, z);
}
groundHeight.smooth = (x, z) => z <= -50 || (Math.abs(x) > 72 && z < 12);
