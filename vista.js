import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { dice } from "./foliage.js";
import { followTrees } from "./trees.js";
import { TOWER, buildTower } from "./tower.js";
import { KIND, Mason, building, cityMaterial, frameAt, modern } from "./fabric.js";
import { NEAR, TOWER_Z, land, outside, river, smooth } from "./land.js";
import { bridge, lampPoints, quays, seine, traffic } from "./valley.js";
import { far } from "./skyline.js";
export { TOWER };
// Paris beyond the square: streets that carry on past the edge of the map, blocks of real
// buildings behind them, the river, the Champ de Mars and the tower.
const ASPHALT = [0.1, 0.1, 0.105],
  WALK = [0.27, 0.26, 0.24],
  YARD = [0.2, 0.19, 0.17],
  GRASS = [0.13, 0.17, 0.07],
  GRAVEL = [0.4, 0.34, 0.25];

// ---- What is already built on --------------------------------------------------------------
const CELL = 4,
  SPREAD = 1600,
  ROW = (SPREAD * 2) / CELL;
class Plots {
  constructor() {
    this.taken = new Uint8Array(ROW * ROW);
    this.pending = [];
    for (const [, ring] of map.buildings) this.fill(ring);
  }
  index(x, z) {
    const i = Math.floor((x + SPREAD) / CELL),
      j = Math.floor((z + SPREAD) / CELL);
    return i < 0 || j < 0 || i >= ROW || j >= ROW ? -1 : j * ROW + i;
  }
  fill(ring) {
    const xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs) + CELL; x += CELL)
      for (let z = Math.min(...zs); z < Math.max(...zs) + CELL; z += CELL) {
        let on = false;
        ring.forEach(([ax, az], i) => {
          const [bx, bz] = ring[(i + 1) % ring.length];
          if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on;
        });
        if (on) this.taken[this.index(x, z)] = 1;
      }
  }
  free(x, z) {
    if (outside(x, z) < 1 || Math.abs(river(x, z)) < 114) return false;
    if (z < TOWER_Z + 165 && z > -1600 && Math.abs(x) < (z > -700 ? 186 : 138)) return false;
    const k = this.index(x, z);
    return k < 0 || !this.taken[k];
  }
  // Takes a plot given in a front's own axes, if all of it is free. Neighbours share cells, so
  // plots taken together only shut others out once the whole row is settled.
  claim(p, u0, u1, w0, w1, force = false) {
    const cells = [],
      nu = Math.ceil((u1 - u0) / 3),
      nw = Math.ceil((w1 - w0) / 3);
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nw; j++) {
        const [x, , z] = p(u0 + 0.6 + ((u1 - u0 - 1.2) * i) / nu, 0, w0 + 0.6 + ((w1 - w0 - 1.2) * j) / nw);
        if (!force && !this.free(x, z)) return false;
        cells.push(this.index(x, z));
      }
    this.pending.push(...cells);
    return true;
  }
  settle() {
    for (const k of this.pending) if (k >= 0) this.taken[k] = 1;
    this.pending = [];
  }
}

// ---- Streets -------------------------------------------------------------------------------
// Each carries on a street that leaves the map: where, which way, half its carriageway,
// pavement width, and whether a planted walk runs down the middle.
const AVENUES = [
  { from: [-131, 324], way: [-0.586, 0.81], half: 9, walk: 7, reach: 560 },
  { from: [0, 325], way: [0, 1], half: 5.2, walk: 4, reach: 430 },
  { from: [73.5, 325], way: [0.3, 0.954], half: 3.6, walk: 3, reach: 330 },
  { from: [136, 325], way: [0.565, 0.825], half: 17, walk: 7, reach: 620, middle: 8 },
  { from: [245, 140], way: [0.995, 0.1], half: 9, walk: 7, reach: 560 },
  { from: [245, 186.5], way: [0.992, 0.12], half: 4.4, walk: 3, reach: 300 },
  { from: [245, 56], way: [0.999, 0.05], half: 4, walk: 3.4, reach: 330 },
  { from: [-245, 208.5], way: [-0.95, 0.31], half: 8.5, walk: 7, reach: 600 },
  { from: [-245, 52], way: [-0.99, -0.14], half: 9, walk: 7, reach: 560 },
  // Down both sides of the gardens to the river.
  { from: [-254.5, -20], way: [0, -1], half: 4.6, walk: 4, reach: 236, sides: [1] },
  { from: [254.5, -20], way: [0, -1], half: 4.6, walk: 4, reach: 236, sides: [-1] },
  // Along the Champ de Mars.
  { from: [-118, -712], way: [0, -1], half: 5, walk: 5, reach: 690, sides: [1] },
  { from: [118, -712], way: [0, -1], half: 5, walk: 5, reach: 690, sides: [-1] },
  // Behind the quai Branly.
  { from: [-196, -487], way: [-0.87, -0.5], half: 5, walk: 4, reach: 520, sides: [-1, 1] },
  { from: [196, -487], way: [0.99, 0.02], half: 5, walk: 4, reach: 620, sides: [-1, 1] },
];
function layStreet(m, { from, way: [dx, dz], half, walk, reach, middle = 0 }, plots, trees, lamps) {
  const p = (d, u, up = 0) => {
    const x = from[0] + dx * d - dz * u,
      z = from[1] + dz * d + dx * u;
    return [x, land(x, z) + up, z];
  };
  const full = half + walk,
    frame = frameAt(from[0], 0, from[1], dx, dz),
    rnd = dice(Math.round(from[0] * 7 + from[1] * 3 + 9000));
  plots.claim(frame, 0, reach, -full, full, true);
  plots.settle();
  const shade = [18 / (half * 2 + walk), 18 / (half * 2 + walk)],
    strip = (d0, d1, u0, u1, up, kind, colour, seed = 0) => m.quad(p(d0, u1, up), p(d0, u0, up), p(d1, u0, up), p(d1, u1, up), kind, colour, [u1, d0, u0, d1], seed, shade);
  for (let d = -1.5; d < reach; d += 13) {
    const end = Math.min(reach, d + 13);
    if (middle) for (const s of [-1, 1]) strip(d, end, ...(s < 0 ? [-half, -middle] : [middle, half]), 0.02, KIND.road, ASPHALT);
    else strip(d, end, -half, half, 0.02, KIND.road, ASPHALT, half > 7 ? half / 2 / 40 : 0);
    if (middle) strip(d, end, -middle, middle, 0.16, KIND.earth, GRAVEL);
    for (const s of [-1, 1]) strip(d, end, ...(s < 0 ? [-full - 1, -half] : [half, full + 1]), 0.16, KIND.paving, WALK);
  }
  const rowsOf = walk > 5 ? [half + 1.4] : walk >= 4 ? [half + 1.1] : [];
  if (middle) rowsOf.push(middle - 1.6);
  for (const u of rowsOf)
    for (const s of [-1, 1])
      for (let d = 5 + rnd() * 3; d < reach - 4; d += 9.4) {
        const [x, y, z] = p(d + rnd() - 0.5, s * u + (rnd() - 0.5) * 0.4);
        trees.push({ x, z, y: y + 0.1, scale: (walk > 5 ? 1.05 : 0.8) + rnd() * 0.16, species: "plane", lite: true });
      }
  for (let d = 12; d < reach; d += 27) for (const s of [-1, 1]) lamps.push(p(d + (s > 0 ? 13 : 0), s * (half + 0.8), 7.6));
  return { path: [0, 0.25, 0.5, 0.75, 1].map((t) => p(t * reach, 0)), half };
}
// Fronts along both pavements, stepping down the hill with the street.
function lineStreet(m, { from, way: [dx, dz], half, walk, reach, sides = [-1, 1] }, plots, detailAt) {
  const rnd = dice(Math.round(from[0] * 11 - from[1] * 5 + 700)),
    full = half + walk;
  for (const s of sides) {
    // Walk so that the fronts face the street: with it on the left side, against it on the right.
    const [ax, az] = s > 0 ? [-dx, -dz] : [dx, dz],
      start = s > 0 ? reach : 0;
    for (let d = 1; d < reach - 8; ) {
      const W = 13 + rnd() * 12,
        D = 11 + rnd() * 2.5,
        run = s > 0 ? start - d : d,
        x = from[0] + dx * run - dz * full * s,
        z = from[1] + dz * run + dx * full * s,
        flat = frameAt(x, 0, z, ax, az);
      if (!plots.claim(flat, 0, W, -D, 0)) {
        d += 4;
        continue;
      }
      const [mx, , mz] = flat(W / 2, 0, -2),
        y = land(mx, mz) + 0.1;
      building(m, frameAt(x, y, z, ax, az), W, D, 17.5 + rnd() * 5.5, rnd, { detail: detailAt(mx, mz), gap: full * 2 });
      d += W + 0.02;
    }
    plots.settle();
  }
}

// ---- Blocks --------------------------------------------------------------------------------
// Whole city blocks: houses shoulder to shoulder round a yard, twelve metres of street between.
function district(m, plots, { centre, turn, columns, lines, inside, detail, seed }) {
  const rnd = dice(seed),
    [c, s] = [Math.cos(turn), Math.sin(turn)],
    STREET = 12;
  const depths = Array.from({ length: lines }, () => 48 + rnd() * 34);
  let v = -depths.reduce((a, b) => a + b + STREET, 0) / 2;
  for (const bd of depths) {
    let u = (-columns * 92) / 2 + rnd() * 40;
    for (let i = 0; i < columns; i++) {
      const bw = 62 + rnd() * 44,
        place = (a, b) => [centre[0] + c * (u + a) - s * (v + b), centre[1] + s * (u + a) + c * (v + b)],
        D = 11.5;
      if (inside(...place(bw / 2, bd / 2)))
        for (const [a, b, ax, az, length, ends] of [
          [0, bd, 1, 0, bw, true],
          [bw, 0, -1, 0, bw, true],
          [bw, bd - D, 0, -1, bd - 2 * D, false],
          [0, D, 0, 1, bd - 2 * D, false],
        ]) {
          const [x0, z0] = place(a, b),
            dir = [c * ax - s * az, s * ax + c * az];
          for (let at = 0; at < length - 6; ) {
            let W = 13 + rnd() * 11;
            if (length - at - W < 10) W = length - at;
            const x = x0 + dir[0] * at,
              z = z0 + dir[1] * at,
              flat = frameAt(x, 0, z, ...dir),
              first = at === 0,
              last = at + W > length - 1;
            at += W;
            if (!plots.claim(flat, 0, W, -D, 0)) continue;
            const [mx, , mz] = flat(W / 2, 0, -3),
              p = frameAt(x, land(mx, mz), z, ...dir);
            if (rnd() < 0.035) modern(m, p, W, D, 24 + rnd() * 10, rnd);
            else building(m, p, W, D, 14.5 + rnd() * 8.5, rnd, { detail: detail(mx, mz), gap: 13, corner: ends ? (first ? -1 : last ? 1 : 0) : 0 });
          }
        }
      plots.settle();
      u += bw + STREET;
    }
    v += bd + STREET;
  }
}

// ---- Ground --------------------------------------------------------------------------------
const steps = (from, to, first, growth) => {
  const list = [from],
    sign = Math.sign(to - from);
  for (let step = first; sign * (to - list[list.length - 1]) > step; step *= growth) list.push(list[list.length - 1] + sign * step);
  list.push(to);
  return list;
};
const evenly = (a, b, n) => Array.from({ length: n - 1 }, (_, i) => a + ((b - a) * (i + 1)) / n);
function ground(m) {
  const left = steps(-NEAR.x, -3000, 13, 1.17),
    xs = [...left.slice().reverse(), ...evenly(-NEAR.x, NEAR.x, 16), ...left.map((x) => -x)],
    zs = [...steps(NEAR.south, -3000, 24, 1.11).reverse(), ...evenly(NEAR.south, NEAR.north, 24), ...steps(NEAR.north, 3000, 13, 1.17)];
  // It lies a little under the streets and dives under the river.
  const height = (x, z) => (Math.abs(river(x, z)) < 107 ? -80 : land(x, z) - 0.03 - 0.45 * smooth(0, 14, outside(x, z)));
  const heights = zs.map((z) => xs.map((x) => height(x, z)));
  for (let j = 1; j < zs.length; j++)
    for (let i = 1; i < xs.length; i++) {
      const [x0, x1, z0, z1] = [xs[i - 1], xs[i], zs[j - 1], zs[j]],
        x = (x0 + x1) / 2,
        z = (z0 + z1) / 2;
      if (outside(x, z) === 0 || Math.abs(river(x, z)) < 60) continue;
      const park = z < -470 && z > -1520 && Math.abs(x) < 150;
      m.quad([x0, heights[j][i - 1], z1], [x1, heights[j][i], z1], [x1, heights[j - 1][i], z0], [x0, heights[j - 1][i - 1], z0], KIND.earth, park ? GRASS : YARD, [0, 0, 1, 1], 0, park ? [0, 0] : [0.5, 0.5]);
    }
}
function champDeMars(m, trees, lamps) {
  const rnd = dice(1889),
    y = land(0, -900) + 0.1,
    flat = (x0, x1, z0, z1, kind, colour, up = 0) => m.quad([x0, y + up, z1], [x1, y + up, z1], [x1, y + up, z0], [x0, y + up, z0], kind, colour, [x0, z1, x1, z0]);
  const tree = (x, z, scale, species) => trees.push({ x: x + (rnd() - 0.5) * 1.6, z: z + (rnd() - 0.5) * 1.6, y, scale: scale * (0.9 + rnd() * 0.2), species, lite: true });
  // The square between the tower's feet, and the way to it from the bridge.
  flat(-24, 24, -552, -476, KIND.paving, WALK, 0.1);
  flat(-78, 78, -694, -552, KIND.paving, [0.33, 0.3, 0.25], 0.1);
  for (let i = 0; i < 90; i++) {
    const s = i % 2 ? 1 : -1,
      z = -492 - rnd() * 214,
      low = Math.abs(z - TOWER_Z) < 78 ? 84 : 34;
    tree(s * (low + rnd() * (178 - low)), z, 0.85 + rnd() * 0.35, rnd() < 0.4 ? "chestnut" : undefined);
  }
  // Long lawns with gravel walks, under four rows of clipped planes.
  for (const s of [-1, 1]) {
    const side = (a, b, ...rest) => flat(...(s < 0 ? [-b, -a] : [a, b]), ...rest);
    side(27, 64, -1480, -700, KIND.earth, GRAVEL, 0.06);
    side(104, 112, -1480, -700, KIND.earth, GRAVEL, 0.06);
    for (let z = -712; z > -1470; z -= 9.6) for (const x of [40, 48.5, 57]) tree(s * x, z, 0.92, "plane");
    for (let z = -716; z > -1470; z -= 13) if (rnd() < 0.8) tree(s * (74 + rnd() * 26), z, 1, rnd() < 0.5 ? "lime" : "chestnut");
    for (let z = -720; z > -1470; z -= 30) lamps.push([s * 30, y + 5, z]);
  }
  for (let z = -704; z > -1470; z -= 112) {
    flat(-26, 26, Math.max(-1476, z - 100), z, KIND.earth, [0.15, 0.2, 0.075], 0.12);
    flat(-27, 27, z - 112, z - 100, KIND.earth, GRAVEL, 0.08);
  }
}

// ---- Trees ---------------------------------------------------------------------------------
function quayTrees(trees, lamps) {
  const rnd = dice(75016);
  for (const [bank, y] of [[1, -25], [-1, -26.7]])
    for (const d of [86.6, 104.8])
      for (let x = -640; x < 700; x += 10.5) {
        // Step along x and settle on the line that keeps this distance from midstream.
        let z = -400 + bank * d;
        for (let k = 0; k < 4; k++) z += bank * (d - Math.abs(river(x, z)));
        if (Math.abs(x) < 25 || (z > NEAR.south - 1 && Math.abs(x) < NEAR.x + 2)) continue;
        if (rnd() < 0.94) trees.push({ x: x + rnd() * 1.4, z, y, scale: 0.98 + rnd() * 0.24, species: "plane", lite: true });
        if (Math.round(x / 10.5) % 3 === 0) lamps.push([x + 5, y + 7.8, z]);
      }
  // The foot of the gardens, between the last lawn and the avenue.
  for (let i = 0; i < 96; i++) {
    const x = (i % 2 ? 1 : -1) * (27 + rnd() * 210),
      z = -234 - rnd() * 25;
    trees.push({ x, z, scale: 0.95 + rnd() * 0.3, y: land(x, z), lite: true });
  }
}

export function buildVista(scene) {
  const m = new Mason(),
    plots = new Plots(),
    trees = [],
    lamps = [],
    // How much of a house is worth building, from where the player can be.
    detail = (x, z) => (outside(x, z) < (z < NEAR.south ? 265 : 170) ? 2 : 1);
  ground(m);
  quays(m);
  bridge(m);
  const roads = AVENUES.map((street) => layStreet(m, street, plots, trees, lamps));
  for (const street of AVENUES) lineStreet(m, street, plots, detail);
  const hill = (x, z) => river(x, z) > 114,
    plain = (x, z) => river(x, z) < -114 && z > -1180;
  // Quai Branly and the blocks behind it, east and west of the tower.
  district(m, plots, { centre: [-640, -860], turn: 0.52, columns: 11, lines: 8, inside: plain, detail, seed: 7 });
  district(m, plots, { centre: [640, -800], turn: 0.02, columns: 11, lines: 9, inside: plain, detail, seed: 15 });
  // The hill round the square.
  const close = (x, z) => hill(x, z) && outside(x, z) < 175;
  district(m, plots, { centre: [-340, -60], turn: -0.14, columns: 4, lines: 8, inside: close, detail, seed: 116 });
  district(m, plots, { centre: [345, 20], turn: 0.08, columns: 4, lines: 9, inside: close, detail, seed: 216 });
  district(m, plots, { centre: [0, 420], turn: 0.05, columns: 9, lines: 3, inside: (x, z) => outside(x, z) < 120, detail, seed: 316 });
  champDeMars(m, trees, lamps);
  quayTrees(trees, lamps);
  far(m);
  const pieces = [...m.build(cityMaterial()), seine(), ...traffic(roads.filter((r) => r.half > 8)), lampPoints(lamps)];
  for (const mesh of pieces) {
    mesh.userData.static = mesh.userData.far = true;
    scene.add(mesh);
  }
  buildTower(scene, new THREE.Vector3(0, land(0, TOWER_Z) + 0.15, TOWER_Z));
  return { trees };
}

// Called for every camera that is about to draw, so trees and tower suit it.
export function followDistance(camera, daylight) {
  TOWER.follow(daylight.now ?? 0, daylight.renderer.domElement.height);
  followTrees(camera, daylight);
}
