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
export function groundHeight(x, z) {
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
groundHeight.smooth = (x, z) => Math.abs(x) > 72 && z < 12 && z > -50;
