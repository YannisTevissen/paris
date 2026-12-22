// The built city: where a ride ends, where cars stand, and what blocks the way.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./three.mjs";
const THREE = await load("vendor/three.module.js");
const { buildCity } = await load("city.js");
const { groundHeight, carriageway, inPool } = await load("terrain.js");
const { stations } = await load("district.js");
const { bays } = await load("carlanes.js");
const { zebraDistance } = await load("lanes.js");
const { obstacles } = buildCity(new THREE.Scene(), { vista: false });

// How far a disc centred on (x, z) is from an obstacle's outline.
const gap = (o, x, z) => {
  if (o.ax === undefined) return Math.hypot(x - o.x, z - o.z) - (o.radius ?? Math.min(o.w, o.d) / 2);
  const u = o.bx - o.ax,
    v = o.bz - o.az,
    t = Math.max(0, Math.min(1, ((x - o.ax) * u + (z - o.az) * v) / (u * u + v * v || 1)));
  return Math.hypot(x - o.ax - u * t, z - o.az - v * t) - o.radius;
};
const CELL = 0.5,
  CHAIR = 0.36,
  X0 = -250,
  Z0 = -250,
  W = 1000,
  H = 1180;
const shut = new Uint8Array(W * H);
for (const o of obstacles) {
  const r = (o.radius ?? 0.3) + CHAIR,
    [x0, x1, z0, z1] = o.ax === undefined ? [o.x, o.x, o.z, o.z] : [Math.min(o.ax, o.bx), Math.max(o.ax, o.bx), Math.min(o.az, o.bz), Math.max(o.az, o.bz)];
  for (let j = Math.max(0, Math.floor((z0 - r - Z0) / CELL)); j <= Math.min(H - 1, (z1 + r - Z0) / CELL); j++)
    for (let i = Math.max(0, Math.floor((x0 - r - X0) / CELL)); i <= Math.min(W - 1, (x1 + r - X0) / CELL); i++) {
      const x = X0 + i * CELL,
        z = Z0 + j * CELL;
      // Anything lower than a bench can be hopped.
      if (o.h - groundHeight(x, z) > 0.75 && gap(o, x, z) < CHAIR) shut[j * W + i] = 1;
    }
}
const at = (x, z) => Math.round((z - Z0) / CELL) * W + Math.round((x - X0) / CELL);

test("every avenue and garden path ends at something, and the rest is all connected", () => {
  const seen = new Uint8Array(W * H),
    todo = [at(0, 26)];
  seen[todo[0]] = 1;
  let out = null;
  while (todo.length) {
    const k = todo.pop(),
      i = k % W,
      j = (k - i) / W;
    const x = X0 + i * CELL,
      z = Z0 + j * CELL;
    if (Math.abs(x) > 230 || z > 312 || z < -234) {
      out = [x, z];
      break;
    }
    for (const n of [k + 1, k - 1, k + W, k - W]) if (!seen[n] && !shut[n]) (seen[n] = 1), todo.push(n);
  }
  assert.equal(out, null, `you can leave the map near ${out}`);
  for (const [x, z] of [[0, -100], [-60, -120], [70, 110], [-70, 100], [4, 215], [0, 140], ...stations.map((s) => s.exit)])
    assert(seen[at(x, z)], `nobody can reach ${x.toFixed(0)}, ${z.toFixed(0)}`);
});
test("you never start or leave the métro inside something", () => {
  for (const [x, z] of [[0, 26], ...stations.map((s) => s.exit)]) {
    const near = obstacles.filter((o) => o.h - groundHeight(x, z) > 0.2 && gap(o, x, z) < 0.45);
    assert.deepEqual(near.map((o) => o.label), [], `${x}, ${z}`);
    assert(!inPool(x, z));
  }
});
test("cars are parked on the road, apart from each other and clear of the crossings", () => {
  let k = 11;
  const rand = () => (k = (k * 16807) % 2147483647) / 2147483647,
    sizes = [{ L: 4.06, W: 1.75 }, { L: 4.68, W: 1.86 }, { L: 4.42, W: 1.8 }, { L: 5.4, W: 1.95 }],
    cars = bays(rand, () => sizes[Math.floor(rand() * 4)]);
  assert(cars.length > 140);
  for (const c of cars) {
    assert(carriageway(c.x, c.z));
    assert(zebraDistance(c.x, c.z) - c.L / 2 > 1.5, "a car stands on a crossing");
  }
  for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) assert(Math.hypot(cars[i].x - cars[j].x, cars[i].z - cars[j].z) > 3.8);
});
