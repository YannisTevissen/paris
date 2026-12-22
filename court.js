import { BEASTS, BENCHES, COURT, COURT_LINES, STEP_THINGS, TUBS, courtFlag } from "./court-plan.js";
import { FINISH as F, board, finish, pipe, turned } from "./park-kit.js";
import { hedge, topiary } from "./park-plants.js";
import { gardenY, groundHeight } from "./terrain.js";
import { LIMESTONE, bull, horse } from "./beasts.js";
import { segment } from "./contacts.js";
import { block } from "./stairs.js";

// The court in front of the theatre: flags and gravel, benches under the windows, clipped
// yews in tubs, and two stone beasts facing each other across the way to the doors.

// Flags and gravel meet edge to edge at one height, so nothing is drawn twice.
export function courtFloor(band, M, width) {
  const { x, z } = COURT_LINES;
  for (let j = 1; j < z.length; j++) {
    const mid = (z[j - 1] + z[j]) / 2,
      half = mid > COURT.foot ? COURT.half : COURT.way,
      line = [-half, ...x.filter((v) => Math.abs(v) < half), half];
    for (let i = 1, from = line[0]; i < line.length; i++) {
      const kind = courtFlag((line[i - 1] + line[i]) / 2, mid);
      if (i < line.length - 1 && courtFlag((line[i] + line[i + 1]) / 2, mid) === kind) continue;
      band(from, line[i], z[j - 1], z[j], gardenY, M[kind]);
      from = line[i];
    }
  }
  // Plain gravel on both sides of the ladder.
  band(-width, -COURT.way, COURT.foot, COURT.end, gardenY, M.gravel);
  band(COURT.way, width, COURT.foot, COURT.end, gardenY, M.gravel);
}

// What the beasts stand on is masonry, cut like the blocks at the foot of the stairs.
export function plinths(town, obstacles) {
  const { z, w, d, h } = BEASTS;
  for (const x of [-BEASTS.x, BEASTS.x]) {
    block(town, x, z, w, d, gardenY, h);
    obstacles.push({ x, z, w: w + 0.2, d: d + 0.2, h: gardenY + h + 0.045, label: "Statue" });
  }
}
function bench(at, b, i, obstacles) {
  const { kit: k } = at(b.x, b.z),
    y = groundHeight(b.x, b.z);
  k.push(b.x, y, b.z, 0);
  // One long slab on two blocks, its front edge rounded by eighty winters of coats.
  k.box(b.w, 0.15, b.d, LIMESTONE, 0, b.h - 0.075, 0, 0, 0, 0, 0.035);
  for (const s of [-1, 1]) k.box(0.42, b.h - 0.13, b.d - 0.1, LIMESTONE, s * (b.w / 2 - 0.5 + 0.02 * (i % 3)), (b.h - 0.15) / 2, 0.02, 0, 0, 0, 0.02);
  k.pop();
  obstacles.push({ x: b.x, z: b.z, w: b.w, d: b.d, h: y + b.h, label: "Banc de pierre" });
}
const PAINT = finish("#2b3a2f", 0.5, 0.05),
  BOARD = finish("#324437", 0.58);
const knob = turned([[0.022, -0.045], [0.045, 0], [0.032, 0.034], [0, 0.046]], 9);
// The planter of French orangeries: painted boards in an iron frame, a ball on each post.
function tub(at, t, obstacles) {
  const { kit: k } = at(t.x, t.z),
    y = groundHeight(t.x, t.z),
    a = 0.43;
  k.push(t.x, y, t.z, t.yaw);
  for (const u of [-a, a])
    for (const v of [-a, a]) {
      k.box(0.085, 0.9, 0.085, PAINT, u, 0.45, v, 0, 0, 0, 0.012);
      k.rod([u, 0.9, v], [u, 0.93, v], 0.02, PAINT, 0.02, 7);
      k.add(knob, PAINT, u, 0.965, v);
    }
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      k.box(2 * a - 0.08, 0.17, 0.035, BOARD, 0, 0.2 + i * 0.176, s * a, 0, 0, 0, 0.008);
      k.box(0.035, 0.17, 2 * a - 0.08, BOARD, s * a, 0.2 + i * 0.176, 0, 0, 0, 0, 0.008);
    }
  k.box(2 * a - 0.04, 0.05, 2 * a - 0.04, F.soil, 0, 0.77, 0);
  k.pop();
  obstacles.push({ x: t.x, z: t.z, w: 0.96, d: 0.96, yaw: t.yaw, h: y + 0.95, label: "Topiaire" });
  topiary(at, t.x, t.z, t.form, 0.78, obstacles, 0.76);
}

// Left on the steps by the people who sit there.
const CASE = finish("#1d1b1c", 0.5),
  LINING = finish("#6d6a63", 0.45, 0.6),
  CANVAS = finish("#4d5340", 0.95, 0, "cloth"),
  LEATHER = finish("#5a3a24", 0.6);
const things = {
  // A guitar in its case, on end, leaning back against the cheek wall.
  guitar(k) {
    const side = [[0, 0.17], [0.05, 0.195], [0.17, 0.205], [0.29, 0.19], [0.39, 0.142], [0.47, 0.135], [0.56, 0.15], [0.64, 0.135], [0.7, 0.085], [0.78, 0.062], [0.95, 0.066], [1.02, 0.07], [1.05, 0.045]];
    const outline = [...side.map(([y, x]) => [x, y]), ...side.toReversed().map(([y, x]) => [-x, y])];
    k.push(0, 0.01, 0, Math.PI / 2, 1, -0.13);
    k.add(board(outline, 0.12, 0.022), CASE);
    k.add(board(outline.map(([x, y]) => [x * 1.02, y * 1.01 - 0.005]), 0.012, 0.004), LINING);
    k.add(pipe([[-0.06, 0.3, 0.06], [-0.045, 0.31, 0.095], [0.045, 0.31, 0.095], [0.06, 0.3, 0.06]], 0.011, 6, 10), LEATHER);
    k.pop();
  },
  // A canvas satchel slumped on its side, the strap in a loop beside it.
  bag(k) {
    k.box(0.36, 0.2, 0.15, CANVAS, 0, 0.1, 0, 0, 0.12, 0.03, 0.05);
    k.box(0.35, 0.13, 0.02, CANVAS, 0, 0.135, -0.09, 0, 0.16, 0.03, 0.008);
    for (const x of [-0.09, 0.09]) k.box(0.026, 0.11, 0.008, LEATHER, x, 0.11, -0.104, 0, 0.16, 0, 0.003);
    k.add(pipe([[-0.18, 0.13, 0], [-0.25, 0.05, -0.03], [-0.17, 0.012, -0.12], [0.05, 0.012, -0.13], [0.22, 0.03, -0.08], [0.18, 0.14, 0]], 0.009, 5, 24), LEATHER);
  },
};

export function plantCourt(at, wide, obstacles) {
  BENCHES.forEach((b, i) => bench(at, b, i, obstacles));
  for (const t of TUBS) tub(at, t, obstacles);
  for (const [what, x, z, turn] of STEP_THINGS) {
    const { kit: k } = at(x, z),
      y = groundHeight(x, z);
    k.push(x, y, z, turn);
    things[what](k);
    k.pop();
    obstacles.push({ x, z, w: 0.34, d: 0.34, h: y + (what === "bag" ? 0.22 : 1), soft: what === "bag", label: "Bagage" });
  }
  // Low hedges soften the foot of the long walls towards the garden.
  for (const s of [-1, 1]) hedge(wide, [[s * 73.2, -48.7], [s * 73.2, -22]], { w: 0.86, h: 0.95, size: 0.17, density: 20, need: -99 }, obstacles);
  for (const s of [-1, 1]) {
    const x = s * BEASTS.x,
      { z, h } = BEASTS,
      { kit: k } = wide(x, z),
      y = groundHeight(x, z);
    k.push(x, y, z, s > 0 ? Math.PI : 0);
    for (const skin of s > 0 ? horse() : bull()) k.add(skin, LIMESTONE, 0, h + 0.07, 0, 0, 0, 0, 1.2);
    k.pop();
    obstacles.push(
      segment({ minY: y + h, h: y + h + 2.6, label: "Statue" }, x - 1.5, z, x + 1.5, z, 0.55)
    );
  }
}
