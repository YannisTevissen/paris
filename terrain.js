import { levels } from "./levels.js";
import { map } from "./geodata.js";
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
export function inPool(x, z) {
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
export function baseHeight(x, z) {
  if (z >= 12) return carriageway(x, z) ? -0.13 : 0;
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
  for (let i = 0; i < width; i++) heights[j * width + i] = contour(i * pitch - 256, j * pitch - 352);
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
  return baseHeight(x, z) + grade(x, z);
}
groundHeight.smooth = (x, z) => z <= -50 || (Math.abs(x) > 72 && z < 12);
