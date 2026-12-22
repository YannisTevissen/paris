import { KIND } from "./masonry.js";
import { ROOM } from "./glass.js";
import { pierced } from "./haussmann.js";
import { pier } from "./chaillot.js";
import { gardenY } from "./terrain.js";

// The front under the terrace. A theatre does lie beneath the esplanade, and its great
// hall does look out over the gardens; the bays, doors and mouldings here are an
// interpretation in the manner of 1937, not a survey. Thirteen tall bronze windows stand
// deep between flat piers under one long cornice, with the entrance in the middle three.
// Written in the wall's own metres: x from the east corner, y up from the court.
const STONE = "#efe4cd",
  TRIM = "#f3ead7",
  STEP = "#b9ae9b",
  BRONZE = "#4b3d2b",
  BRASS = "#b98d45";
export const WALL = { z: -35.66, first: 5.125, pitch: 4.75, bays: 13, pier: 1.2, out: 0.5, depth: 0.85 };
// Local x of the middle of a bay and of each pier; the world runs the other way.
const middle = (b) => WALL.first + WALL.pitch * (b + 0.5);
const column = (i) => WALL.first + WALL.pitch * i;
export const world = (x) => 36 - x;
// Two steps low enough that a chair set down on the porch finds its wheels on top of it.
export const PORCH = { x0: middle(5) - 2.9, x1: middle(7) + 2.9, rise: 0.095, deep: [2.75, 3.4], ramp: 3.7 };
const isDoor = (b) => abs(b - 6) < 2;
const HALF = 1.72,
  SILL = 1.12,
  HEAD = 9.3,
  SOFFIT = 10;
// The doors stand further out than the glass above them, where a chair can roll up to them:
// the ground of the court ends below their glass.
const LEAF = { top: 3.3, depth: 0.31 };
// The end pylons turn the corner and run back along the flight until the parapet's own wall.
const EDGE = 0.29,
  BACK = 1.26;
const { abs, min, max } = Math;
const CORNICE = [[0.5, 0], [0.53, 0.01], [0.56, 0.07], [0.73, 0.12], [0.77, 0.16], [0.77, 0.29], [0.72, 0.34], [0, 0.43]];
const wall = (m, x) => m.use(KIND.panel, STONE, abs(x * 0.031) % 1);

// A lantern of opal glass in a bronze frame, flat against the stone.
function opal(q, x0, x1, y0, y1, z0, z1) {
  const g = q.glass;
  g.window(x0, x1, y0, y1, z1, { seed: 3, kind: ROOM.hall, foyer: 128 });
  for (const [x, a, b, n] of [[x0, z0, z1, -1], [x1, z1, z0, 1]]) g.quad([x, y0, a], [x, y0, b], [x, y1, b], [x, y1, a], [n, 0, 0], [0, 0], [0.1, 0], [0.1, 1], [0, 1]);
  q.stone.use(KIND.brass, BRONZE, 0.3);
  for (const [a, b] of [[y0 - 0.09, y0], [y1, y1 + 0.09]]) q.stone.box(x0 - 0.03, x1 + 0.03, a, b, z0, z1 + 0.03);
}
// Bronze on the glass: frame, two ribs and transoms.
function joinery(m, x0, x1, y0) {
  const z = -WALL.depth,
    w = x1 - x0;
  m.use(KIND.bronze, BRONZE, 0.2).under(-99, HEAD, 0.8, 0);
  for (const [a, b] of [[x0, x0 + 0.1], [x1 - 0.1, x1]]) m.box(a, b, y0, HEAD, z, z + 0.16, "tb");
  for (const k of [1 / 3, 2 / 3]) m.box(x0 + w * k - 0.045, x0 + w * k + 0.045, y0, HEAD, z, z + 0.24, "tb");
  for (const [y, h, d] of [[y0, 0.12, 0.14], [LEAF.top, 0.24, 0.2], [6.3, 0.1, 0.14], [HEAD - 0.12, 0.12, 0.14]]) if (y >= y0) m.box(x0, x1, y, y + h, z, z + d);
}
// Four leaves under a deep bronze lintel.
function doors(m, x0, x1, y0) {
  const z = -LEAF.depth,
    top = LEAF.top,
    w = (x1 - x0 - 0.2) / 4;
  m.use(KIND.bronze, BRONZE, 0.2).under(-99, HEAD, 0.8, 0);
  m.box(x0, x1, top, top + 0.2, -WALL.depth, z + 0.14);
  for (const [a, b] of [[x0, x0 + 0.1], [x1 - 0.1, x1]]) m.box(a, b, y0, top, z, z + 0.12, "tb");
  for (let i = 0; i < 4; i++) {
    const a = x0 + 0.1 + i * w,
      b = a + w;
    for (const [p, q] of [[a + 0.01, a + 0.1], [b - 0.1, b - 0.01]]) m.box(p, q, y0, top, z + 0.01, z + 0.09, "tb");
    m.box(a + 0.1, b - 0.1, y0 + 0.02, y0 + 0.34, z + 0.01, z + 0.07);
    m.box(a + 0.1, b - 0.1, top - 0.18, top, z + 0.01, z + 0.07);
    // Each pair of leaves is pulled by tall brass bars, bright where hands take them.
    m.use(KIND.brass, BRASS, 0.4);
    const h = i % 2 ? a + 0.14 : b - 0.14;
    m.shaft(h, z + 0.17, 0.95, [[0.018, 0], [0.018, 0.85]], 6);
    for (const y of [1.02, 1.7]) m.box(h - 0.012, h + 0.012, y, y + 0.03, z + 0.06, z + 0.17);
    m.use(KIND.bronze, BRONZE, 0.2);
  }
}
function bay(q, b, plain) {
  const m = q.stone,
    cx = middle(b),
    a = cx - WALL.pitch / 2,
    c = cx + WALL.pitch / 2,
    door = isDoor(b),
    y0 = door ? 2 * PORCH.rise : SILL,
    [x0, x1] = [cx - HALF, cx + HALF],
    // Every pane looks into the same hall, whose floor is level with the doorstep.
    glass = (from, to, z, rows) => q.glass.window(x0, x1, from, to, z, { seed: 21 + b * 7.3, kind: ROOM.hall, foyer: 255, w: 72, h: 9.9, x: x0, y: from - 2 * PORCH.rise, cols: 4, rows, paint: BRONZE });
  wall(m, a).under(cx, SOFFIT, 0.5, HALF);
  if (plain) {
    m.shade(0.62, 0.62, 0.45, 0.45).front(a, c, -0.4, SOFFIT, 0).shade();
    m.use(KIND.dark, "#050505").front(x0 - 0.05, x1 + 0.05, y0, HEAD + 0.05, 0.02);
    return glass(y0, HEAD, 0.05, 6);
  }
  pierced(q, a, c, -0.4, SOFFIT, cx, HALF, y0, HEAD, WALL.depth);
  if (door) {
    glass(y0, LEAF.top, -LEAF.depth, 2);
    glass(LEAF.top + 0.2, HEAD, -WALL.depth, 4);
    joinery(m, x0, x1, LEAF.top);
    return doors(m, x0, x1, y0);
  }
  glass(y0, HEAD, -WALL.depth, 6);
  joinery(m, x0, x1, y0);
  // A sill that throws the rain clear of the plinth.
  m.use(KIND.trim, TRIM, 0.4).open();
  m.moulding([[-0.85, 0.13], [0, 0.07], [0.12, 0.05], [0.14, 0.02], [0.14, -0.05], [0.12, -0.07], [0, -0.07]].reverse(), SILL - 0.06, x0 - 0.1, x1 + 0.1);
}
// What runs the whole length above: a plain architrave, then the cornice under the parapet.
// ends: 1 where the mouldings turn a corner, 0 where they carry on, null where they stop.
function crown(q, x0, x1, plain, ends = [0, 0], foot = SOFFIT) {
  const m = q.stone,
    f = WALL.out,
    [a, b] = [x0 - ends[0] * f, x1 + ends[1] * f];
  wall(m, x0).under(-99, 10.95, 0.25, 0);
  m.front(a, b, foot, 10.96, f);
  m.open().use(KIND.trim, TRIM, 0.4);
  if (plain) return void m.moulding([[0.5, 0], [0.77, 0.14], [0.77, 0.3], [0, 0.43]], 10.95, x0, x1, ...ends);
  m.moulding(CORNICE, 10.95, x0, x1, ...ends);
  // Two sunk fillets, the only ornament the architrave has.
  m.use(KIND.bronze, "#8d7d62", 0.3);
  for (const y of [10.16, 10.26]) m.front(a, b, y, y + 0.03, f + 0.003);
}
const soffit = (m, x0, x1) => wall(m, x0).shade(0.35).level(x0, x1, 0, WALL.out, SOFFIT, -1);
// A base as wide as what stands on it, with a weathered top that dies into the wall.
function base(m, x0, x1) {
  const f = WALL.out + 0.07;
  m.use(KIND.trim, TRIM, 0.4).open().shade(0.6, 0.6, 1, 1);
  m.box(x0, x1, -0.4, 0.86, 0, f, "tb").shade();
  m.moulding([[f, 0], [f - 0.02, 0.05], [WALL.out, 0.08], [0, 0.081]], 0.86, x0, x1);
}
function support(q, i, plain) {
  const m = q.stone,
    x = column(i),
    w = WALL.pier;
  pier(wall(m, x).under(-99, SOFFIT, 0.24, 0), x, w, -0.4, SOFFIT, WALL.out, plain);
  if (!plain) base(m, x - w / 2 - 0.07, x + w / 2 + 0.07);
}
// The ends are solid, and carry the corner of the terrace.
function pylon(q, x0, x1, plain) {
  const m = q.stone,
    f = WALL.out;
  wall(m, x0).under((x0 + x1) / 2, SOFFIT, 0.24, 1.2);
  m.shade(0.6, 0.6, 1, 1).front(x0, x1, -0.4, 0.9, f).shade();
  m.front(x0, x1, 0.9, SOFFIT, f);
  // Only the side towards the bays; the other one belongs to flank().
  if (x0 < 0) m.side(x1, -0.4, SOFFIT, 0, f, 1);
  else m.side(x0, -0.4, SOFFIT, 0, f, -1);
  if (!plain) base(m, x0 - 0.07, x1 + 0.07);
}
// Round the corner of the terrace, above the flight: s is the side of the garden, east 1.
function flank(q, s, plain) {
  const m = q.stone,
    foot = 5.7;
  // The same section as in front, in a frame that looks along the flight.
  m.at(s * (36 + EDGE - WALL.out), gardenY, WALL.z, 0, -s);
  crown(q, s > 0 ? -BACK : 0, s > 0 ? 0 : BACK, plain, s > 0 ? [null, 1] : [1, null], foot);
  wall(m, 0).side(-s * BACK, foot, 10.96, WALL.out - 0.1, WALL.out, -s);
}
// Two broad steps, and a ramp beside them for whoever arrives on wheels.
const KERB = { w: 0.14, h: 0.09 };
const rampAt = (x) => max(0.012, (2 * PORCH.rise * (PORCH.x1 + PORCH.ramp - x)) / PORCH.ramp);
function porch(q, plain) {
  const m = q.stone,
    { x0, x1, rise, deep, ramp } = PORCH,
    paving = () => m.use(KIND.panel, STEP, 0.7),
    edge = () => m.use(KIND.trim, STEP, 0.7);
  m.open();
  for (const i of [0, 1]) {
    const y = rise * (2 - i),
      a = x0 - i * 0.5,
      z = deep[i];
    edge().shade(0.45, 0.45, 0.9, 0.9).front(a, x1, y - rise, y - 0.03, z - 0.015);
    m.side(a, y - rise, y, 0, z - 0.02, -1);
    m.side(x1, 0, y, i ? deep[0] - 0.02 : 0, z - 0.02, 1);
    m.shade();
    m.put([[a, y - 0.03, z], [x1, y - 0.03, z], [x1, y, z - 0.03], [a, y, z - 0.03]], [0, 0.6, 0.8], [[a, 2], [x1, 2], [x1, 2.05], [a, 2.05]]);
    paving().level(a, x1, 0, z - 0.03, y, 1);
  }
  // The ramp lies between the wall and a low kerb that keeps the small wheels on it.
  const far = x1 + ramp,
    z = deep[0] - 0.02,
    k = z - KERB.w,
    [h, l] = [rampAt(x1), rampAt(far)],
    [t, u] = [h + KERB.h, l + KERB.h];
  m.put([[x1, h, k], [far, l, k], [far, l, 0], [x1, h, 0]], [0.07, 0.997, 0], [[x1, k], [far, k], [far, 0], [x1, 0]]);
  edge().shade(0.5, 0.5, 0.9, 0.9).put([[x1, -0.1, z], [far, -0.1, z], [far, u, z], [x1, t, z]], [0, 0, 1], [[x1, 0], [far, 0], [far, 0.1], [x1, h]]);
  m.shade().put([[x1, t, z], [far, u, z], [far, u, k], [x1, t, k]], [0.07, 0.997, 0], [[x1, 2], [far, 2], [far, 2.1], [x1, 2.1]]);
  m.shade(0.6, 0.6, 1, 1).put([[far, l, k], [x1, h, k], [x1, t, k], [far, u, k]], [0, 0, -1], [[far, 0], [x1, 0], [x1, 0.1], [far, 0.1]]);
  m.side(far, -0.1, u, k, z, 1);
  m.side(x1, h, t, k, z, -1);
  m.shade();
}
function canopy(q, x0, x1, plain) {
  const m = q.stone,
    z = 2.2,
    [a, b] = [3.46, 3.72];
  m.use(KIND.trim, TRIM, 0.55).open();
  m.shade(0.6).level(x0, x1, 0, z, a, -1);
  m.shade().level(x0, x1, 0, z, b, 1);
  m.use(KIND.brass, BRONZE, 0.3).front(x0, x1, a - 0.02, b + 0.02, z + 0.02);
  for (const [x, d] of [[x0, -1], [x1, 1]]) m.side(x, a - 0.02, b + 0.02, 0, z + 0.02, d);
  if (plain) return;
  m.use(KIND.brass, BRASS, 0.6);
  for (const y of [a + 0.03, b - 0.05]) m.box(x0 - 0.012, x1 + 0.012, y, y + 0.022, 0, z + 0.034);
  // A long light under it, over the heads of whoever goes in.
  opal(q, x0 + 0.5, x1 - 0.5, a - 0.15, a - 0.03, 1.55, 1.75);
}

export function foyerFront(town, obstacles) {
  const each = (x, draw) => {
    for (const [kind, kit] of Object.entries(town.at(world(x) - 0.01, WALL.z))) {
      for (const f of [kit.stone, kit.glass]) f.at(36, gardenY, WALL.z, -1, 0);
      draw(kit, kind === "far");
    }
  };
  for (let b = 0; b < WALL.bays; b++) {
    each(middle(b), (q, plain) => {
      bay(q, b, plain);
      soffit(q.stone, column(b), column(b + 1));
      crown(q, column(b), column(b + 1), plain);
      if (b === 6) {
        porch(q, plain);
        canopy(q, PORCH.x0 + 0.5, PORCH.x1 - 0.5, plain);
      }
    });
  }
  for (let i = 0; i <= WALL.bays; i++) {
    const x = column(i);
    each(x, (q, plain) => {
      support(q, i, plain);
      // Lanterns on every other pier, counted from both ends.
      const n = min(i, WALL.bays - i);
      if (n < 5 && n % 2 === 0 && !plain) opal(q, x - 0.09, x + 0.09, 2.7, 3.5, WALL.out, WALL.out + 0.13);
    });
    const d = WALL.out + 0.07;
    obstacles.push({ x: world(x), z: WALL.z - d / 2, w: WALL.pier + 0.14, d, h: gardenY + SOFFIT, inner: true, label: "Pilier" });
  }
  for (const s of [-1, 1]) {
    // East is at the start of the wall, west at its end.
    const [a, b] = s > 0 ? [-EDGE, 3.9] : [68.1, 72 + EDGE];
    each((a + b) / 2, (q, plain) => {
      const m = q.stone,
        turn = WALL.out - EDGE;
      pylon(q, a, b, plain);
      soffit(m, s > 0 ? b : column(13), s > 0 ? column(0) : a);
      crown(q, s > 0 ? turn : column(13), s > 0 ? column(0) : 72 - turn, plain, s > 0 ? [1, 0] : [0, 1]);
      wall(m, a).under(-99, SOFFIT, 0.5, 0).shade(0.6);
      m.front(s > 0 ? b : column(13), s > 0 ? column(0) : a, -0.4, SOFFIT, 0).shade();
      flank(q, s, plain);
    });
    obstacles.push({ x: world((a + b) / 2), z: WALL.z - 0.285, w: b - a + 0.14, d: 0.57, h: gardenY + SOFFIT, inner: true, label: "Théâtre" });
  }
  const { x0, x1, rise, deep, ramp } = PORCH,
    slab = (a, b, z0, z1, h, extra) => obstacles.push({ x: world((a + b) / 2), z: WALL.z - (z0 + z1) / 2, w: b - a, d: z1 - z0, h: gardenY + h, inner: true, label: "Perron", ...extra });
  // The wall itself, open at the doors, whose leaves stand a little way in. Thick, like
  // the floor behind it, so that whoever ends up inside is pushed back out, never through.
  const DEEP = 1.6,
    open = [5, 6, 7].map(middle),
    ends = [-EDGE, ...open.flatMap((x) => [x - HALF, x + HALF]), 72 + EDGE];
  for (let i = 0; i < ends.length; i += 2) slab(ends[i], ends[i + 1], -DEEP, 0, SOFFIT, { label: "Théâtre" });
  for (const x of open) slab(x - HALF, x + HALF, -DEEP, 0.09 - LEAF.depth, SOFFIT, { label: "Porte du théâtre" });
  slab(x0, x1, -4, deep[0], 2 * rise);
  slab(x0 - 0.5, x1, 0, deep[1], rise);
  const n = 10,
    z = deep[0] - 0.02;
  for (let i = 0; i < n; i++) {
    const [a, b] = [i, i + 1].map((j) => x1 + (ramp * j) / n + (j > i ? 0.002 : 0)),
      h = rampAt((a + b) / 2);
    slab(a, b, 0, z, h);
    slab(a, b, z - KERB.w, z, h + KERB.h);
  }
  slab(x0 + 0.5, x1 - 0.5, 0, 2.22, 3.74, { minY: gardenY + 3.4, label: "Auvent" });
  const above = { minY: gardenY + SOFFIT, label: "Corniche" },
    out = 0.77 - WALL.out + EDGE;
  slab(-out, 72 + out, 0, 0.77, 11.3, above);
  for (const [a, b] of [[-out, 0], [72, 72 + out]]) slab(a, b, -BACK, 0, 11.3, above);
}
