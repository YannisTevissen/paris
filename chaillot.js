import { map } from "./geodata.js";
import { grade, groundHeight } from "./terrain.js";
import { KIND } from "./masonry.js";
import { ROOM } from "./glass.js";
import { cap, inside, mitre, panel, pierced } from "./haussmann.js";

// The Palais de Chaillot: tall piers and flat walls faced in pale stone panels, bronze
// windows set deep between them, a gilt frieze and one long plain coping.
const STONE = "#efe4cd",
  TRIM = "#f3ead7",
  BRONZE = "#5d4d38",
  GILT = "#c99a3f";
const DEEP = 0.55;
const COPING = [[0, 0], [0.08, 0.02], [0.08, 0.3], [0.3, 0.34], [0.33, 0.37], [0.33, 0.8], [0.29, 0.84], [-0.5, 0.86]];
const PLINTH = [[0.2, 0], [0.2, 0.74], [0.17, 0.79], [0, 0.82]];
const wall = (m) => m.use(KIND.panel, STONE, 0.37);
const bayCount = (L, front) => (front && L > 2.65 ? Math.max(1, Math.round(L / 4.55)) : 0);
export const PIER = { w: 0.95, out: 0.5 };
// Where the piers stand along a wall, for the chair to bump into.
export const piers = (L, front) => {
  const n = bayCount(L, front);
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => ((i + 1) * L) / n);
};

// A flat pier with softened arrises, standing `out` from the wall.
export function pier(m, x, w, y0, y1, out, plain) {
  const a = x - w / 2,
    b = x + w / 2,
    e = plain ? 0 : 0.07;
  m.front(a + e, b - e, y0, y1, out);
  m.side(a, y0, y1, 0, out - e, -1);
  m.side(b, y0, y1, 0, out - e, 1);
  if (plain) return;
  for (const [p, q, dir] of [[[a, out - e], [a + e, out], -1], [[b - e, out], [b, out - e], 1]])
    m.put([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [dir * Math.SQRT1_2, 0, Math.SQRT1_2], [[p[0], y0], [q[0], y0], [q[0], y1], [p[0], y1]]);
}
// Bronze glazing, one great window in storeys, with ribs standing off the glass.
function glazing(q, x0, x1, y0, y1, id, plain) {
  const m = q.stone,
    n = Math.max(1, Math.round((y1 - y0) / 4.4)),
    h = (y1 - y0) / n,
    w = x1 - x0,
    z = -DEEP;
  for (let i = 0; i < n; i++)
    q.glass.window(x0, x1, y0 + i * h, y0 + (i + 1) * h, z, { seed: id + i * 7.7, kind: ROOM.hall, w: w + 3, h: h + 0.5, y: 0.2, cols: Math.max(2, Math.round(w / 0.85)), rows: Math.round(h / 1.45), paint: BRONZE });
  if (plain) return;
  m.use(KIND.paint, BRONZE, 0.2);
  for (const x of [x0 + w / 3, x1 - w / 3]) m.box(x - 0.035, x + 0.035, y0, y1, z, z + 0.17, "tb");
  for (let i = 0; i <= n; i++) {
    const y = Math.min(y1 - 0.12, Math.max(y0 + 0.08, y0 + i * h));
    m.box(x0, x1, y - 0.1, y + 0.1, z, z + 0.13);
    if (i && i < n) for (let k = 0; k < 3; k++) panel(m, x0 + (k * w) / 3 + 0.07, x0 + ((k + 1) * w) / 3 - 0.07, y - 0.07, y + 0.07, z + 0.13, 0.02, 0.02);
  }
}
// Two gilt fillets with a run of lozenges between them.
function frieze(m, x0, x1, y) {
  m.use(KIND.brass, GILT, 0.6);
  for (const v of [0, 1.1]) m.front(x0, x1, y + v, y + v + 0.08, 0.012);
  const n = Math.max(3, Math.round((x1 - x0) / 0.46)),
    step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * step,
      [w, h] = i % 3 === 1 ? [0.2, 0.36] : [0.06, 0.36],
      c = y + 0.59;
    m.put([[x - w, c, 0.012], [x, c - h, 0.012], [x + w, c, 0.012], [x, c + h, 0.012]], [0, 0, 1], [[x - w, c], [x, c - h], [x + w, c], [x, c + h]]);
  }
}
function elevation(q, s, h, plain) {
  const m = q.stone,
    { L, k0, k1 } = s,
    foot = Math.min(s.g0, s.g1),
    high = Math.max(s.g0, s.g1),
    top = h - 0.86,
    // Inner corners gather shade; outer ones stand in the light.
    shade = L < 9 ? [s.in0, s.in1, s.in1, s.in0] : [];
  wall(m).open().shade(...shade);
  const bays = bayCount(L, s.front),
    y0 = s.door ? 5.1 : high + 1.35,
    y1 = h > 20 ? h * 0.7 : h - 3.4,
    from = s.door ? 4.1 : foot - 0.6;
  if (!bays) m.front(0, L, from, top, 0);
  const pitch = L / Math.max(1, bays),
    half = bays === 1 && L < 4.7 ? L / 2 - 0.42 : pitch * 0.35;
  for (let b = 0; b < bays; b++) {
    const cx = (b + 0.5) * pitch;
    wall(m).under(cx, y1 + 0.35, 0.3, half).shade(...shade);
    if (plain) m.front(b * pitch, (b + 1) * pitch, from, y1, 0);
    else pierced(q, b * pitch, (b + 1) * pitch, from, y1, cx, half, y0, y1, DEEP);
    m.under(-99, top, 0.33, 0).shade(...shade).front(b * pitch, (b + 1) * pitch, y1, top, 0);
    m.shade();
    if (plain) {
      m.use(KIND.dark, "#050505").front(cx - half - 0.12, cx + half + 0.12, y0 - 0.1, y1 + 0.02, 0.02);
      q.glass.window(cx - half, cx + half, y0, y1, 0.05, { seed: 11 + b * 7.1 + (s.id % 90), kind: ROOM.hall, w: half * 2 + 3, h: y1 - y0 + 0.5, y: 0.2, cols: 4, rows: Math.round((y1 - y0) / 1.45), paint: BRONZE });
    } else {
      glazing(q, cx - half, cx + half, y0, y1, 11 + b * 7.1 + (s.id % 90));
      m.use(KIND.trim, TRIM, 0.4).open();
      m.moulding([[0, 0], [0.14, 0.03], [0.16, 0.07], [0, 0.12]], y0 - 0.11, cx - half - 0.14, cx + half + 0.14);
      if (h > 20) frieze(m, cx - half, cx + half, h * 0.79);
    }
    if (b) pier(wall(m).under(-99, top, 0.14, 0), b * pitch, PIER.w, foot - 0.6, top, PIER.out, plain);
  }
  m.use(KIND.trim, TRIM, 0.4).open().shade();
  m.moulding(COPING, top, 0, L, k0, k1);
  if (!s.door) m.moulding([[0.2, foot - high - 0.6], ...PLINTH], high, 0, L, k0, k1);
}
export function palace(town) {
  for (const [h, ring, front, chaillot] of map.buildings) {
    if (!chaillot) continue;
    const n = ring.length;
    const sides = ring.map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % n],
        L = Math.hypot(u - x, v - z),
        tx = (u - x) / L,
        tz = (v - z) / L,
        out = (a, b) => groundHeight(a - tz * 0.4, b + tx * 0.4);
      return { x, z, L, tx, tz, front: front.includes(i), g0: out(x, z), g1: out(u, v), id: i * 13.1, door: doorway((x + u) / 2, (z + v) / 2, L) };
    });
    sides.forEach((s, i) => {
      const before = sides[(i + n - 1) % n],
        after = sides[(i + 1) % n],
        hollow = (k) => (k !== null && k < -0.2 ? 0.55 : 1);
      s.k0 = mitre(before, s);
      s.k1 = mitre(s, after);
      s.in0 = hollow(s.k0);
      s.in1 = hollow(s.k1);
      const mx = s.x + (s.tx * s.L) / 2,
        mz = s.z + (s.tz * s.L) / 2,
        buried = map.buildings.some(([H, other]) => other !== ring && H >= h - 0.5 && inside(other, mx - s.tz * 0.9, mz + s.tx * 0.9));
      if (buried || s.L < 0.04) return;
      const { near, far } = town.at(mx, mz);
      for (const kit of [near, far]) for (const f of Object.values(kit)) f.at(s.x, 0, s.z, s.tx, s.tz);
      elevation(near, s, h, false);
      elevation(far, s, h, true);
    });
    cap(town, sides, h - 0.3);
  }
}
// The two bays on the esplanade that open into the café and the gallery.
export const doorway = (x, z, L) => Math.abs(Math.abs(x) - 27.6) < 0.5 && Math.abs(z - 35) < 0.84 && L > 3.5;

// Where the gilded figures stand, the same pale stone as the palace.
const FOOT = [[0.15, -0.3], [0.15, 0.2], [0.12, 0.24], [0.06, 0.28], [0.045, 0.34], [0, 0.36]],
  HEAD = [[0, 0], [0.02, 0.01], [0.05, 0.07], [0.05, 0.15], [0.03, 0.18], [-1.1, 0.19]];
export function pedestals(town) {
  for (const x of [23.65, -22.6])
    for (const z of [18.8, 29.5, 40.3, 51.1]) {
      const w = 2.05,
        y = grade(x, z);
      for (const [tx, tz] of [[1, 0], [0, 1], [-1, 0], [0, -1]])
        for (const kit of Object.values(town.at(x, z))) {
          const m = kit.stone.at(x - ((tx + tz) * w) / 2, y, z + ((tx - tz) * w) / 2, tx, tz);
          m.use(KIND.plinth, TRIM, Math.abs(x * 0.31 + z * 0.17) % 1).under(w / 2, 1.73, 0.06, 0);
          m.front(0, w, 0.3, 1.74, 0);
          panel(m, 0.24, w - 0.24, 0.56, 1.54, 0.001, 0.025, 0.05);
          m.open().moulding(FOOT, 0, 0, w, 1, 1);
          m.moulding(HEAD, 1.73, 0, w, 1, 1);
        }
    }
}

// Low walls and the cheeks of the steps: a worn, rounded coping that overhangs a little.
export function parapet(town, ax, az, bx, bz, base, h, w) {
  const L = Math.hypot(bx - ax, bz - az),
    dx = (bx - ax) / L,
    dz = (bz - az) / L,
    x = (ax + bx) / 2,
    z = (az + bz) / 2,
    r = w / 2 - 0.05,
    coping = [[0, -0.15], [0.045, -0.145], [0.058, -0.12], [0.058, -0.035], [0.045, -0.01], [0.015, 0], [-r, 0]];
  for (const kit of Object.values(town.at(x, z)))
    for (const [tx, tz, half, out] of [[dx, dz, L / 2, r], [-dz, dx, r, L / 2], [-dx, -dz, L / 2, r], [dz, -dx, r, L / 2]]) {
      const m = kit.stone.at(x - tx * half - tz * out, base, z - tz * half + tx * out, tx, tz, grade),
        n = Math.ceil(half);
      m.use(KIND.trim, STONE, Math.abs(x * 0.13 + z * 0.07) % 1).under(-99, h - base - 0.14, 0.06, 0);
      for (let i = 0; i < n; i++) {
        const a = (2 * half * i) / n,
          b = (2 * half * (i + 1)) / n;
        m.front(a, b, 0, h - base - 0.14, 0);
        m.moulding(coping, h - base, a, b, i ? 0 : 1, i < n - 1 ? 0 : 1);
      }
      m.open();
    }
}
