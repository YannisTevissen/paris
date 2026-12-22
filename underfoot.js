import { map } from "./geodata.js";
import { carriageway } from "./terrain.js";

// What a wheel feels between the survey points of the terrain: slabs settled a
// few millimetres apart and their joints, domed setts, lumps in the gravel,
// tussocks, roots near the trunks, and the slippery paint of the crossings.
// Everything is a fixed function of the place, so a ride can be repeated.
const SLAB = [2.52, 1.26]; // The same laying pattern as the pavement shader.
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const dice = (x, z) => {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(z, 0x05491333);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5;
};
function lumps(x, z) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = smooth(x - i),
    v = smooth(z - j),
    a = dice(i, j) * (1 - u) + dice(i + 1, j) * u,
    b = dice(i, j + 1) * (1 - u) + dice(i + 1, j + 1) * u;
  return a * (1 - v) + b * v;
}

function slabs(x, z) {
  const row = Math.floor(z / SLAB[1]),
    along = x / SLAB[0] + (row & 1) * 0.5,
    col = Math.floor(along),
    u = (along - col - 0.5) * SLAB[0],
    v = z - (row + 0.5) * SLAB[1];
  // A tyre bridges most of a joint and dips a millimetre or two into it.
  const edge = Math.min(SLAB[0] / 2 - Math.abs(u), SLAB[1] / 2 - Math.abs(v));
  return dice(col, row) * 0.005 + (u * dice(col + 71, row) + v * dice(col, row + 71)) * 0.004 - 0.0022 * (1 - smooth(edge / 0.035));
}
const setts = (x, z) => 0.0034 * Math.sin(x * 41 + z * 12) * Math.sin(z * 47 - x * 9) + lumps(x * 1.7, z * 1.7) * 0.011;
const stones = (x, z) => lumps(x * 9, z * 9) * 0.009 + lumps(x * 2.1, z * 2.1) * 0.013;
const tussocks = (x, z) => lumps(x * 3.4, z * 3.4) * 0.017 + lumps(x * 1.1, z * 1.1) * 0.026;

// Roots break the surface within a couple of metres of the park's trees.
const grove = new Map();
const plot = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
for (const [x, z] of map.trees)
  if (z < -50)
    for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      const k = plot(x + a, z + b);
      if (!grove.has(k)) grove.set(k, new Set());
      grove.get(k).add([x, z]);
    }
function roots(x, z) {
  let h = 0;
  for (const [a, b] of grove.get(plot(x, z)) ?? []) {
    const d = Math.hypot(x - a, z - b);
    if (d > 1.9 || d < 0.2) continue;
    const ridge = Math.cos(5 * Math.atan2(z - b, x - a) + a * 7 + 0.9 * d);
    h = Math.max(h, 0.04 * smooth((ridge - 0.55) / 0.45) * smooth((1.9 - d) / 1.3));
  }
  return h;
}

// How a nosing at this spot has worn, from -1 to 1. Two centuries of feet have
// rounded some hand's breadths of it and left others sharp.
export const wear = (x, z, top) => 2 * lumps((x + z) * 2.6 + top * 97, (x - z) * 0.9 + top * 53);

// Height of the small relief under a tyre, in metres.
export function bumps(ground, x, z) {
  switch (ground.kind) {
    case "stone":
      return slabs(x, z);
    case "road":
      return setts(x, z);
    case "gravel":
      return stones(x, z) + roots(x, z);
    case "grass":
      return tussocks(x, z) + roots(x, z);
    case "water":
    case "ledge":
      return 0;
    default:
      return ground.rough * setts(x, z);
  }
}

// Zebra crossings: centre and direction of travel across the stripes.
const CROSSINGS = [[-30, 95, 0], [29, 95, 0], [0, 185, 0], [-54, 133, Math.PI / 2], [54, 135, Math.PI / 2], [-68, 159, 0.28], [-50, 191, 0.93], [44, 192, -0.93]];
export function painted(x, z) {
  for (const [a, b, turn] of CROSSINGS) {
    const dx = x - a,
      dz = z - b;
    if (dx * dx + dz * dz > 320) continue;
    const c = Math.cos(turn),
      s = Math.sin(turn),
      d = dz * c - dx * s;
    if (Math.abs(dx * c + dz * s) < 1.95 && Math.abs(d - Math.round(d)) < 0.255 && carriageway(x, z)) return true;
  }
  return false;
}
