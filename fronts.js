import { skin, shade } from "./kit.js";
import { cellarGrille } from "./trades.js";
// Haussmann street fronts from the kit: recessed casements, string courses,
// running balconies on the second and top floors, mansard, dormers, stacks.
// detail 2 is ridden past, detail 1 is only ever seen from across a junction.
let seed = 1853;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const pick = (a) => a[Math.floor(rand() * a.length)];
const iron = skin("#22211f", { layer: "railing", rough: 1.1, metal: 0.4, foot: false }),
  bar = skin("#1e1d1c", { rough: 1, metal: 0.4 }),
  zinc = skin("#8f999f", { layer: "zinc", metal: 0.35, foot: false }),
  slate = skin("#7f868d", { layer: "slate", foot: false }),
  brick = skin("#d9c3ad", { layer: "brick", foot: false }),
  pot = skin("#b0603e", { layer: "render", foot: false }),
  kerbStone = skin("#a49c8d", { layer: "render" });
const PAINTS = ["#1f3b2e", "#4a1b20", "#1b2c42", "#23211f", "#59432a", "#2f4b47", "#c9bfa8", "#6b2f24"].map((c) => skin(c, { rough: 0.8 }));
const CLOTHS = [["#7c2024", "#efe5d0"], ["#1f4a37", "#1f4a37"], ["#26406a", "#ece4d2"], ["#8a3b22", "#8a3b22"], ["#c9a24a", "#f1e8d3"]].map((pair) =>
  pair.map((c) => skin(c, { layer: "canvas", foot: false }))
);
const cellOf = (k, n = 2, inset = 0.004) => {
  const i = k % n,
    j = Math.floor(k / n);
  return [i / n + inset, 1 - (j + 1) / n + inset, (i + 1) / n - inset, 1 - j / n - inset];
};
const flat = (K, s, x0, x1, y0, y1, z, cell) => K.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], cell);
const wall = (K, s, x0, x1, y0, y1, z) =>
  x1 - x0 > 0.01 && y1 - y0 > 0.01 && flat(K, s, x0, x1, y0, y1, z, [x0 / s.tile, y0 / s.tile, x1 / s.tile, y1 / s.tile]);
// Moulding run along x, its profile given as [out, up].
function moulding(K, s, profile, x0, x1, y, z = 0) {
  for (let i = 0; i < profile.length - 1; i++) {
    const [a, b] = profile[i],
      [c, d] = profile[i + 1];
    K.quad(s, [x0, y + b, z + a], [x1, y + b, z + a], [x1, y + d, z + c], [x0, y + d, z + c], [x0 / s.tile, 0, x1 / s.tile, 0.12]);
  }
}
const CORNICE = [[0, 0], [0.12, 0.02], [0.14, 0.2], [0.34, 0.3], [0.62, 0.36], [0.68, 0.56], [0.72, 0.62], [0, 0.66]],
  STRING = [[0, 0], [0.1, 0.03], [0.12, 0.16], [0, 0.2]];

function casement(K, stone, trim, x0, x1, y0, y1, deep, detail) {
  const lit = rand(),
    glass = skin("#ffffff", { layer: "windows", glow: lit < 0.3 ? 0.35 + lit : 0, foot: false });
  flat(K, glass, x0, x1, y0, y1, -deep, cellOf(Math.floor(rand() * 4)));
  K.quad(stone, [x0, y0, 0], [x0, y0, -deep], [x0, y1, -deep], [x0, y1, 0]);
  K.quad(stone, [x1, y0, -deep], [x1, y0, 0], [x1, y1, 0], [x1, y1, -deep]);
  K.quad(stone, [x0, y1, -deep], [x1, y1, -deep], [x1, y1, 0], [x0, y1, 0]);
  K.quad(stone, [x0, y0, 0], [x1, y0, 0], [x1, y0, -deep], [x0, y0, -deep]);
  if (detail < 2) return;
  K.inside(true, () => {
    K.span(trim, x0 - 0.15, x0, y0, y1 + 0.15, -0.02, 0.055, 0);
    K.span(trim, x1, x1 + 0.15, y0, y1 + 0.15, -0.02, 0.055, 0);
    K.span(trim, x0, x1, y1, y1 + 0.15, -0.02, 0.055, 0);
  });
}
function guard(K, x0, x1, y, z, h = 0.95) {
  K.both(iron, [x0, y, z], [x1, y, z], [x1, y + h, z], [x0, y + h, z], [0, 0, Math.max(1, Math.round(x1 - x0)), 1]);
}
export function awning(K, x0, x1, y = 2.95, reach = 1.5, cloth = pick(CLOTHS)) {
  // Cloth between two arms: it sags a little, its scalloped skirt hangs free.
  const n = Math.max(4, Math.round((x1 - x0) / 0.3)),
    w = (x1 - x0) / n,
    drop = 0.62;
  for (let i = 0; i < n; i++) {
    const s = cloth[i % 2],
      a = x0 + i * w,
      b = a + w;
    const f = (u, v) => [a + (b - a) * u, y - drop * v - 0.05 * Math.sin(v * Math.PI), 0.1 + reach * v];
    K.drape(s, (u, v) => f(u, 1 - v), 1, 3);
    K.drape(shade(s, 0.72), f, 1, 3);
    const z = 0.1 + reach,
      top = y - drop;
    for (const [k0, k1, d0, d1] of [[0, 0.5, 0.17, 0.24], [0.5, 1, 0.24, 0.17]])
      K.both(s, [a + w * k0, top - d0, z + 0.01], [a + w * k1, top - d1, z + 0.01], [a + w * k1, top, z], [a + w * k0, top, z]);
  }
  K.tube(bar, [[x0, y - drop, reach + 0.1], [x1, y - drop, reach + 0.1]], 0.022, 5);
  K.box(shade(cloth[0], 0.8), x1 - x0 + 0.06, 0.15, 0.17, (x0 + x1) / 2, y + 0.04, 0.09);
  for (const x of [x0 + 0.06, x1 - 0.06]) K.tube(bar, [[x, y - 0.55, 0.05], [x, y - 0.42, reach * 0.55], [x, y - drop, reach + 0.08]], 0.016, 5);
}
function shopfront(K, x0, x1, ground, detail, glaze) {
  const paint = pick(PAINTS),
    dark = shade(paint, 0.8),
    top = ground - 0.62,
    w = x1 - x0,
    name = Math.floor(rand() * 8),
    sign = skin("#ffffff", { layer: name < 4 ? "signsA" : "signsB", glow: 0.22, foot: false });
  K.span(paint, x0, x1, top, ground - 0.06, -0.14, 0.12, detail > 1 ? 0.02 : 0);
  const half = Math.min(w / 2 - 0.12, 1.75);
  flat(K, sign, (x0 + x1) / 2 - half, (x0 + x1) / 2 + half, top + 0.06, ground - 0.13, 0.126, [0.01, 1 - ((name % 4) + 1) / 4 + 0.02, 0.99, 1 - (name % 4) / 4 - 0.02]);
  const doorAt = rand() < 0.5 ? x0 + 0.2 : x1 - 1.2,
    sill = 0.5;
  K.quad(skin("#ffffff", { layer: "doors", glow: 0.5 }), [doorAt, 0.03, -0.39], [doorAt + 1, 0.03, -0.39], [doorAt + 1, 2.45, -0.39], [doorAt, 2.45, -0.39], [0.51, 0.02, 0.99, 0.98]);
  for (const x of [x0 + 0.09, x1 - 0.09, doorAt, doorAt + 1]) K.span(paint, x - 0.09, x + 0.09, 0, top, -0.3, 0.06, 0);
  K.span(dark, doorAt, doorAt + 1, 2.45, 2.55, -0.44, -0.2, 0);
  const runs = [[x0 + 0.18, doorAt - 0.09], [doorAt + 1.09, x1 - 0.18]].filter(([a, b]) => b - a > 0.5);
  runs.push([doorAt, doorAt + 1, 2.55]);
  for (const [a, b, from = sill] of runs) {
    if (from === sill) {
      K.span(paint, a, b, 0, sill, -0.26, 0.02, 0);
      K.span(dark, a + 0.12, b - 0.12, 0.12, sill - 0.12, 0.02, 0.035, 0);
    }
    if (glaze) glaze(a, b, from, top, -0.17, w);
    else flat(K, skin("#ffffff", { layer: "shops", glow: 0.42, foot: false }), a, b, from, top, -0.17, cellOf(Math.floor(rand() * 4)));
  }
  K.slab(dark, x0, x1, 0, top, -0.4);
  return { x: (x0 + x1) / 2, w, name, door: doorAt + 0.5 };
}
function entrance(K, stone, trim, x, ground, detail) {
  // Street door up a worn step, bracketed by the lamps that find the lock.
  const w = 1.25,
    h = ground - 0.7,
    paint = pick(PAINTS);
  K.quad(shade(paint, 1.25), [x - w, 0, -0.34], [x + w, 0, -0.34], [x + w, h, -0.34], [x - w, h, -0.34]);
  K.quad({ ...paint, ...{ s: skin("#fff", { layer: "doors" }).s } }, [x - w, 0.02, -0.33], [x + w, 0.02, -0.33], [x + w, h * 0.8, -0.33], [x - w, h * 0.8, -0.33], [0.004, 0.004, 0.496, 0.996]);
  flat(K, skin("#ffffff", { layer: "windows", glow: 0.7 }), x - w, x + w, h * 0.82, h, -0.32, cellOf(1));
  for (const s of [-1, 1]) {
    K.quad(stone, [x + s * w, 0, s < 0 ? 0 : -0.34], [x + s * w, 0, s < 0 ? -0.34 : 0], [x + s * w, h, s < 0 ? -0.34 : 0], [x + s * w, h, s < 0 ? 0 : -0.34]);
    K.span(trim, x + s * (w + 0.13) - 0.13, x + s * (w + 0.13) + 0.13, 0, h + 0.2, -0.02, 0.09, 0);
  }
  K.span(trim, x - w - 0.34, x + w + 0.34, h + 0.2, h + 0.42, -0.02, 0.2, 0.02);
  K.span(kerbStone, x - w - 0.05, x + w + 0.05, -0.1, 0.1, -0.36, 0.16, 0.03);
  if (detail > 1) wallLamp(K, x - w - 0.75, 2.75);
  return { x, w };
}
function wallLamp(K, x, y, z = 0) {
  K.inside(true, () => {
    K.box(bar, 0.1, 0.26, 0.03, x, y, z + 0.02);
    K.tube(bar, [[x, y - 0.05, z + 0.02], [x, y + 0.12, z + 0.12], [x, y + 0.2, z + 0.27], [x, y + 0.1, z + 0.32]], 0.012, 5);
    K.lathe(bar, [[0.02, 0.06], [0.12, 0], [0.125, -0.03]], 8, x, y + 0.06, z + 0.32);
    K.lathe(skin("#fff1d8", { glow: 1, rough: 0.5, foot: false }), [[0.07, 0.03], [0.095, -0.08], [0.06, -0.2], [0, -0.22]], 8, x, y + 0.03, z + 0.32);
  });
}
// (x, z) to (u, v) walking with the street on the left hand, h to the ridge.
// The plain rendered back of a house, for the few that can be seen from behind.
function courtyard(K, half, h, deep, n, floors, ground, storey) {
  const render = skin(pick(["#d8cfbd", "#cfc4b0", "#ddd3c2"]), { layer: "render", scale: 0.8 }),
    glass = (lit) => skin("#ffffff", { layer: "windows", glow: lit ? 0.5 : 0, foot: false }),
    back = (s, x0, x1, y0, y1, z, cell) => K.quad(s, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], cell);
  back(render, -half, half, -3, h, -deep, [0, 0, (2 * half) / render.tile, (h + 3) / render.tile]);
  for (let i = 0; i < n; i += 1 + (rand() < 0.3))
    for (let f = 0; f <= floors; f++) {
      if (rand() < 0.12) continue;
      const x = -half + ((i + 0.5) * 2 * half) / n,
        y = f ? ground + (f - 1) * storey + 0.75 : 1.3;
      back(shade(render, 1.12), x - 0.64, x + 0.64, y - 0.12, y + 1.72, -deep - 0.02);
      back(glass(rand() < 0.2), x - 0.5, x + 0.5, y, y + 1.6, -deep - 0.04, cellOf(Math.floor(rand() * 4)));
    }
}
export function front(K, x, z, u, v, { h, y = 0, detail = 2, out = 0, shops = 0.6, deep = 0, rear = false, glaze } = {}) {
  const L = Math.hypot(u - x, v - z),
    ry = -Math.atan2(v - z, u - x),
    nx = -(v - z) / L,
    nz = (u - x) / L;
  K.push((x + u) / 2 + nx * out, y, (z + v) / 2 + nz * out, ry);
  K.ground = y;
  const tone = pick(["#f3e8d5", "#eadfca", "#efe4cf", "#e0d6c4", "#f6eee0", "#e9d9bd"]),
    stone = skin(tone, { layer: "ashlar" }),
    trim = skin(tone, { layer: "render", scale: 0.8 }),
    half = L / 2,
    ground = 4.15 + rand() * 0.4,
    attic = h > 13 ? 3.3 + rand() * 0.9 : 0.5,
    floors = Math.max(1, Math.round((h - attic - ground) / 3.12)),
    storey = (h - attic - ground - 0.66) / floors,
    top = ground + floors * storey,
    n = Math.max(1, Math.round(L / (2.75 + rand() * 0.35))),
    bay = L / n,
    ww = Math.min(1.22, bay * 0.5),
    found = { shops: [], doors: [] };
  // Street level: shops in runs of one or two bays, one door, grilled windows.
  const doorBay = n > 2 ? 1 + Math.floor(rand() * (n - 2)) : -1;
  for (let b = 0; b < n; ) {
    const x0 = -half + b * bay,
      cx = x0 + bay / 2;
    if (b === doorBay) {
      found.doors.push(entrance(K, stone, trim, cx, ground, detail));
      wall(K, stone, x0, cx - 1.25, 0, ground, 0);
      wall(K, stone, cx + 1.25, x0 + bay, 0, ground, 0);
      wall(K, stone, cx - 1.25, cx + 1.25, ground - 0.7, ground, 0);
      b++;
    } else if (rand() < shops) {
      const wide = b + 1 < n && b + 1 !== doorBay && rand() < 0.7 ? 2 : 1,
        x1 = x0 + wide * bay;
      wall(K, stone, x0, x0 + 0.22, 0, ground, 0);
      wall(K, stone, x1 - 0.22, x1, 0, ground, 0);
      wall(K, stone, x0 + 0.22, x1 - 0.22, ground - 0.1, ground, 0);
      found.shops.push(shopfront(K, x0 + 0.22, x1 - 0.22, ground, detail, glaze));
      b += wide;
    } else {
      const a = cx - ww / 2,
        c = cx + ww / 2;
      wall(K, stone, x0, a, 0, ground, 0);
      wall(K, stone, c, x0 + bay, 0, ground, 0);
      wall(K, stone, a, c, 0, 1.05, 0);
      wall(K, stone, a, c, ground - 0.75, ground, 0);
      casement(K, stone, trim, a, c, 1.05, ground - 0.75, 0.26, detail);
      guard(K, a, c, 1.05, 0.02, detail > 1 ? 2.1 : 1);
      if (detail > 1 && rand() < 0.6) K.inside(true, () => cellarGrille(K, cx));
      b++;
    }
  }
  if (detail > 1) K.span(kerbStone, -half, half, -1.3, 0.34, -0.03, 0.035, 0);
  moulding(K, trim, STRING, -half, half, ground - 0.02);
  for (let f = 0; f < floors; f++) {
    const y0 = ground + f * storey,
      noble = f === 1 || (f === floors - 1 && floors > 3),
      a0 = y0 + (noble ? 0.1 : 0.34),
      a1 = y0 + storey * (noble ? 0.84 : 0.82);
    let edge = -half;
    for (let b = 0; b < n; b++) {
      const cx = -half + (b + 0.5) * bay,
        x0 = cx - ww / 2,
        x1 = cx + ww / 2;
      wall(K, stone, edge, x0, y0, y0 + storey, 0);
      wall(K, stone, x0, x1, y0, a0, 0);
      wall(K, stone, x0, x1, a1, y0 + storey, 0);
      casement(K, stone, trim, x0, x1, a0, a1, 0.24, detail);
      if (!noble) {
        guard(K, x0, x1, a0, 0.05, 0.86);
        if (detail > 1) K.inside(true, () => K.span(trim, x0 - 0.16, x1 + 0.16, a0 - 0.1, a0, -0.02, 0.13, 0));
      }
      if (f === 1 && detail > 1) K.inside(true, () => K.span(trim, x0 - 0.26, x1 + 0.26, a1 + 0.17, a1 + 0.32, -0.02, 0.24, 0));
      edge = x1;
    }
    wall(K, stone, edge, half, y0, y0 + storey, 0);
    if (noble) {
      K.span(trim, -half + 0.05, half - 0.05, y0 - 0.12, y0 + 0.07, -0.02, 0.86, detail > 1 ? 0.03 : 0);
      guard(K, -half + 0.08, half - 0.08, y0 + 0.07, 0.8, 1);
      if (detail > 1)
        K.inside(true, () => {
          for (let b = 0; b <= n; b++) {
            const x = Math.min(half - 0.2, Math.max(-half + 0.2, -half + b * bay));
            K.span(trim, x - 0.1, x + 0.1, y0 - 0.5, y0 - 0.12, -0.02, 0.5, 0);
          }
        });
    } else if (f) moulding(K, trim, STRING, -half, half, y0 - 0.06);
  }
  moulding(K, trim, CORNICE, -half, half, top);
  // Roof: steep zinc or slate, dormers in rhythm with the bays.
  const eaves = top + 0.66,
    roof = rand() < 0.55 ? slate : zinc,
    back = out ? out - 0.04 : attic > 1 ? 1.55 : 0.4;
  K.quad(roof, [-half, eaves, 0.1], [half, eaves, 0.1], [half, h, -back], [-half, h, -back], [0, 0, L / roof.tile, attic / roof.tile]);
  if (attic > 1)
    for (let b = 0; b < n; b++) {
      if (n > 4 && b % 2 && rand() < 0.4) continue;
      const cx = -half + (b + 0.5) * bay,
        y0 = eaves + 0.28,
        y1 = Math.min(h - 0.35, y0 + 1.55),
        zf = -0.12;
      flat(K, skin("#ffffff", { layer: "windows", glow: rand() < 0.3 ? 0.6 : 0, foot: false }), cx - 0.46, cx + 0.46, y0, y1, zf, cellOf(Math.floor(rand() * 4)));
      for (const s of [-1, 1]) {
        K.span(zinc, cx + s * 0.56 - 0.1, cx + s * 0.56 + 0.1, y0 - 0.1, y1, -1.5, zf + 0.06, 0);
      }
      K.drape(zinc, (p, q) => [cx - 0.76 + 1.52 * p, y1 + 0.3 * Math.sin(p * Math.PI), zf + 0.16 - 1.6 * q], detail > 1 ? 6 : 3, 1);
      flat(K, zinc, cx - 0.66, cx + 0.66, y1 - 0.04, y1 + 0.16, zf + 0.07);
    }
  for (const s of [-1, 1]) {
    if (rand() < 0.25) continue;
    const w = 0.55,
      cx = s * (half - 0.35),
      tall = h + 0.9 + rand() * 0.9;
    K.span(brick, cx - w / 2, cx + w / 2, eaves, tall, -3.6 - rand(), -1.3, 0);
    K.span(kerbStone, cx - w / 2 - 0.06, cx + w / 2 + 0.06, tall, tall + 0.12, -3.6, -1.24, 0);
    for (let i = 0; i < 3 + (detail > 1); i++) K.lathe(pot, [[0.14, 0], [0.11, 0.42 + rand() * 0.4]], detail > 1 ? 7 : 4, cx, tall + 0.1, -1.6 - i * 0.55);
  }
  if (out) {
    for (const s of [-1, 1]) {
      const a = [s * half, 0, s < 0 ? -out : 0],
        b = [s * half, 0, s < 0 ? 0 : -out];
      K.quad(stone, a, b, [b[0], eaves, b[2]], [a[0], eaves, a[2]]);
    }
  }
  if (deep) {
    // Nothing stands behind a far front: give it its party walls and a lid.
    const blank = skin("#cbbda6", { layer: "render" });
    for (const s of [-1, 1]) {
      const a = [s * half, -3, s < 0 ? -deep : 0],
        b = [s * half, -3, s < 0 ? 0 : -deep];
      K.quad(blank, a, b, [b[0], h, b[2]], [a[0], h, a[2]]);
    }
    K.quad(zinc, [-half, h, -back], [half, h, -back], [half, h + 0.5, -deep], [-half, h + 0.5, -deep]);
    if (rear) courtyard(K, half, h + 0.5, deep, n, floors, ground, storey);
  }
  K.pop();
  // Hand back places in the world: where each shop and door looks out.
  const place = (p) => ({ ...p, along: p.x, y, ...{ x: (x + u) / 2 + nx * out + ((u - x) / L) * p.x, z: (z + v) / 2 + nz * out + ((v - z) / L) * p.x, ry, nx, nz } });
  return { shops: found.shops.map(place), doors: found.doors.map(place), L, ry, nx, nz };
}

// A surveyed street wall, however long, becomes houses of a likely width, each
// standing on its own bit of the slope. Collects their shops and doors.
export function houses(K, x, z, u, v, { ridge, height, glazed, ...rest }) {
  const L = Math.hypot(u - x, v - z),
    n = Math.max(1, Math.round(L / 17)),
    cuts = Array.from({ length: n + 1 }, (_, i) => (i && i < n ? (i + (rand() - 0.5) * 0.24) / n : i / n)),
    found = { shops: [], doors: [] };
  for (let i = 0; i < n; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]],
      p = [x + (u - x) * a, z + (v - z) * a, x + (u - x) * b, z + (v - z) * b],
      y = height((p[0] + p[2]) / 2, (p[1] + p[3]) / 2);
    const done = glazed(p, y, (glaze) => front(K, ...p, { ...rest, y, h: ridge - y, glaze }));
    found.shops.push(...done.shops);
    found.doors.push(...done.doors);
  }
  return found;
}
