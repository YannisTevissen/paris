import { baseHeight, grade } from "./terrain.js";
// The lie of the land beyond the square, in the game's own metres (y = 0 is the parvis, 61 m
// above the sea): the Chaillot hill runs down to the quays, the left bank is flat.
// The rectangle that is modelled in full; everything here starts at its edge.
export const NEAR = { x: 245, north: 325, south: -262 };
export const WATER = -32.6;
export const QUAY = { north: -25.1, south: -26.8 };
export const TOWER_Z = -620.22;

const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Midstream, bridge by bridge from the Pont Neuf down to Mirabeau and beyond.
const BRIDGES = [[-2250, -3208], [-1663, -1583], [-1404, -1224], [-1231, -1072], [-737, -574], [-454, -417], [0, -370], [552, -446], [1387, -465], [1894, -507], [3000, -750]];
export const course = [];
for (let i = 0; i < BRIDGES.length - 1; i++) {
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => BRIDGES[clamp(i + k, 0, BRIDGES.length - 1)]),
    n = Math.max(4, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 32));
  for (let k = 0; k < n; k++) {
    const t = k / n;
    course.push([0, 1].map((q) => b[q] + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + t * (3 * (b[q] - c[q]) + d[q] - a[q])))));
  }
}
course.push(BRIDGES[BRIDGES.length - 1]);
// Distance to midstream, positive on the Trocadéro side.
export function river(x, z) {
  let best = 1e12,
    side = 1;
  for (let i = 1; i < course.length; i++) {
    const [ax, az] = course[i - 1],
      dx = course[i][0] - ax,
      dz = course[i][1] - az,
      t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1),
      ox = x - ax - dx * t,
      oz = z - az - dz * t,
      d = ox * ox + oz * oz;
    if (d < best) {
      best = d;
      side = dx * oz - dz * ox < 0 ? -1 : 1;
    }
  }
  return side * Math.sqrt(best);
}
// How far a point lies outside the modelled rectangle.
export const outside = (x, z) => Math.hypot(x - clamp(x, -NEAR.x, NEAR.x), z - clamp(z, NEAR.south, NEAR.north));
export function land(x, z) {
  const d = river(x, z),
    hill = d > 0 ? mix(QUAY.north, -4 + 2.4 * Math.sin(x * 0.004) * Math.cos(z * 0.005), smooth(108, 480, d)) : QUAY.south + 0.1 + 20 * smooth(1300, 3600, -d),
    e = outside(x, z);
  if (e > 150) return hill;
  const nx = clamp(x, -NEAR.x, NEAR.x),
    nz = clamp(z, NEAR.south, NEAR.north),
    edge = (nz >= 12 ? 0 : baseHeight(nx, nz)) + grade(nx, nz);
  return mix(edge, hill, smooth(0, nz === NEAR.south && nx === x ? 20 : 150, e));
}
