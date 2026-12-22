import * as THREE from "./vendor/three.module.js";
import { KIND } from "./masonry.js";
import { ROOM } from "./glass.js";
import { SHOPS, WOOD, COUNT, OUTSIDE } from "./shops.js";
import { PATTERN } from "./ironwork.js";
import { groundHeight } from "./terrain.js";

// The street walls round the square. Each surveyed outline is cut into houses, and
// each house draws its own style: floors, bays, stone, ironwork, joinery, shops
// and roof, never twice the same next door.
let seed = 7019;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const span = (a, b) => a + (b - a) * rnd();
const FACE = 0.42; // the wall stands this far outside the surveyed line
const REVEAL = 0.27; // depth of the window openings

const STONES = ["#e6dcc8", "#dccfb8", "#e2dacb", "#d3c8b4", "#ebe4d5", "#dacdba", "#e2d5bb", "#cfc6b8"];
const SASHES = ["#e8e3d7", "#e8e3d7", "#dcd6c8", "#cfcabd", "#efeadf", "#8f9894", "#4a4f4c"];
const SHUTTERS = ["#a9aca3", "#8b9797", "#b9b2a2", "#76827f"];
const DOORS = ["#16301f", "#122640", "#3b2415", "#1b1c1e", "#401418", "#1c3b3a"];
const RENDERS = ["#c4b597", "#b3a68e", "#cbbd9f", "#a99e8b"];

// [out, up] profiles, bottom to top.
const STRING = [[0, 0], [0.05, 0], [0.06, 0.05], [0.11, 0.09], [0.11, 0.15], [0, 0.19]];
const BELT = [[0, 0], [0.07, 0], [0.07, 0.08], [0.13, 0.13], [0.19, 0.16], [0.2, 0.2], [0.2, 0.27], [0, 0.33]];
const FILLET = [[0, 0], [0.045, 0.02], [0.045, 0.09], [0, 0.12]];
const PLINTH = [[0.1, 0], [0.1, 0.5], [0.07, 0.55], [0, 0.57]];
const CORNICES = [
  [[0, 0], [0.06, 0], [0.06, 0.1], [0.12, 0.17], [0.2, 0.2], [0.2, 0.3], [0.52, 0.33], [0.55, 0.36], [0.55, 0.48], [0.6, 0.54], [0.66, 0.62], [0.66, 0.68], [0, 0.76]],
  [[0, 0], [0.05, 0.02], [0.1, 0.12], [0.14, 0.14], [0.14, 0.26], [0.4, 0.29], [0.4, 0.42], [0.47, 0.5], [0.5, 0.58], [0, 0.66]],
  [[0, 0], [0.08, 0], [0.08, 0.16], [0.3, 0.2], [0.34, 0.24], [0.34, 0.4], [0, 0.46]],
];
const BALCONY = (d) => [[0, -0.24], [d - 0.18, -0.2], [d - 0.12, -0.16], [d - 0.12, -0.11], [d - 0.02, -0.08], [d, -0.05], [d, 0], [0, 0]];

function makeStyle(h, before) {
  const s = { seed: rnd(), id: rnd() * 1000 };
  const r = rnd();
  s.kind = h < 9.5 ? "low" : r < 0.72 ? "haussmann" : r < 0.86 ? "brick" : "deco";
  const other = (list, was) => {
    let v = pick(list);
    while (v === was) v = pick(list);
    return v;
  };
  s.stone = other(STONES, before?.stone);
  s.tone = span(0.86, 1.08);
  s.iron = other(s.kind === "deco" ? [PATTERN.deco, PATTERN.bars] : [PATTERN.scrolls, PATTERN.lyre, PATTERN.bars], before?.iron);
  s.guard = s.kind === "deco" ? PATTERN.deco : pick([PATTERN.guard, PATTERN.guard, s.iron]);
  s.sash = pick(SASHES);
  s.blind = pick(SHUTTERS);
  s.door = pick(DOORS);
  s.roof = h < 11 || s.kind === "deco" ? 0 : h < 15 ? span(2, 2.5) : span(3.1, 4.3);
  s.covering = rnd() < 0.55 ? KIND.slate : KIND.zinc;
  s.top = h - s.roof - (s.roof ? 0 : 0.8);
  s.ground = s.kind === "low" ? Math.min(3.6, s.top * 0.6) : span(3.9, 4.45);
  s.floors = Math.max(s.kind === "low" ? 0 : 1, Math.round((s.top - s.ground) / span(3, 3.25)));
  const rate = [...Array(s.floors).keys()].map((i) => (s.kind === "haussmann" ? [3.3, 3.6, 3.25, 3.05, 2.95, 2.8, 2.7, 2.7][i] ?? 2.7 : 3)),
    sum = rate.reduce((a, b) => a + b, 0);
  s.levels = [0, s.ground];
  for (const f of rate) s.levels.push(s.levels.at(-1) + (f * (s.top - s.ground)) / sum);
  s.bay = s.kind === "deco" ? span(3, 3.5) : span(2.35, 3.05);
  s.wide = s.kind === "deco" ? span(1.7, 2.1) : span(1.08, 1.34);
  const top = s.floors;
  s.balcony = new Set(s.kind === "haussmann" ? pick([[2, top], [2, top], [top], [2], [3, top]]) : pick([[top], [2, top], [3]]));
  if (s.floors < 3) s.balcony = new Set(rnd() < 0.5 ? [2] : []);
  s.surround = s.kind === "deco" ? 0 : pick([1, 1, 2, 2, 0]);
  s.hood = s.kind === "haussmann" ? pick(["flat", "flat", "tri", "arc", "alternate", ""]) : pick(["flat", ""]);
  s.quoins = s.kind !== "deco" && rnd() < 0.34;
  s.boss = rnd() < 0.4 ? 1 : 0; // bossage carried up over the first floor
  s.cornice = s.kind === "deco" || s.kind === "low" ? 2 : pick([0, 0, 1]);
  s.modillions = s.cornice < 2 && rnd() < 0.8;
  s.dormer = pick(["zinc", "stone", "round"]);
  s.dormerStep = rnd() < 0.6 ? 1 : 2;
  s.shutters = rnd() < 0.22;
  s.planted = rnd() < 0.3;
  s.shops = rnd();
  s.number = Math.floor(rnd() * 32);
  return s;
}

// --- Carved parts ------------------------------------------------------------
const use = (q, s, kind, k = 1) => q.stone.use(kind, s.kind === "brick" && kind === KIND.brick ? "#92614d" : s.stone, s.seed).tint(s.tone * k);

// A console: an S in profile, holding up a balcony or a hood. Lit as one curve.
const SCROLL = [[0.05, -1], [0.2, -0.97], [0.33, -0.84], [0.37, -0.66], [0.38, -0.5], [0.5, -0.36], [0.72, -0.28], [0.93, -0.2], [1, -0.08], [1, 0]],
  STUB = [[0.05, -1], [0.34, -0.84], [0.42, -0.5], [0.8, -0.3], [1, -0.12], [1, 0]];
function bracket(q, x, y, w, out, drop, curve = STUB) {
  const m = q.stone,
    line = curve.map(([z, h]) => [z * out, h * drop]),
    n = line.map((_, i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [0, -(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    });
  for (let i = 0; i < line.length - 1; i++) {
    const [z0, a] = line[i],
      [z1, b] = line[i + 1];
    m.shade(0.55 + (0.45 * i) / line.length);
    m.put([[x - w, y + a, z0], [x + w, y + a, z0], [x + w, y + b, z1], [x - w, y + b, z1]], [n[i], n[i], n[i + 1], n[i + 1]], [[x - w, y + a], [x + w, y + a], [x + w, y + b], [x - w, y + b]]);
    m.put([[x - w, y + a, 0], [x - w, y + a, z0], [x - w, y + b, z1], [x - w, y + b, 0]], [-1, 0, 0], [[x, y + a], [x + z0, y + a], [x + z1, y + b], [x, y + b]]);
    m.put([[x + w, y + a, z0], [x + w, y + a, 0], [x + w, y + b, 0], [x + w, y + b, z1]], [1, 0, 0], [[x - z0, y + a], [x, y + a], [x, y + b], [x - z1, y + b]]);
  }
  m.shade();
}
// A sunk or raised panel with bevelled edges, facing the street.
export function panel(m, x0, x1, y0, y1, z, rise = 0.022, edge = 0.035) {
  const f = z + rise,
    a = Math.SQRT1_2 * Math.sign(rise),
    b = Math.SQRT1_2;
  m.front(x0 + edge, x1 - edge, y0 + edge, y1 - edge, f);
  const o = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
    i = [[x0 + edge, y0 + edge], [x1 - edge, y0 + edge], [x1 - edge, y1 - edge], [x0 + edge, y1 - edge]],
    n = [[0, -a, b], [a, 0, b], [0, a, b], [-a, 0, b]];
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    m.put([[...o[k], z], [...o[j], z], [...i[j], f], [...i[k], f]], n[k], [o[k], o[j], i[j], i[k]]);
  }
}
// Moulded frame round an opening; `ears` widen it at the head.
function architrave(m, x0, x1, y0, y1, w, d, ears) {
  const o = [x0 - w, x1 + w, y1 + w];
  for (const [a, b, dir, edge] of [[o[0], x0, -1, o[0]], [x1, o[1], 1, o[1]]]) {
    m.front(a + (dir < 0 ? 0.03 : 0), b - (dir > 0 ? 0.03 : 0), y0, y1, d);
    const c = edge - dir * 0.03;
    const p = dir > 0 ? [[c, y0, d], [edge, y0, 0], [edge, y1 + w, 0], [c, y1 + w, d]] : [[edge, y0, 0], [c, y0, d], [c, y1 + w, d], [edge, y1 + w, 0]];
    m.put(p, [dir * 0.8, 0, 0.6], p.map(([x, y]) => [x, y]));
  }
  m.front(o[0] - ears, o[1] + ears, y1, o[2], d);
  m.level(o[0] - ears, o[1] + ears, 0, d, o[2], 1);
  if (ears) {
    m.side(o[0] - ears, y1, o[2], 0, d, -1);
    m.side(o[1] + ears, y1, o[2], 0, d, 1);
    m.level(o[0] - ears, o[0], 0, d, y1, -1);
    m.level(o[1], o[1] + ears, 0, d, y1, -1);
  }
}
const HOOD = [[0, 0], [0.06, 0.02], [0.08, 0.07], [0.2, 0.1], [0.22, 0.13], [0.22, 0.19], [0, 0.23]];
function hood(q, s, x0, x1, y, shape, f) {
  const m = q.stone;
  if (f === 2) for (const x of [x0 + 0.06, x1 - 0.06]) bracket(q, x, y + 0.03, 0.06, 0.17, 0.42);
  m.moulding(HOOD, y, x0 - 0.06, x1 + 0.06);
  if (shape === "flat") return;
  // Pediment: tympanum and two raking, or one curved, cornice.
  const n = shape === "tri" ? 2 : 6,
    rise = (x1 - x0) * (shape === "tri" ? 0.24 : 0.2),
    at = (i) => {
      const t = i / n;
      return [x0 - 0.06 + (x1 - x0 + 0.12) * t, y + 0.21 + rise * (shape === "tri" ? 1 - Math.abs(2 * t - 1) : Math.sin(Math.PI * t))];
    };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(i),
      [bx, by] = at(i + 1),
      L = Math.hypot(bx - ax, by - ay),
      nx = -(by - ay) / L,
      ny = (bx - ax) / L;
    m.shade(0.7);
    m.put([[ax, y + 0.2, 0.06], [bx, y + 0.2, 0.06], [bx, by, 0.06], [ax, ay, 0.06]], [0, 0, 1], [[ax, y + 0.2], [bx, y + 0.2], [bx, by], [ax, ay]]);
    m.shade();
    const t = 0.13;
    m.put([[ax, ay, 0.22], [bx, by, 0.22], [bx + nx * t, by + ny * t, 0.22], [ax + nx * t, ay + ny * t, 0.22]], [0, 0, 1], [[ax, ay], [bx, by], [bx, by + t], [ax, ay + t]]);
    m.put([[ax + nx * t, ay + ny * t, 0.22], [bx + nx * t, by + ny * t, 0.22], [bx + nx * t, by + ny * t, 0], [ax + nx * t, ay + ny * t, 0]], [nx, ny, 0], [[ax, ay], [bx, by], [bx, by + 0.2], [ax, ay + 0.2]]);
    m.shade(0.5);
    m.put([[ax, ay, 0.06], [bx, by, 0.06], [bx, by, 0.22], [ax, ay, 0.22]], [-nx, -ny, 0], [[ax, ay], [bx, by], [bx, by + 0.1], [ax, ay + 0.1]]);
    m.shade();
  }
}
// Wall round one opening of one bay, with the returns into the window.
export function pierced(q, x0, x1, ya, yb, cx, half, y0, y1, depth = REVEAL) {
  const m = q.stone;
  m.front(x0, cx - half, ya, yb, 0);
  m.front(cx + half, x1, ya, yb, 0);
  // Below the sill the rain drips from the sill, not from the ledge above.
  const { shelter } = m;
  m.under(cx, y0 - 0.1, 0.12, half).front(cx - half, cx + half, ya, y0, 0);
  m.shelter = shelter;
  m.front(cx - half, cx + half, y1, yb, 0);
  const back = -depth - 0.06; // past the glass, so no light slips round the backing
  m.shade(0.5, 0.95, 0.9, 0.4);
  m.side(cx - half, y0, y1, back, 0, 1);
  m.shade(0.95, 0.5, 0.4, 0.9);
  m.side(cx + half, y0, y1, back, 0, -1);
  m.shade(0.4);
  m.level(cx - half, cx + half, back, 0, y1, -1);
  m.shade(0.85);
  m.level(cx - half, cx + half, back, 0, y0, 1);
  m.shade();
  backing(m, cx - half, cx + half, y0, y1, back);
}
// Something solid behind the glass, for the sun coming the other way.
function backing(m, x0, x1, y0, y1, z) {
  const { shelter } = m,
    [stone] = m.state.kind,
    color = m.state.color;
  m.open().use(KIND.dark, "#000000").front(x0, x1, y0, y1, z);
  m.state.color = color;
  m.state.kind[0] = stone;
  m.shelter = shelter;
}
function flat(q, s, f, b, x0, x1, y0, y1, z, extra = {}) {
  const kindOf = s.shutters && rnd() < 0.16 ? ROOM.closed : ROOM.flat,
    leaves = x1 - x0 > 1.6 ? 4 : 2;
  q.glass.window(x0, x1, y0, y1, z, {
    seed: 1 + ((s.id + f * 17.3 + b * 5.71) % 311),
    kind: kindOf,
    cols: leaves,
    rows: s.kind === "deco" ? 1 : 3 + (y1 - y0 > 2.4 ? 1 : 0),
    transom: y1 - y0 > 2.15 && s.kind !== "deco" ? 0.8 : 1,
    open: rnd() < 0.05,
    paint: kindOf === ROOM.closed ? s.blind : s.sash,
    ...extra,
  });
}

// --- Street level ------------------------------------------------------------
function shopFront(q, s, x0, x1, low, ground, i, id) {
  const m = q.stone,
    type = SHOPS[i][0],
    wood = WOOD[i],
    sill = low + (type === 1 ? 0.32 : span(0.5, 0.68)),
    head = low + span(2.62, 2.8),
    sign = Math.min(ground - 0.42, head + span(0.5, 0.62)),
    w = x1 - x0,
    z = 0.16;
  m.open().use(KIND.paint, wood, s.seed);
  // Doorway in the middle or to one side, set back from the pavement.
  const dw = 0.98,
    dx = w < 2.4 ? null : pick([x0 + 0.2, x1 - 0.2 - dw, (x0 + x1 - dw) / 2]),
    parts = [];
  if (dx === null) parts.push([x0 + 0.2, x1 - 0.2]);
  else {
    if (dx - x0 > 0.6) parts.push([x0 + 0.2, dx - 0.11]);
    if (x1 - dx - dw > 0.6) parts.push([dx + dw + 0.11, x1 - 0.2]);
  }
  backing(m, x0 - 0.1, x1 + 0.1, low - 0.5, ground, -0.36);
  const lights = [];
  for (const [a, b] of parts) {
    const n = Math.max(1, Math.round((b - a) / 2.3));
    for (let k = 0; k < n; k++) lights.push([a + ((b - a) * k) / n + (k ? 0.05 : 0), a + ((b - a) * (k + 1)) / n - (k < n - 1 ? 0.05 : 0)]);
  }
  const edges = [x0, ...lights.flat(), ...(dx === null ? [] : [dx, dx + dw]), x1].sort((a, b) => a - b);
  // Pilasters between the lights, on little plinths.
  for (let k = 0; k < edges.length; k += 2) {
    const a = edges[k],
      b = edges[k + 1];
    m.box(a, b, low - 0.4, head, 0, z, "b");
    if (b - a > 0.15) {
      m.box(a - 0.012, b + 0.012, low - 0.4, low + 0.24, z, z + 0.025, "b");
      panel(m, a + 0.035, b - 0.035, low + 0.34, head - 0.16, z, -0.014, 0.02);
      m.moulding([[0, 0], [0.02, 0], [0.045, 0.05], [0.045, 0.09], [0, 0.1]].map(([o, h]) => [o + z, h]), head - 0.1, a - 0.01, b + 0.01);
    }
  }
  for (const [a, b] of lights) {
    m.front(a, b, low - 0.4, sill, z - 0.05);
    panel(m, a + 0.07, b - 0.07, low + 0.1, sill - 0.07, z - 0.05, 0.02, 0.03);
    m.moulding([[0, 0], [0.05, 0.01], [0.06, 0.04], [0, 0.06]].map(([o, h]) => [o + z - 0.06, h]), sill - 0.05, a, b, 0, 0);
    m.shade(0.45);
    m.level(a, b, 0.02, z, head, -1);
    m.shade();
    q.glass.window(a, b, sill, head, 0.05, { kind: ROOM.shop, seed: id, w: Math.max(4, w), h: 3.1, x: a - x0, y: sill - low, cols: 1, rows: 1, transom: rnd() < 0.5 ? 0.82 : 1, paint: wood, type });
  }
  if (dx !== null) {
    const back = -0.3;
    m.shade(0.45, 1, 1, 0.45).side(dx, low - 0.2, head, back, z, 1);
    m.shade(1, 0.45, 0.45, 1).side(dx + dw, low - 0.2, head, back, z, -1);
    m.shade(0.4).level(dx, dx + dw, back, z, head, -1);
    m.shade();
    m.front(dx, dx + dw, low - 0.05, low + 0.42, back + 0.03);
    panel(m, dx + 0.1, dx + dw - 0.1, low + 0.08, low + 0.36, back + 0.03);
    q.glass.window(dx, dx + dw, low + 0.4, head, back, { kind: ROOM.shop, seed: id, w: Math.max(4, w), h: 3.1, x: dx - x0, y: 0.4, cols: 1, rows: 1, transom: 0.8, paint: wood, type });
    m.use(KIND.brass, "#a9803f").shaft(dx + 0.12, back + 0.09, low + 0.9, [[0.015, 0], [0.015, 0.62]], 5);
    use(q, s, KIND.trim, 0.8).box(dx - 0.05, dx + dw + 0.05, low - 0.35, low + 0.04, back, z + 0.14, "b");
    q.cards.card("plate", 3 + Math.floor(rnd() * 4), dx - 0.1, dx - 0.02, low + 1.35, low + 1.58, z + 0.012);
  }
  // Fascia with its sign, under a small cornice dressed in zinc.
  m.use(KIND.paint, wood, s.seed);
  m.put([[x0, head, z + 0.03], [x1, head, z + 0.03], [x1, sign, z + 0.09], [x0, sign, z + 0.09]], [0, -0.1, 0.995], [[x0, head], [x1, head], [x1, sign], [x0, sign]]);
  m.side(x0, head, sign, 0, z + 0.05, -1);
  m.side(x1, head, sign, 0, z + 0.05, 1);
  m.shade(0.45).level(x0, x1, z - 0.02, z + 0.03, head, -1);
  m.shade();
  const long = Math.min(w - 0.3, (sign - head - 0.06) * 12.8),
    tall = Math.min(sign - head - 0.06, long / 9.5) / 2,
    mid = (x0 + x1) / 2,
    line = (head + sign) / 2,
    lean = (0.06 * tall) / (sign - head);
  q.cards.card("sign", i, mid - long / 2, mid + long / 2, line - tall, line + tall, z + 0.068 - lean, lean * 2);
  m.moulding([[0, 0], [0.12, 0.01], [0.15, 0.06], [0.24, 0.09], [0.25, 0.14]].map(([o, h]) => [o + 0.03, h]), sign - 0.01, x0 - 0.04, x1 + 0.04);
  m.use(KIND.zinc, "#6d767b", s.seed).put([[x0 - 0.04, sign + 0.13, 0.29], [x1 + 0.04, sign + 0.13, 0.29], [x1 + 0.04, sign + 0.24, 0], [x0 - 0.04, sign + 0.24, 0]], [0, 0.93, 0.36], [[x0, 0], [x1, 0], [x1, 0.3], [x0, 0.3]]);
  if (type === 1 || rnd() < 0.42) {
    const cloth = Math.floor(rnd() * COUNT.awning),
      reach = type === 1 ? span(1.5, 1.9) : span(0.9, 1.35);
    q.cards.awning(cloth, x0 + 0.06, x1 - 0.06, head + 0.06, span(0.55, 0.75), reach, z + 0.04);
    m.use(KIND.iron, "#26282a");
    for (const x of [x0 + 0.12, x1 - 0.12]) m.put([[x - 0.012, head - 0.62, z], [x + 0.012, head - 0.62, z], [x + 0.012, head - 0.58, reach + z], [x - 0.012, head - 0.58, reach + z]], [0, 0.6, 0.8], [[0, 0], [0.02, 0], [0.02, 1], [0, 1]]);
  } else if (rnd() < 0.6) {
    // A round sign on an iron arm.
    const x = pick([x0 + 0.05, x1 - 0.05]),
      art = [1, 0, 2, 5, 3, 5, 2, 4][type];
    q.cards.blade("blade", art, x, sign - 0.05, sign + 0.53, 0.42, 1);
    m.use(KIND.iron, "#1b1c1d").box(x - 0.012, x + 0.012, sign + 0.54, sign + 0.565, 0, 1.02);
  }
  return dx === null ? x0 : dx + dw / 2;
}
function carriageDoor(q, s, cx, half, low, head) {
  const m = q.stone,
    back = -0.4,
    lintel = low + 2.55 + 0.3 * s.seed;
  use(q, s, KIND.trim).under(cx, head, 0.2, half);
  m.shade(0.45, 0.95, 0.9, 0.35).side(cx - half, low - 0.4, head, back, 0, 1);
  m.shade(0.95, 0.45, 0.35, 0.9).side(cx + half, low - 0.4, head, back, 0, -1);
  m.shade(0.35).level(cx - half, cx + half, back, 0, head, -1);
  m.shade().open();
  architrave(m, cx - half, cx + half, low - 0.3, head, 0.24, 0.09, 0.05);
  // Keystone, and a step worn by carriage wheels.
  bracket(q, cx, head + 0.29, 0.13, 0.2, 0.36);
  use(q, s, KIND.trim, 0.75).box(cx - half, cx + half, low - 0.4, low + 0.07, back, 0.04, "b");
  m.use(KIND.paint, s.door, s.seed);
  for (const side of [-1, 1]) {
    const a = side < 0 ? cx - half : cx,
      b = side < 0 ? cx : cx + half;
    m.shade(0.72).front(a, b, low, lintel, back + 0.03);
    m.shade();
    for (const [y0, y1] of [[0.1, 0.62], [0.74, 1.72], [1.84, 2.4 + 0.3 * s.seed]]) {
      panel(m, a + 0.09, b - 0.09, low + y0, low + y1, back + 0.03, 0.035, 0.05);
      if (y1 - y0 > 0.5) panel(m, a + 0.2, b - 0.2, low + y0 + 0.11, low + y1 - 0.11, back + 0.066, 0.02, 0.05);
    }
    m.use(KIND.brass, "#a9803f").shaft(cx + side * 0.12, back + 0.13, low + 1.08, [[0.012, -0.01], [0.042, 0.02], [0.05, 0.05], [0.03, 0.08], [0, 0.09]], 8);
    m.use(KIND.paint, s.door, s.seed);
  }
  m.box(cx - 0.035, cx + 0.035, low, lintel, back + 0.03, back + 0.11, "tb");
  m.moulding([[0, 0], [0.05, 0.02], [0.09, 0.07], [0.09, 0.12], [0, 0.14]].map(([o, h]) => [o + back + 0.02, h]), lintel - 0.02, cx - half, cx + half, 0, 0);
  // Fanlight behind ironwork.
  backing(m, cx - half, cx + half, lintel, head, back);
  q.glass.window(cx - half, cx + half, lintel + 0.1, head, back + 0.01, { seed: 1 + s.id % 97, cols: 2, rows: 1, paint: s.door });
  q.iron.panel(PATTERN.door, cx - half, cx + half, lintel + 0.1, head - lintel - 0.1, back + 0.05);
  q.cards.card("number", s.number, cx + half + 0.3, cx + half + 0.52, low + 2.42, low + 2.585, 0.02);
  q.cards.card("plate", Math.floor(rnd() * 3), cx - half - 0.46, cx - half - 0.32, low + 1.32, low + 1.58, 0.015);
}
function streetLevel(q, s, x0, x1, bays, bw, door, foot, shops, kinds) {
  const m = q.stone,
    ground = s.ground,
    wall = s.kind === "deco" ? KIND.wall : KIND.bossage,
    low = (x) => foot(x);
  const plain = (a, b) => {
    if (b - a < 0.01) return;
    const y = Math.min(low(a), low(b)) - 0.5;
    use(q, s, wall).under(-99, ground - 0.05, 0.2, 0).front(a, b, y, ground, 0);
    use(q, s, KIND.trim, 0.9).open();
    const base = (low(a) + low(b)) / 2,
      mid = (a + b) / 2,
      luck = b - a > 0.9 ? rnd() : 1;
    // A bill or two, and now and then somebody's name.
    if (luck < 0.1) for (let i = 0; i < 2; i++) q.cards.card("bill", Math.floor(rnd() * COUNT.bill), mid - 0.42 + i * 0.44, mid - 0.02 + i * 0.44, base + 1.25 + i * 0.03, base + 1.83 + i * 0.03, 0.012);
    else if (luck < 0.17) q.cards.card("tag", Math.floor(rnd() * COUNT.tag), mid - 0.42, mid + 0.42, base + 1.05, base + 1.38, 0.012);
    m.moulding(PLINTH.map(([o, h]) => [o, h - (h ? 0 : 0.5)]), base, a, b, 0, 0);
  };
  let at = x0;
  for (let i = 0; i < bays.length; i++) {
    const cx = bays[i],
      a = cx - bw / 2;
    if (shops[i]) {
      let j = i;
      while (j + 1 < bays.length && shops[j + 1] && j - i < 2 && rnd() < 0.8) j++;
      const l = a + 0.12,
        r = bays[j] + bw / 2 - 0.12;
      plain(at, l + 0.03);
      const y = Math.max(low(l), low(r), low((l + r) / 2));
      const trade = Math.floor(rnd() * SHOPS.length),
        id = 1 + rnd() * 300;
      const way = shopFront(q, s, l, r, y, ground, trade, id);
      use(q, s, wall).under(-99, ground, 0.2, 0).front(l, r, Math.min(ground - 0.75, y + 2.95), ground, 0); // from behind the fascia up
      at = r - 0.03;
      kinds.push([l, r, trade, id, way]);
      i = j;
    } else if (i === door) {
      const half = Math.min(1.15, bw * 0.42),
        y = low(cx),
        head = Math.min(ground - 0.5, y + 3.35);
      plain(at, cx - half);
      use(q, s, wall).front(cx - half, cx + half, head, ground, 0);
      carriageDoor(q, s, cx, half, y, head);
      at = cx + half;
      kinds.push([cx - half, cx + half, -1]);
    } else {
      const half = s.wide / 2,
        y = low(cx),
        y0 = y + 1.02,
        y1 = Math.min(ground - 0.55, y0 + 2.15);
      plain(at, cx - half - 0.3);
      use(q, s, wall).under(cx, ground - 0.05, 0.2, half);
      pierced(q, cx - half - 0.3, cx + half + 0.3, y - 0.5, ground, cx, half, y0, y1);
      flat(q, s, 0, i, cx - half, cx + half, y0, y1, -REVEAL);
      use(q, s, KIND.trim).open();
      m.moulding(FILLET.map(([o, h]) => [o * 2.4, h]), y0 - 0.11, cx - half - 0.1, cx + half + 0.1);
      m.moulding(PLINTH.map(([o, h]) => [o, h - (h ? 0 : 0.5)]), y, cx - half - 0.3, cx + half + 0.3, 0, 0);
      if (s.seed < 0.6) q.iron.panel(PATTERN.bars, cx - half, cx + half, y0, y1 - y0, -0.06, { start: 0.1 });
      // Cellar light at the foot.
      m.use(KIND.dark, "#000000").front(cx - 0.36, cx + 0.36, y + 0.14, y + 0.42, 0.105);
      q.iron.panel(PATTERN.cellar, cx - 0.38, cx + 0.38, y + 0.12, 0.32, 0.112);
      at = cx + half + 0.3;
    }
  }
  plain(at, x1);
}

// --- The carved house ----------------------------------------------------------
function layout(s, L, first) {
  const margin = L > 7 ? 0.42 : L > 3 ? 0.16 : 0,
    n = L < 1.9 ? 0 : Math.max(1, Math.round((L - 2 * margin) / s.bay)),
    bw = n ? (L - 2 * margin) / n : L;
  return { n, bw, margin, wide: Math.min(s.wide, bw * 0.56), bays: [...Array(n).keys()].map((i) => margin + (i + 0.5) * bw), first };
}
function carved(q, s, p) {
  const { L, k0, k1, foot } = p,
    m = q.stone,
    { n, bw, margin, wide, bays } = p.plan,
    half = wide / 2;
  const wall = s.kind === "brick" ? KIND.brick : KIND.wall;
  const ends = [k0, k1];
  streetLevel(q, s, 0, L, bays, bw, p.door, foot, p.shops, p.kinds);
  use(q, s, KIND.trim).open();
  m.moulding(BELT, s.ground - 0.12, 0, L, ...ends);
  // Street names at the corners, both walls of one street agreeing.
  const street = Math.abs(Math.round((Math.atan2(p.tz, p.tx) * 8) / Math.PI)) % COUNT.plaque;
  if (L > 5 && k0) q.cards.card("plaque", street, 0.12, 0.92, s.ground + 0.38, s.ground + 0.72, 0.03);
  if (L > 5 && k1) q.cards.card("plaque", street, L - 0.92, L - 0.12, s.ground + 0.38, s.ground + 0.72, 0.03);
  for (let f = 1; f <= s.floors; f++) {
    const y = s.levels[f],
      top = s.levels[f + 1],
      h = top - y,
      balcony = s.balcony.has(f),
      over = f === s.floors ? 0.55 : s.balcony.has(f + 1) ? 0.78 : 0.11,
      kind = f <= s.boss ? KIND.bossage : wall,
      y0 = y + (balcony || f < 2 ? 0.04 : 0.1),
      y1 = y0 + (h - 0.1) * (s.kind === "deco" ? 0.66 : 0.755 + 0.03 * s.seed);
    use(q, s, kind).under(-99, top - 0.1, over, 0);
    if (!n) m.front(0, L, y, top, 0);
    else {
      m.front(0, margin, y, top, 0);
      m.front(L - margin, L, y, top, 0);
    }
    bays.forEach((cx, b) => {
      const a = cx - half,
        c = cx + half;
      use(q, s, kind).under(cx, top - 0.1, over, half);
      pierced(q, cx - bw / 2, cx + bw / 2, y, top, cx, half, y0, y1);
      flat(q, s, f, b + p.plan.first, a, c, y0, y1, -REVEAL);
      const noble = f === 2 || (f === 3 && s.floors > 4);
      use(q, s, KIND.trim).open();
      if (s.surround) {
        architrave(m, a, c, y0, y1, 0.15, 0.055, s.surround === 2 ? 0.05 : 0);
        if (s.surround === 2 && !(noble && s.hood)) bracket(q, cx, y1 + 0.17, 0.085, 0.12, 0.23);
      } else if (s.kind !== "deco") m.moulding(FILLET, y1 + 0.04, a - 0.08, c + 0.08);
      if (noble && s.hood) hood(q, s, a - 0.2, c + 0.2, y1 + 0.17, s.hood === "alternate" ? (b % 2 ? "arc" : "tri") : f === 2 ? s.hood : "flat", f);
      if (!balcony) {
        if (f > 1) m.moulding(FILLET.map(([o, v]) => [o * 2.2, v]), y0 - 0.11, a - 0.1, c + 0.1);
        q.iron.panel(s.guard, a, c, y0, s.kind === "deco" ? 0.75 : 0.88, -0.05, { start: 0.21 + b * 1.066 });
        m.use(KIND.iron, "#17191a").box(a, c, y0 + (s.kind === "deco" ? 0.75 : 0.88), y0 + (s.kind === "deco" ? 0.79 : 0.92), -0.075, -0.025);
        if (s.planted && rnd() < 0.2) windowBox(q, a + 0.05, c - 0.05, y0, 0.02);
      }
    });
    use(q, s, KIND.trim).open();
    if (balcony) balconyRun(q, s, y, L, k0, k1, bays, bw);
    else if (f > 1) m.moulding(f === 2 ? STRING : FILLET, y - 0.07, 0, L, ...ends);
    use(q, s, KIND.trim);
    if (s.quoins && L > 5)
      for (const [x, dir] of [[0, 1], [L, -1]])
        for (let v = y + 0.12, i = 0; v < top - 0.35; v += 0.42, i++) {
          const w = i % 2 ? 0.3 : 0.44,
            [a, c] = dir > 0 ? [x - (k0 ?? 0) * 0.035, x + w] : [x - w, x + (k1 ?? 0) * 0.035];
          m.front(a, c, v, v + 0.39, 0.035);
          m.side(dir > 0 ? c : a, v, v + 0.39, 0, 0.035, dir);
          m.level(a, c, 0, 0.035, v + 0.39, 1);
        }
  }
  cornice(q, s, L, k0, k1);
}
function windowBox(q, x0, x1, y, z) {
  q.stone.use(KIND.clay, pick(["#7b4a35", "#4b4f4c", "#8c8678"]), 0.3).box(x0, x1, y, y + 0.17, z, z + 0.18);
  const i = Math.floor(rnd() * COUNT.plant);
  for (const [d, tip] of [[0.05, -0.05], [0.13, 0.1]]) q.cards.card("plant", i, x0 - 0.05, x1 + 0.05, y + 0.1, y + 0.44, z + d, tip);
}
function balconyRun(q, s, y, L, k0, k1, bays, bw) {
  const m = q.stone,
    d = 0.78,
    a = k0 === null ? 0.12 : 0,
    b = k1 === null ? L - 0.12 : L;
  m.shade(0.45, 0.45, 0.7, 0.7);
  m.moulding(BALCONY(d).slice(0, 2), y, a, b, k0, k1);
  m.shade();
  m.moulding(BALCONY(d).slice(1), y, a, b, k0, k1);
  const at = bays.length ? [...bays.map((c) => c - bw / 2), bays.at(-1) + bw / 2] : [];
  for (const x of at) if (x > 0.2 && x < L - 0.2) bracket(q, x, y - 0.2, 0.1, d - 0.18, 0.62, SCROLL);
  const z = d - 0.09;
  q.iron.panel(s.iron, a, b, y, 0.98, z, { k0: k0 ?? 0, k1: k1 ?? 0 });
  if (k0 === null) q.iron.end(s.iron, a, y, 0.98, 0, z, -1);
  if (k1 === null) q.iron.end(s.iron, b, y, 0.98, 0, z, 1);
  m.use(KIND.iron, "#17191a").moulding([[z - 0.03, 0.97], [z + 0.03, 0.97], [z + 0.03, 1.01], [z - 0.03, 1.01]], y, a, b, k0, k1);
  if (s.planted) for (const c of bays) if (rnd() < 0.35) windowBox(q, c + bw / 2 - 0.5, c + bw / 2 + 0.4, y, z - 0.24);
}
function cornice(q, s, L, k0, k1) {
  const m = q.stone,
    line = CORNICES[s.cornice];
  use(q, s, KIND.trim).open().moulding(line, s.top - 0.02, 0, L, k0, k1);
  if (s.modillions) {
    const n = Math.round(L / 0.52);
    const [y0, y1, z] = s.cornice === 0 ? [0.2, 0.33, 0.46] : [0.14, 0.29, 0.36];
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * L) / n;
      m.shade(0.7).box(x - 0.075, x + 0.075, s.top + y0 - 0.02, s.top + y1, 0.12, z, "t");
    }
    m.shade();
  }
}

// --- Roofs -------------------------------------------------------------------
const RISE = 0.76; // share of the roof taken by the steep slope
function slopes(s) {
  const y = s.top + 0.7;
  return s.roof ? [[-0.12, y], [-0.2, y + 0.12], [-1.15, y + s.roof * RISE], [-3.6, y + s.roof]] : [[-0.05, y - 0.1], [-3.6, y]];
}
function sheet(m, line, L, k0, k1, from = 0) {
  let v = from;
  for (let i = 0; i < line.length - 1; i++) {
    const [z0, a] = line[i],
      [z1, b] = line[i + 1],
      len = Math.hypot(z1 - z0, b - a),
      p = [[-(k0 ?? 0) * z0, a, z0], [L + (k1 ?? 0) * z0, a, z0], [L + (k1 ?? 0) * z1, b, z1], [-(k0 ?? 0) * z1, b, z1]];
    m.put(p, [0, -(z1 - z0) / len, (b - a) / len], p.map(([x], j) => [x, v + (j > 1 ? len : 0)]));
    v += len;
  }
}
// Closes the end of a roof that no corner turns.
function gable(m, line, x, dir) {
  const back = line.at(-1)[0];
  for (let i = 0; i < line.length - 2; i++) {
    const [z0, a] = line[i],
      [z1, b] = line[i + 1],
      p = [[x, a, z0], [x, a, back], [x, b, back], [x, b, z1]];
    if (dir < 0) p.reverse();
    m.put(p, [dir, 0, 0], p.map(([, h, z]) => [z, h]));
  }
}
function roof(q, s, p, close) {
  const m = q.stone,
    { L, k0, k1 } = p,
    line = slopes(s),
    y = s.top + 0.7;
  if (!s.roof) {
    // Parapet and a flat roof behind it.
    use(q, s, KIND.trim).open().moulding([[-0.02, 0], [-0.02, 0.62], [0.05, 0.64], [0.05, 0.74], [-0.3, 0.74], [-0.3, 0]], s.top + 0.42, 0, L, k0, k1);
    m.use(KIND.zinc, "#737c80", s.seed);
    sheet(m, line, L, k0, k1);
    // Somebody up there keeps a garden.
    if (close && s.planted) for (let x = 0.8; x < L - 1.2; x += span(1.1, 2.4)) windowBox(q, x, x + 0.95, y + 0.02, -0.95);
    return;
  }
  m.open().use(s.covering, s.covering === KIND.zinc ? "#79838a" : "#4d535b", s.seed).tint(0.85 + 0.3 * s.seed);
  sheet(m, line.slice(0, 3), L, k0, k1);
  m.use(KIND.zinc, "#79838a", s.seed);
  sheet(m, line.slice(2), L, k0, k1, 9);
  m.use(KIND.render, RENDERS[1], s.seed);
  if (k0 === null) gable(m, line, 0, -1);
  if (k1 === null) gable(m, line, L, 1);
  if (!close) {
    m.use(KIND.zinc, "#8b9498", s.seed);
    return p.plan.bays.forEach((cx, b) => b % s.dormerStep || (m.box(cx - 0.6, cx + 0.6, y + 0.2, y + 1.95, -1, -0.24, "b"), flat(q, s, 9, b, cx - 0.42, cx + 0.42, y + 0.36, y + 1.7, -0.22, { cols: 2, rows: 3, transom: 1, kind: 0 })));
  }
  // Lead gutter at the eaves, zinc roll at the break.
  m.moulding([[0.52, -0.02], [0.6, 0.02], [0.6, 0.1], [0.55, 0.11], [0.5, 0.03], [-0.2, 0.05]], y - 0.03, 0, L, k0, k1);
  const [bz, by] = line[2];
  m.moulding([[bz + 0.05, -0.07], [bz + 0.1, 0], [bz + 0.07, 0.07], [bz - 0.05, 0.08]], by, 0, L, k0, k1);
  if (s.covering !== KIND.zinc && s.seed > 0.4) q.iron.panel(PATTERN.cresting, 0, L, by + 0.06, 0.46, bz, { k0: k0 ?? 0, k1: k1 ?? 0 });
  p.plan.bays.forEach((cx, b) => {
    if (b % s.dormerStep === 0) dormer(q, s, cx, y, b, line);
    else if (rnd() < 0.4) skylight(q, s, cx, line);
  });
}
function dormer(q, s, cx, y, b, line) {
  const m = q.stone,
    w = 0.44,
    y0 = y + 0.34,
    y1 = y0 + 1.42,
    z = -0.2,
    slopeAt = (h) => line[1][0] + ((h - line[1][1]) * (line[2][0] - line[1][0])) / (line[2][1] - line[1][1]),
    stone = s.dormer === "stone",
    o = w + (stone ? 0.2 : 0.12);
  const metal = () => m.open().use(KIND.zinc, "#8b9498", s.seed);
  if (stone) use(q, s, KIND.trim).open();
  else metal();
  m.front(cx - o, cx - w, y0 - 0.16, y1, z);
  m.front(cx + w, cx + o, y0 - 0.16, y1, z);
  m.front(cx - w, cx + w, y0 - 0.16, y0, z);
  m.front(cx - o, cx + o, y1, y1 + 0.14, z);
  m.shade(0.5, 1, 1, 0.5).side(cx - w, y0, y1, z - 0.1, z, 1);
  m.shade(1, 0.5, 0.5, 1).side(cx + w, y0, y1, z - 0.1, z, -1);
  m.shade(0.4).level(cx - w, cx + w, z - 0.1, z, y1, -1);
  m.shade();
  flat(q, s, 9, b, cx - w, cx + w, y0, y1, z - 0.1, { cols: 2, rows: 3, transom: 1, kind: ROOM.flat, w: 3, h: 2.3, open: rnd() < 0.07 });
  metal();
  for (const dir of [-1, 1]) {
    const x = cx + dir * o,
      lo = y0 - 0.16,
      hi = y1 + 0.14,
      p = dir > 0 ? [[x, lo, z], [x, lo, slopeAt(lo)], [x, hi, slopeAt(hi)], [x, hi, z]] : [[x, lo, slopeAt(lo)], [x, lo, z], [x, hi, z], [x, hi, slopeAt(hi)]];
    m.put(p, [dir, 0, 0], p.map(([, h, d]) => [d, h]));
  }
  // Hood: a low curve, a pediment or a full round.
  const n = stone ? 2 : 6,
    rise = stone ? 0.36 : s.dormer === "round" ? 0.42 : 0.17,
    e = o + 0.07,
    at = (i) => {
      const t = (i / n) * 2 - 1;
      return [cx + e * t, y1 + 0.13 + rise * (stone ? 1 - Math.abs(t) : Math.sqrt(Math.max(0, 1 - t * t * 0.98)))];
    };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(i),
      [bx, by] = at(i + 1),
      len = Math.hypot(bx - ax, by - ay),
      nx = -(by - ay) / len,
      ny = (bx - ax) / len;
    metal();
    m.put([[ax, ay, z + 0.1], [bx, by, z + 0.1], [bx, by, -1.6], [ax, ay, -1.6]], [nx, ny, 0], [[ax, 0], [bx, 0], [bx, 1.6], [ax, 1.6]]);
    if (stone) use(q, s, KIND.trim).open();
    m.put([[ax, y1 + 0.12, z + 0.02], [bx, y1 + 0.12, z + 0.02], [bx, by, z + 0.02], [ax, ay, z + 0.02]], [0, 0, 1], [[ax, y1], [bx, y1], [bx, by], [ax, ay]]);
    m.put([[ax, ay - 0.08, z + 0.1], [bx, by - 0.08, z + 0.1], [bx, by, z + 0.1], [ax, ay, z + 0.1]], [0, 0, 1], [[ax, ay], [bx, by], [bx, by + 0.1], [ax, ay + 0.1]]);
  }
  if (stone) use(q, s, KIND.trim).open().moulding(FILLET.map(([a, v]) => [a * 1.6 + z, v]), y0 - 0.18, cx - o, cx + o);
}
function skylight(q, s, cx, line) {
  const [[za, ya], [zb, yb]] = [line[1], line[2]],
    L = Math.hypot(yb - ya, zb - za),
    n = [0, (za - zb) / L, (yb - ya) / L],
    at = (x, t, up) => [x, ya + (yb - ya) * t + n[1] * up, za + (zb - za) * t + n[2] * up];
  const m = q.stone.use(KIND.zinc, "#5d666b", s.seed),
    [a, b, c, d] = [at(cx - 0.36, 0.42, 0.03), at(cx + 0.36, 0.42, 0.03), at(cx + 0.36, 0.72, 0.03), at(cx - 0.36, 0.72, 0.03)];
  m.put([a, b, c, d], n, [a, b, c, d]);
}
// The fire wall between two roofs, and the stack of flues that climbs it.
function partyStack(q, s, x, close, deep = 1) {
  const m = q.stone,
    line = slopes(s),
    w = 0.17,
    top = line.at(-1)[1] + span(0.9, 1.9),
    brick = rnd() < 0.4,
    z0 = -1.3 - 0.4 * s.seed,
    z1 = z0 - span(1.9, 3) * deep;
  if (s.roof && close) {
    m.open().use(KIND.render, pick(RENDERS), s.seed);
    const lift = 0.3;
    for (let i = 0; i < line.length - 1; i++) {
      const [a, ya] = line[i],
        [b, yb] = line[i + 1],
        c = [[x + w, ya - 0.4, a + 0.1], [x + w, yb - 0.4, b + 0.1], [x + w, yb + lift, b + 0.1], [x + w, ya + lift, a + 0.1]],
        len = Math.hypot(a - b, yb - ya);
      m.put(c, [1, 0, 0], c.map(([, h, d]) => [d, h]));
      const e = [[x - w, yb - 0.4, b + 0.1], [x - w, ya - 0.4, a + 0.1], [x - w, ya + lift, a + 0.1], [x - w, yb + lift, b + 0.1]];
      m.put(e, [-1, 0, 0], e.map(([, h, d]) => [d, h]));
      const t = [[x - w, ya + lift, a + 0.1], [x + w, ya + lift, a + 0.1], [x + w, yb + lift, b + 0.1], [x - w, yb + lift, b + 0.1]];
      m.put(t, [0, (a - b) / len, (yb - ya) / len], t.map(([h, , d]) => [h, d]));
    }
    m.front(x - w, x + w, line[0][1] - 0.4, line[0][1] + 0.3, line[0][0] + 0.1);
  }
  const base = s.roof ? s.top + 1.2 : s.top + 0.3;
  m.open().use(brick ? KIND.brick : KIND.render, brick ? "#8f5a44" : pick(RENDERS), rnd()).box(x - 0.27, x + 0.27, base, top, z1, z0, "b");
  use(q, s, KIND.trim, 0.9).box(x - 0.34, x + 0.34, top, top + 0.12, z1 - 0.07, z0 + 0.07);
  const n = Math.round((z0 - z1) / 0.36);
  for (let i = 0; i < n; i++) {
    const h = span(0.4, 0.75),
      z = z0 - 0.16 - ((z0 - z1 - 0.3) * i) / Math.max(1, n - 1);
    m.use(KIND.clay, pick(["#a4573a", "#b06a48", "#8d4a35", "#7d6d5d"]), rnd()).under(0, top + 0.12 + h, 0, 0);
    if (close) m.shaft(x + span(-0.03, 0.03), z, top + 0.12, [[0.12, 0], [0.1, h * 0.85], [0.125, h * 0.87], [0.115, h]], 6, rnd());
    else if (i % 2 === 0) m.box(x - 0.1, x + 0.1, top + 0.1, top + 0.1 + h, z - 0.1, z + 0.1, "b");
    m.open();
  }
  if (close && rnd() < 0.3) aerial(q, x, top, (z0 + z1) / 2);
}
function aerial(q, x, y, z) {
  const m = q.stone.use(KIND.iron, "#5d6163"),
    h = span(1.4, 2.4);
  m.box(x - 0.018, x + 0.018, y, y + h, z - 0.018, z + 0.018, "b");
  for (let i = 0; i < 7; i++) m.box(x - 0.5 + i * 0.16, x - 0.485 + i * 0.16, y + h - 0.2, y + h - 0.18, z - 0.32 + i * 0.03, z + 0.32 - i * 0.03, "b");
  m.box(x - 0.52, x + 0.5, y + h - 0.21, y + h - 0.18, z - 0.012, z + 0.012, "b");
}
function downpipe(q, s, x, foot) {
  const m = q.stone.open().use(KIND.zinc, "#7d868a", s.seed),
    low = foot(x);
  m.shaft(x, 0.1, low + 1.9, [[0.05, 0], [0.05, s.top - low - 1.7]], 6);
  m.use(KIND.iron, "#34383a").shaft(x, 0.1, low - 0.1, [[0.066, 0], [0.066, 1.95], [0.08, 1.96], [0.08, 2.06]], 6);
  for (let y = low + 4.5; y < s.top; y += 3) m.box(x - 0.075, x + 0.075, y, y + 0.05, 0, 0.16);
}

// --- The plain house, for a distance ---------------------------------------------
function plainHouse(q, s, p) {
  const { L, k0, k1, foot } = p,
    { bays, wide } = p.plan,
    m = q.stone,
    wall = s.kind === "brick" ? KIND.brick : KIND.wall,
    low = Math.min(foot(0), foot(L)) - 0.5;
  use(q, s, s.kind === "deco" ? KIND.wall : KIND.bossage).open().front(0, L, low, s.ground, 0);
  for (const [a, b, trade, id] of p.kinds) {
    const y = foot((a + b) / 2);
    if (trade < 0) m.use(KIND.paint, s.door, s.seed).front(a, b, y, y + 3.2, 0.03);
    else {
      m.use(KIND.paint, WOOD[trade], s.seed).box(a, b, y, y + 3.3, 0, 0.16, "b");
      q.cards.card("sign", trade, Math.max(a, (a + b) / 2 - 2.8) + 0.15, Math.min(b, (a + b) / 2 + 2.8) - 0.15, y + 2.78, y + 3.2, 0.19);
      q.glass.window(a + 0.2, b - 0.2, y + 0.55, y + 2.7, 0.2, { kind: ROOM.shop, seed: id, w: Math.max(4, b - a), h: 3.1, x: 0.2, y: 0.5, cols: Math.max(1, Math.round((b - a) / 1.6)), rows: 1, paint: WOOD[trade], type: SHOPS[trade][0] });
    }
  }
  use(q, s, KIND.trim).moulding([[0, 0], [0.18, 0.04], [0.18, 0.27], [0, 0.32]], s.ground - 0.12, 0, L, k0, k1);
  for (let f = 1; f <= s.floors; f++) {
    const y = s.levels[f],
      top = s.levels[f + 1],
      h = top - y,
      balcony = s.balcony.has(f),
      y0 = y + 0.08,
      y1 = y0 + (h - 0.1) * (s.kind === "deco" ? 0.66 : 0.77);
    use(q, s, f <= s.boss ? KIND.bossage : wall).under(-99, top - 0.1, f === s.floors ? 0.55 : s.balcony.has(f + 1) ? 0.78 : 0.11, 0).front(0, L, y, top, 0);
    bays.forEach((cx, b) => flat(q, s, f, b, cx - wide / 2, cx + wide / 2, y0, y1, 0.03));
    use(q, s, KIND.trim).open();
    if (balcony) {
      m.moulding([[0, -0.24], [0.76, -0.16], [0.78, 0], [0, 0]], y, 0, L, k0, k1);
      q.iron.panel(s.iron, 0, L, y, 0.98, 0.69, { k0: k0 ?? 0, k1: k1 ?? 0 });
    } else {
      if (f > 1) m.moulding([[0, 0], [0.1, 0.05], [0, 0.16]], y - 0.07, 0, L, k0, k1);
    }
  }
  m.moulding([[0, 0], [0.2, 0.28], [0.56, 0.34], [0.64, 0.68], [0, 0.76]], s.top - 0.02, 0, L, k0, k1);
}

// --- From the survey to houses ------------------------------------------------------
const TURN = (3 * Math.PI) / 180;
// Drop the surveyor's needless points, then push every street edge out to the face of the wall.
export function outline(ring, front) {
  let pts = ring.map(([x, z], i) => ({ x, z, front: front.includes(i) }));
  pts = pts.filter((p, i) => Math.hypot(p.x - pts[(i + 1) % pts.length].x, p.z - pts[(i + 1) % pts.length].z) > 0.12);
  const dir = (a, b) => Math.atan2(b.z - a.z, b.x - a.x),
    len = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
  for (let i = 0; i < pts.length && pts.length > 4; i++) {
    const a = pts[(i + pts.length - 1) % pts.length],
      b = pts[i],
      c = pts[(i + 1) % pts.length],
      turn = Math.abs(((dir(b, c) - dir(a, b) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (turn > TURN || (a.front !== b.front && len(a, b) > 1.5 && len(b, c) > 1.5)) continue;
    a.front ||= b.front;
    pts.splice(i--, 1);
  }
  // Short returns between two street edges are street too.
  const n = pts.length;
  pts.forEach((p, i) => {
    if (!p.front && len(p, pts[(i + 1) % n]) < 2.6 && pts[(i + n - 1) % n].front && pts[(i + 1) % n].front) p.front = true;
  });
  const line = pts.map((p, i) => {
    const b = pts[(i + 1) % n],
      L = len(p, b),
      dx = (b.x - p.x) / L,
      dz = (b.z - p.z) / L,
      o = p.front ? FACE : 0;
    return { x: p.x - dz * o, z: p.z + dx * o, dx, dz };
  });
  return pts.map((p, i) => {
    const a = line[(i + n - 1) % n],
      b = line[i],
      det = a.dx * b.dz - a.dz * b.dx;
    let x = b.x,
      z = b.z;
    if (Math.abs(det) > 0.05) {
      const t = ((b.x - a.x) * b.dz - (b.z - a.z) * b.dx) / det;
      x = a.x + a.dx * t;
      z = a.z + a.dz * t;
    }
    if (Math.hypot(x - p.x, z - p.z) > 1.6) [x, z] = [p.x, p.z];
    return { x, z, front: p.front };
  });
}
export const inside = (ring, x, z) => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [u, v] = ring[i],
      [a, b] = ring[j];
    if (v > z !== b > z && x < ((a - u) * (z - v)) / (b - v) + u) on = !on;
  }
  return on;
};
// How far a moulding runs on at the corner between two walls, per metre of its depth.
export function mitre(p, q) {
  const turn = -Math.atan2(q.tz * p.tx - q.tx * p.tz, q.tx * p.tx + q.tz * p.tz);
  return Math.abs(turn) < 2.1 ? Math.tan(turn / 2) : null;
}
// Builds every street wall and hands back its shops: where each one stands, which way it
// looks, where its door is and what it puts on the pavement.
export function streetWalls(town, buildings) {
  const plots = buildings.filter((b) => !b[3]),
    shops = [];
  for (const [h, ring, front] of plots) {
    const pts = outline(ring, front),
      n = pts.length;
    const side = (i) => {
      const a = pts[i],
        b = pts[(i + 1) % n],
        L = Math.hypot(b.x - a.x, b.z - a.z);
      return { a, b, L, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L, front: a.front };
    };
    const sides = pts.map((_, i) => side(i));
    // An island block has no first house: its last one is the first again, round the corner.
    const island = sides.every((s) => s.front),
      start = island ? 0 : Math.max(0, sides.findIndex((s, i) => s.front && !sides[(i + n - 1) % n].front));
    // Pieces of street front in order, changing style only along a straight run.
    const pieces = [];
    let style = null;
    for (let j = 0; j < n; j++) {
      const i = (start + j) % n,
        s = sides[i],
        before = sides[(i + n - 1) % n],
        after = sides[(i + 1) % n];
      if (!s.front) {
        style = null;
        continue;
      }
      const closing = island && j === n - 1,
        cuts = Math.max(closing ? 2 : 1, s.L > 25 ? Math.round(s.L / span(14, 19)) : 1);
      let at = 0;
      for (let c = 0; c < cuts; c++) {
        const to = c === cuts - 1 ? s.L : (s.L * (c + 1 + span(-0.16, 0.16))) / cuts,
          fresh = !style || c > 0;
        if (closing && c === cuts - 1) style = pieces[0].style;
        else if (fresh) style = Object.assign(makeStyle(h + span(-0.7, 0.4), style), { pieces: [] });
        const piece = {
          style,
          x: s.a.x + s.tx * at,
          z: s.a.z + s.tz * at,
          tx: s.tx,
          tz: s.tz,
          L: to - at,
          k0: c === 0 && before.front && (island || j) ? mitre(before, s) : null,
          k1: c === cuts - 1 && after.front && (island || j < n - 1) ? mitre(s, after) : null,
        };
        style.pieces.push(piece);
        pieces.push(piece);
        at = to;
      }
    }
    for (const p of new Set(pieces.map((p) => p.style))) house(town, p, shops);
    otherWalls(town, sides, h, plots, ring);
    cap(town, pts, pts.reduce((a, p) => a + groundHeight(p.x, p.z), 0) / n + h - (pieces.length ? 1.1 : 0));
  }
  return shops;
}
function house(town, s, shops) {
  const outside = (p, x) => groundHeight(p.x + p.tx * x - p.tz * 0.5, p.z + p.tz * x + p.tx * 0.5);
  let sum = 0,
    len = 0;
  for (const p of s.pieces)
    for (const t of [0.1, 0.5, 0.9]) {
      sum += outside(p, p.L * t) * p.L;
      len += p.L;
    }
  const level = sum / len;
  let bay = 0;
  const longest = s.pieces.reduce((a, b) => (b.L > a.L ? b : a));
  s.pieces.forEach((p, i) => {
    p.foot = (x) => outside(p, Math.min(p.L, Math.max(0, x))) - level;
    p.plan = layout(s, p.L, bay);
    bay += p.plan.n + 1;
    p.kinds = [];
    p.door = p === longest && p.plan.n > 1 ? Math.floor(p.plan.n / 2) : -1;
    const midX = p.x + (p.tx * p.L) / 2,
      midZ = p.z + (p.tz * p.L) / 2,
      busy = Math.hypot(midX, midZ - 130) < 105 ? 0.86 : 0.42;
    const trade = s.shops < busy && s.ground > 3.5;
    p.shops = p.plan.bays.map((_, b) => trade && b !== p.door && p.plan.bw > 1.9);
    const { near, far } = town.at(midX, midZ);
    for (const kit of [near, far]) for (const f of Object.values(kit)) f.at(p.x, level, p.z, p.tx, p.tz);
    // Glazing must match in both versions, so both start from the same dice.
    const dice = seed;
    carved(near, s, p);
    roof(near, s, p, true);
    if (i === s.pieces.length - 1 && p.k1 === null) {
      partyStack(near, s, p.L, true);
      downpipe(near, s, p.L - 0.14, p.foot);
    }
    if (i === 0 && p.k0 === null && p.L > 9) partyStack(near, s, 0.2, true, 0.7);
    for (const [a, b, trade, , way] of p.kinds) {
      if (trade < 0) continue;
      const at = (a + b) / 2,
        out = 0.16;
      shops.push({ x: p.x + p.tx * at - p.tz * out, y: level + p.foot(at), z: p.z + p.tz * at + p.tx * out, nx: -p.tz, nz: p.tx, ry: -Math.atan2(p.tz, p.tx), w: b - a, along: at, door: way, name: OUTSIDE[trade] });
    }
    const next = seed;
    seed = dice;
    plainHouse(far, s, p);
    roof(far, s, p, false);
    if (i === s.pieces.length - 1 && p.k1 === null) partyStack(far, s, p.L, false);
    seed = next;
  });
}
// Everything the survey does not call a street front. Hidden party walls are left out;
// walls over open ground get plain windows; walls over a lower neighbour show their flues.
function otherWalls(town, sides, h, plots, own) {
  for (const s of sides) {
    if (s.front || s.L < 0.3) continue;
    const mx = (s.a.x + s.b.x) / 2,
      mz = (s.a.z + s.b.z) / 2,
      over = (d) => plots.find(([, ring]) => ring !== own && inside(ring, mx - s.tz * d, mz + s.tx * d)),
      next = over(0.9);
    if (next && next[0] >= h - 0.5) continue;
    const g = groundHeight(mx, mz),
      open = !next && ![3, 6, 9].some(over),
      dice = seed;
    for (const [level, kit] of Object.entries(town.at(mx, mz))) {
      seed = dice;
      for (const f of Object.values(kit)) f.at(s.a.x, g, s.a.z, s.tx, s.tz);
      const m = kit.stone,
        plaster = pick(RENDERS),
        worn = rnd();
      if (open && s.L > 4) {
        rear(kit, s.L, h, plaster, worn, level === "near");
        continue;
      }
      m.use(KIND.render, plaster, worn).under(-9, h + 0.2, 0.1, 0).front(0, s.L, -3, h + 0.2, 0);
      m.open().use(KIND.zinc, "#7d868a").box(0, s.L, h + 0.18, h + 0.26, -0.5, 0.06);
      if (s.L > 6 && h > 10) flues(m, s.L, next ? next[0] : h * 0.4, h, plaster, worn, level === "near");
    }
  }
}
function rear(q, L, height, plaster, worn, close) {
  const m = q.stone,
    slope = height > 14 ? 3.1 : 0,
    h = height - slope,
    floors = Math.max(1, Math.round((h - 1) / 3.15)),
    n = Math.round(L / span(2.6, 3.3)),
    paint = pick(SASHES),
    id = rnd() * 300,
    line = slopes({ top: h - 0.65, roof: slope });
  m.use(KIND.render, plaster, worn).under(-9, h, 0.2, 0).front(0, L, -3, h + 0.05, 0).open();
  if (slope) {
    gable(m, line, 0, -1);
    gable(m, line, L, 1);
  }
  m.use(KIND.zinc, "#79838a", worn);
  sheet(m, line, L, null, null);
  if (slope) for (let b = 1; b < n; b += 3) {
    const x = ((b + 0.5) * L) / n;
    m.use(KIND.zinc, "#8b9498", worn).box(x - 0.6, x + 0.6, h + 0.3, h + 1.95, -1, -0.24, "b");
    q.glass.window(x - 0.42, x + 0.42, h + 0.45, h + 1.75, -0.22, { seed: 1 + ((id + b * 3.3) % 290), cols: 2, rows: 3, paint });
  }
  m.use(KIND.trim, "#cfc6b2", 0.4);
  m.moulding([[0, 0], [0.16, 0.07], [0.16, 0.24], [0, 0.28]], h - 0.1, 0, L);
  m.moulding([[0, 0], [0.06, 0.03], [0.06, 0.14], [0, 0.17]], h / floors - 0.1, 0, L);
  for (let f = 0; f < floors; f++)
    for (let b = 0; b < n; b++) {
      const x = ((b + 0.5) * L) / n,
        y = 0.9 + (f * (h - 0.4)) / floors,
        w = b % 4 === 2 ? 0.4 : 0.6;
      if (close) m.use(KIND.trim, "#cfc6b2", 0.4).box(x - w - 0.12, x + w + 0.12, y - 0.1, y, 0, 0.1).front(x - w - 0.12, x + w + 0.12, y, y + 2.1, 0.012);
      q.glass.window(x - w, x + w, y, y + 1.98, 0.02, { seed: 1 + ((id + f * 13.7 + b * 5.3) % 290), kind: rnd() < 0.2 ? ROOM.closed : ROOM.flat, cols: 2, rows: 3, paint });
    }
  if (close) for (const x of [L * 0.03 + 0.2, L * 0.62]) m.use(KIND.zinc, "#6f787c", 0.4).shaft(x, 0.09, 0, [[0.055, 0], [0.055, h]], 5);
}
function flues(m, L, low, h, plaster, worn, close) {
  for (let i = 0; i < Math.round(L / 5.5); i++) {
    const x = span(1.4, L - 1.4),
      w = span(0.35, 0.8),
      foot = Math.max(0, low - 1) + rnd() * 3,
      top = h + span(1.2, 2.4);
    m.use(rnd() < 0.35 ? KIND.brick : KIND.render, rnd() < 0.35 ? "#8f5a44" : plaster, (worn + 0.31) % 1).under(-9, top, 0.05, 0);
    m.box(x - w, x + w, foot, top, -0.4, 0.13, "b");
    m.use(KIND.trim, "#bdb39d", 0.3).box(x - w - 0.06, x + w + 0.06, top, top + 0.1, -0.46, 0.19);
    if (close) for (let k = -w + 0.18; k < w; k += 0.32) m.use(KIND.clay, "#a4573a", rnd()).under(0, top + 0.6, 0, 0).shaft(x + k, -0.14, top + 0.1, [[0.11, 0], [0.09, 0.42], [0.11, 0.5]], 6).open();
  }
}
export function cap(town, pts, top) {
  const shape = pts.map((p) => new THREE.Vector2(p.x, p.z)),
    cx = shape.reduce((a, p) => a + p.x, 0) / shape.length,
    cz = shape.reduce((a, p) => a + p.y, 0) / shape.length;
  for (const kit of Object.values(town.at(cx, cz))) {
    const m = kit.stone.at(0, top, 0, 1, 0).open().use(KIND.zinc, "#7d868a", 0.4);
    for (const triangle of THREE.ShapeUtils.triangulateShape(shape, [])) {
      const [a, b, c] = triangle.map((i) => shape[i]);
      const p = ((b.y - a.y) * (c.x - a.x) > (b.x - a.x) * (c.y - a.y) ? [a, b, c, c] : [c, b, a, a]).map((v) => [v.x, 0, v.y]);
      m.put(p, [0, 1, 0], p.map(([x, , z]) => [x, z]));
    }
  }
}
