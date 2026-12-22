import { avenues, at, crossings } from "./avenues.js";
import { carriageway } from "./terrain.js";
// What runs where across each avenue. Everything is measured from the kerbs
// found in the terrain, so lines, bays and separators follow every bend.
//   kerb "r" / "l" : right or left kerb, walking away from the square
//   heading 1 / -1 : traffic leaves or approaches the square
export const lanes = [
  { a: "wilson", seed: 10, from: 32, to: 152, r: { bays: 1 }, bus: { kerb: "r", off: 3.7, heading: 1 }, line: 6.0 },
  { a: "wilson", seed: -9, from: 32, to: 152, l: { cycle: 1.75, heading: -1 }, dash: 5.5, heading: -1 },
  { a: "kleber", seed: 3, from: 20, to: 146, r: { bays: 1 }, l: { cycle: 2.7, twoWay: 1 }, line: 5.4 },
  { a: "poincare", seed: 0, from: 16, to: 106, r: { bays: 1 }, l: { bays: 1 }, dash: 5.3 },
  { a: "eylau", seed: 0, from: 13, to: 90, r: { bays: 1 }, l: { bays: 1 }, line: 6.4 },
  { a: "mandel", seed: 8, from: 22, to: 124, r: { bays: 1 }, bus: { kerb: "r", off: 3.7, heading: 1 }, line: 5.6 },
  { a: "mandel", seed: -10, from: 22, to: 124, l: { bays: 1 }, dash: 5.4, heading: -1 },
  { a: "doumer", seed: -4, from: 8, to: 62, l: { bays: 1 }, line: 6.6 },
  { a: "tour", seed: -3, from: 31, to: 50, dash: 3.6 },
  { a: "franklin", seed: 0, from: 6, to: 48, r: { bays: 1 }, line: 5.2 },
  { a: "chaillot", seed: 0, from: 6, to: 46, l: { bays: 1 } },
];
function kerb(a, t, s, dir) {
  const road = (v) => carriageway(...at(a, s, v));
  if (!road(t)) return NaN;
  let v = t;
  while (road(v) && Math.abs(v - t) < 16) v += dir * 0.25;
  let lo = v - dir * 0.25,
    hi = v;
  for (let i = 0; i < 6; i++) {
    const m = (lo + hi) / 2;
    if (road(m)) lo = m;
    else hi = m;
  }
  return lo;
}
const known = new Map();
// Kerb positions [left, right] of a carriageway at distance s.
export function between(lane, s) {
  const key = lane.a + lane.seed + ":" + s.toFixed(2);
  if (!known.has(key)) known.set(key, [-1, 1].map((d) => kerb(avenues[lane.a], lane.seed, s, d)));
  return known.get(key);
}
// Side streets and widenings, where a kerb jumps away, carry no marking.
export function straight(lane, s, side) {
  const i = side === "l" ? 0 : 1,
    here = between(lane, s)[i];
  return [-2.5, 2.5].every((d) => Math.abs(between(lane, s + d)[i] - here) < 0.32);
}
export const spot = (lane, s, side, off) => {
  const [l, r] = between(lane, s);
  return at(avenues[lane.a], s, side === "l" ? l + off : r - off);
};
// Clear of the zebra crossings, with the five metres the law asks for.
const zebras = crossings.map(([x, z]) => [x, z]);
export const clearOfZebra = (x, z, r = 5) =>
  zebras.every(([u, v]) => Math.hypot(x - u, z - v) > r + 10) || zebraDistance(x, z) > r;
export function zebraDistance(x, z) {
  let d = 99;
  for (const [u, v, a] of crossings) {
    const p = (x - u) * Math.cos(a) + (z - v) * Math.sin(a),
      q = -(x - u) * Math.sin(a) + (z - v) * Math.cos(a);
    if (Math.abs(q) < 17) d = Math.min(d, Math.abs(p));
  }
  return d;
}
// Parking bays: centre, heading of the kerb and the side it is on.
const BAY = 5.3;
export const bays = [];
for (const lane of lanes)
  for (const side of ["l", "r"]) {
    if (!lane[side]?.bays) continue;
    let run = 0;
    for (let s = lane.from; s + BAY < lane.to; s += BAY) {
      const m = s + BAY / 2,
        [x, z] = spot(lane, m, side, 1.02);
      const ok =
        clearOfZebra(x, z, 5 + BAY / 2) && [s, m, s + BAY].every((v) => straight(lane, v, side));
      run = ok ? run + 1 : 0;
      if (!ok) continue;
      const [ax, az] = spot(lane, s, side, 1.02),
        [bx, bz] = spot(lane, s + BAY, side, 1.02);
      bays.push({ lane, side, s, x, z, heading: Math.atan2(bx - ax, bz - az), first: run === 1 });
    }
  }
