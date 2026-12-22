import { Clay, finish, lumps } from "./park-kit.js";

// Two great animals for the court, cut straight from the block as the sculptors of the
// thirties liked them: broad flats meeting at soft arrises, a few hard lines for the eyes, the
// mouth and the mane, and plain stone left standing between the legs so nothing can break.
// Generic beasts, not copies of the ones in the real garden.
// Nose towards +x, feet at y 0, about three metres long. Each comes as a few skins.
const { abs, max, min, sin, hypot, floor } = Math;
const ease = (a, b, v) => {
  const t = max(0, min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// The later of two cuts, the edge between them a little worn.
const worn = (a, b, r) => {
  const h = max(r - abs(a - b), 0) / r;
  return max(a, b) + h * h * r * 0.25;
};
const box3 = (u, v, w, r) => hypot(max(u + r, 0), max(v + r, 0), max(w + r, 0)) + min(0, max(u, v, w) + r) - r;
// A squared stone with softened edges.
const ashlar = (x, y, z, a, b, c, r) => (X, Y, Z) => box3(abs(X - x) - a, abs(Y - y) - b, abs(Z - z) - c, r);
// The same with flats struck off it, alike on both sides: [direction x, y, z, how deep].
const hewn = ([x, y, z, a, b, c, r], ...flats) => {
  const cuts = flats.map(([i, j, k, deep]) => {
    const l = 1 / hypot(i, j, k);
    return [i * l, j * l, k * l, l * (abs(i) * (a - r) + abs(j) * (b - r) + abs(k) * (c - r)) + r - deep];
  });
  return (X, Y, Z) => {
    const u = X - x,
      v = Y - y,
      w = abs(Z - z);
    let d = box3(abs(u) - a, abs(v) - b, w - c, r);
    for (const [i, j, k, s] of cuts) d = worn(d, i * u + j * v + k * w - s, 0.07);
    return d;
  };
};
// Limbs that stand in one upright plane, nearer square than round.
const shaft = (clay, points, blend) => {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az, ra] = points[i - 1],
      [bx, by, bz, rb] = points[i],
      dx = bx - ax,
      dy = by - ay,
      l2 = dx * dx + dy * dy;
    clay.mass((x, y, z) => {
      const px = x - ax,
        py = y - ay,
        t = max(0, min(1, (px * dx + py * dy) / l2)),
        q = hypot(px - dx * t, py - dy * t),
        w = z - az - (bz - az) * t;
      return (q ** 4 + w ** 4) ** 0.25 - ra - (rb - ra) * t;
    }, blend);
  }
};
// Shapes drawn in the frame of a head: along it from the poll, out of the brow, and to one side.
const headed = (from, to, brow) => {
  const l = 1 / hypot(...to.map((v, i) => v - from[i])),
    a = to.map((v, i) => (v - from[i]) * l),
    lean = a[0] * brow[0] + a[1] * brow[1] + a[2] * brow[2],
    n = brow.map((v, i) => v - lean * a[i]),
    m = 1 / hypot(...n),
    b = n.map((v) => v * m),
    c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return (f) => (X, Y, Z) => {
    const x = X - from[0],
      y = Y - from[1],
      z = Z - from[2];
    return f(x * a[0] + y * a[1] + z * a[2], x * b[0] + y * b[1] + z * b[2], x * c[0] + y * c[1] + z * c[2]);
  };
};
// A block that narrows from poll to muzzle.
const wedge = (len, h0, w0, h1, w1, r) => (u, v, w) => {
  const t = max(0, min(1, u / len));
  return box3(abs(u - len / 2) - len / 2, abs(v) - h0 - (h1 - h0) * t, abs(w) - w0 - (w1 - w0) * t, r);
};
// What both heads share: a hard brow slanting over each deep socket, an eye in it, nostrils.
function carveFace(clay, at, { brow, eye, nostril }) {
  const [[au, av, aw], [bu, bv, bw], br] = brow,
    [eu, ev, ew, er] = eye,
    [nu, nv, nw, nr] = nostril;
  clay.mass(
    at((u, v, w) => {
      const t = max(0, min(1, (abs(w) - aw) / (bw - aw)));
      return box3(abs(u - au - (bu - au) * t) - br, abs(v - av - (bv - av) * t) - br, abs(w) - bw, br * 0.6);
    }),
    0.045
  );
  clay.hollow(at((u, v, w) => hypot((u - eu) * 0.8, v - ev, abs(w) - ew) - er), 0.012);
  clay.mass(at((u, v, w) => hypot((u - eu) * 0.72, v - ev + 0.004, abs(w) - ew + er * 0.62) - er * 0.72), 0.006);
  clay.hollow(at((u, v, w) => hypot(u - nu, (v - nv) * 0.75, abs(w) - nw) - nr), 0.012);
}
// Cuts of a V tool: how deep at a distance from the line, and a row of them side by side.
const vee = (d, wide, deep) => deep * max(0, 1 - abs(d) / wide);
const locks = (t, deep) => deep * (1 - 2 * abs(t - floor(t) - 0.5)) ** 2;
// Dressed with a broad chisel; the stone between the legs only with the point.
const tooled = (x, y, z) => 0.006 * lumps(x * 5, y * 5, z * 5);
const pointed = (x, y, z) => (y > 0.04 && y < 0.86 && abs(x + 0.05) < 0.72 && abs(z) < 0.24 ? 0.02 * lumps(x * 9, y * 9, z * 9) : 0);

// Rain, soot and dust: pale where it is washed, darker in the folds and under the belly.
const weather = (x, y, z, nx, ny, nz, open) => {
  const lichen = ease(0.35, 0.95, ny) * ease(-0.2, 0.35, lumps(x * 4.3, y * 4.3, z * 4.3)),
    crust = max(ease(0.25, -0.6, ny) * 0.55, 1 - open),
    moss = ease(0.4, 0, y) * (0.4 + 0.4 * lumps(x * 5, y * 5, z * 5)) + 0.22 * lichen,
    k = 1.02 * (1 - 0.1 * ease(-0.1, 0.6, lumps(x * 2.1, y * 1.4, z * 2.1))) * (1 - 0.2 * lichen) * (1 - 0.72 * crust) + 0.07 * lumps(x * 13, y * 13, z * 13);
  return [k * (1 - 0.46 * moss), k * (0.99 - 0.36 * moss), k * (0.95 - 0.56 * moss)];
};
export const LIMESTONE = finish("#c6baa2", 0.9);

// Far from the skin only the sign counts, and one coarse sample tells it. Near it, only
// the few masses within reach of that sample are asked.
function quicken(clay) {
  const f = clay.distance,
    all = clay.list,
    s = 0.16,
    known = new Map();
  clay.distance = (x, y, z) => {
    const [i, j, k] = [x, y, z].map((v) => floor(v / s + 0.5)),
      key = (i + 64) * 16384 + (j + 64) * 128 + k + 64;
    let near = known.get(key);
    if (!near) {
      const at = [i * s, j * s, k * s];
      clay.list = all;
      near = { d: f(...at) };
      near.list = all.filter(([mass, blend]) => mass(...at) < max(near.d, 0) + 2.2 * s + blend);
      known.set(key, near);
    }
    clay.list = near.list;
    return abs(near.d) > s * 1.35 ? near.d : f(x, y, z);
  };
}
// Skinned in boxes that lap over each other: head and mane finer than the rest.
function skins(clay, ...boxes) {
  quicken(clay);
  // Folds and the lee of a limb keep their soot: how much air a point sees along its normal.
  const air = (x, y, z, nx, ny, nz) => max(0, min(1, (clay.distance(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1) / 0.1) * 1.2 - 0.15));
  return boxes.map(([cell, ...box]) => clay.skin(box, cell, (...p) => weather(...p, air(...p))));
}
const BODY = 0.053,
  FACE = 0.026;
const base = (clay) => clay.mass(ashlar(-0.05, 0.45, 0, 0.66, 0.52, 0.19, 0.04), 0.03).mass(ashlar(0.06, -0.09, 0.02, 1.62, 0.13, 0.56, 0.04), 0.03);
const hoof = (clay, x, w) => clay.mass(hewn([x, 0.095, w, 0.15, 0.115, 0.12, 0.03], [1, 0.75, 0, 0.05], [0.6, 0.2, 1, 0.03]), 0.012);

export function bull() {
  const c = new Clay();
  c.mass(hewn([-0.1, 1.15, 0, 1.05, 0.44, 0.41, 0.36], [0, 1, 0.9, 0.05], [0, 0, 1, 0.02]));
  c.mass(hewn([0.6, 1.24, 0, 0.52, 0.6, 0.47, 0.42], [1, -0.1, 0.9, 0.06], [-0.1, 1, 0.9, 0.06], [0, 0, 1, 0.02]), 0.2);
  c.mass(hewn([-0.84, 1.21, 0, 0.42, 0.49, 0.42, 0.38], [-1, 0.2, 0.9, 0.06], [-0.8, 1, 0, 0.05], [0, 1, 0.9, 0.05]), 0.18);
  c.mass(hewn([0.76, 1.6, 0, 0.5, 0.25, 0.25, 0.23], [0.5, 1, 0, 0.03], [-0.5, 1, 0, 0.03], [0, 1, 1, 0.03]), 0.24);
  // The neck swings the lowered head a little to the left; the dewlap hangs in one flat sheet.
  c.limb([0.82, 1.46, 0], [1.34, 1.24, 0.08], 0.41, 0.27, 0.16);
  c.mass(hewn([1.08, 0.94, 0.04, 0.27, 0.4, 0.1, 0.05], [1, -0.7, 0, 0.12]), 0.08);
  const at = headed([1.36, 1.38, 0.1], [1.74, 0.72, 0.2], [0.86, 0.5, 0]);
  c.mass(at(wedge(0.72, 0.17, 0.205, 0.12, 0.13, 0.05)), 0.05);
  for (const s of [-1, 1]) c.mass(at((u, v, w) => box3(abs(u - 0.26) - 0.2, abs(v + 0.1) - 0.11, abs(w - s * 0.12) - 0.09, 0.07)), 0.03);
  c.mass(at((u, v, w) => box3(abs(u - 0.67) - 0.085, abs(v + 0.005) - 0.135, abs(w) - 0.158, 0.05)), 0.04);
  carveFace(c, at, { brow: [[0.13, 0.15, 0.03], [0.205, 0.115, 0.225], 0.042], eye: [0.275, 0.085, 0.205, 0.06], nostril: [0.75, 0.085, 0.085, 0.042] });
  for (const s of [-1, 1]) {
    const w = 0.25 * s;
    shaft(c, [[1.42, 1.42, 0.11 + s * 0.17, 0.085], [1.45, 1.49, 0.11 + s * 0.36, 0.07], [1.55, 1.62, 0.11 + s * 0.45, 0.05], [1.68, 1.73, 0.11 + s * 0.43, 0.026]], 0.02);
    shaft(c, [[1.34, 1.27, 0.09 + s * 0.2, 0.07], [1.22, 1.2, 0.08 + s * 0.36, 0.06], [1.15, 1.15, 0.08 + s * 0.43, 0.03]], 0.02);
    const step = s > 0 ? 0.16 : -0.04;
    shaft(c, [[0.58, 1.12, w * 0.98, 0.23], [0.66 + step, 0.58, w, 0.13], [0.64 + step, 0.2, w, 0.098]], 0.04);
    hoof(c, 0.69 + step, w);
    const back = s > 0 ? -0.1 : 0.12;
    c.mass(hewn([-0.76, 1.02, w * 0.96, 0.32, 0.42, 0.21, 0.19], [1, -0.7, 0, 0.09], [-1, -0.9, 0, 0.09], [0.4, 0.3, 1, 0.03]), 0.09);
    shaft(c, [[-0.72 + back * 0.5, 0.86, w, 0.18], [-0.92 + back, 0.5, w, 0.115], [-0.87 + back, 0.2, w, 0.096]], 0.04);
    hoof(c, -0.82 + back, w);
  }
  // The tail lies against the haunch and ends in a cut tuft.
  shaft(c, [[-1.1, 1.62, 0, 0.075], [-1.24, 1.36, 0.02, 0.06], [-1.23, 0.84, 0.04, 0.055]], 0.03);
  c.mass(hewn([-1.21, 0.62, 0.04, 0.085, 0.24, 0.09, 0.03], [-1, -0.7, 0, 0.05], [0, -0.8, 1, 0.05]), 0.02);
  base(c);
  const brow = at((u, v, w) => (v > 0.04 && u < 0.16 ? ease(0.16, 0.1, u) * ease(0.2, 0.15, abs(w)) * (locks(u * 11 + 0.5 * (floor(w * 13) % 2), 0.026) + locks(w * 13, 0.018)) : 0)),
    mouth = at((u, v, w) => (u > 0.46 ? vee(v + 0.052 - 0.25 * max(0, 0.6 - u), 0.026, 0.04) : 0) + vee(hypot(u - 0.24, v + 0.09) - 0.215, 0.028, u > 0.1 && v < 0.06 ? 0.022 : 0));
  c.relief((x, y, z) => {
    if (x > 1.25) return brow(x, y, z) + mouth(x, y, z);
    const sheet = ease(0.8, 0.95, x) * ease(1.24, 1.1, y) * locks((x - 0.35 * y) * 9, 0.028),
      cleft = y < 0.2 ? vee(abs(z) - 0.25, 0.035, 0.03) : 0;
    return tooled(x, y, z) + pointed(x, y, z) + (y > 0.5 ? sheet : 0) + cleft + (x < -1.1 && y > 0.36 ? ease(0.9, 0.75, y) * locks(z * 15 + 0.4 * y, 0.022) : 0);
  });
  return skins(c, [BODY, -1.62, -0.2, -0.64, 1.3, 2.04, 0.72], [BODY, 1.2, -0.2, -0.64, 1.78, 0.5, 0.72], [FACE, 1.22, 0.4, -0.48, 1.95, 1.86, 0.7]);
}

export function horse() {
  const c = new Clay();
  c.mass(hewn([-0.08, 1.28, 0, 0.95, 0.4, 0.37, 0.33], [0, 1, 0.9, 0.04], [0, 0, 1, 0.02]));
  c.mass(hewn([0.58, 1.3, 0, 0.47, 0.51, 0.39, 0.35], [1, -0.15, 0.9, 0.06], [1, -0.8, 0, 0.05], [0, 0, 1, 0.02]), 0.18);
  c.mass(hewn([-0.76, 1.36, 0, 0.46, 0.46, 0.4, 0.37], [-1, 0.2, 0.9, 0.06], [-0.8, 1, 0, 0.04], [0, 1, 0.9, 0.05]), 0.18);
  // An arched neck, the chin drawn in, and the mane standing on it in one thick crest.
  shaft(c, [[0.6, 1.46, 0, 0.34], [0.9, 1.88, 0.02, 0.24], [1.1, 2.2, 0.04, 0.165]], 0.15);
  shaft(c, [[0.24, 1.68, 0, 0.08], [0.56, 1.98, 0.01, 0.125], [0.84, 2.3, 0.03, 0.125], [1.12, 2.42, 0.04, 0.125]], 0.02);
  const at = headed([1.12, 2.34, 0.04], [1.5, 1.68, 0.1], [0.87, 0.49, 0]);
  c.mass(at(wedge(0.76, 0.16, 0.145, 0.095, 0.092, 0.04)), 0.03);
  for (const s of [-1, 1]) c.mass(at((u, v, w) => hypot(max(0, hypot(u - 0.24, v + 0.09) - 0.125), max(0, abs(w - s * 0.07) - 0.03)) - 0.05), 0.02);
  c.mass(at((u, v, w) => box3(abs(u - 0.7) - 0.075, abs(v - 0.004) - 0.112, abs(w) - 0.11, 0.045)), 0.03);
  carveFace(c, at, { brow: [[0.14, 0.135, 0.03], [0.195, 0.105, 0.155], 0.034], eye: [0.262, 0.08, 0.15, 0.054], nostril: [0.768, 0.075, 0.066, 0.036] });
  // The forelock, and the bone below the eye.
  c.mass(at((u, v, w) => box3(abs(u - 0.06) - 0.13, abs(v - 0.16) - 0.035, abs(w) - 0.06, 0.02)), 0.015);
  c.mass(at((u, v, w) => hypot(max(0, abs(u - 0.46) - 0.12), v - 0.035, abs(w) - 0.115 + 0.12 * (u - 0.34)) - 0.018), 0.03);
  for (const s of [-1, 1]) {
    const w = 0.22 * s,
      lead = s > 0 ? 0.2 : -0.02,
      back = s > 0 ? -0.14 : 0.1;
    shaft(c, [[1.1, 2.4, 0.04 + s * 0.09, 0.075], [1.11, 2.54, 0.04 + s * 0.11, 0.06], [1.17, 2.68, 0.04 + s * 0.1, 0.025]], 0.02);
    shaft(c, [[0.58, 1.2, w * 0.96, 0.2], [0.66 + lead, 0.7, w, 0.118], [0.66 + lead, 0.24, w, 0.085]], 0.04);
    hoof(c, 0.71 + lead, w);
    c.mass(hewn([-0.72, 1.16, w * 0.96, 0.32, 0.44, 0.19, 0.17], [1, -0.7, 0, 0.09], [-1, -0.9, 0, 0.1], [0.4, 0.3, 1, 0.03]), 0.09);
    shaft(c, [[-0.68 + back * 0.5, 0.94, w, 0.17], [-0.9 + back, 0.58, w, 0.1], [-0.85 + back, 0.24, w, 0.085]], 0.04);
    hoof(c, -0.8 + back, w);
  }
  // The tail falls to the ground in one squared piece, and helps to carry him.
  shaft(c, [[-1.06, 1.62, 0, 0.1], [-1.24, 1.47, 0.01, 0.12], [-1.34, 1.16, 0.02, 0.14], [-1.36, 0.6, 0.02, 0.14], [-1.31, 0.08, 0.02, 0.115]], 0.05);
  base(c);
  const mouth = at((u, v, w) => (u > 0.54 ? vee(v + 0.048, 0.024, 0.032) : 0) + (abs(w) < 0.075 && v > 0.11 && u < 0.2 ? locks(w * 20 + 0.5, 0.018) : 0));
  c.relief((x, y, z) => {
    // Locks as wide as a hand, cut square across the crest and slanting down its sides.
    const along = x * 0.68 + y * 0.73,
      below = (x - 0.62) * 0.73 - (y - 1.98) * 0.68,
      crest = below < 0.07 && y > 1.62 && x > 0.2 ? ease(1.06, 0.98, x) * locks(along * 8.5 - abs(z) * 3.4, 0.036) : 0;
    if (x > 1.12 && y > 1.5) return mouth(x, y, z) + crest;
    return tooled(x, y, z) + pointed(x, y, z) + crest + (y > 0.05 ? ease(-1.1, -1.2, x) * ease(1.5, 1.2, y) * locks(z * 13 + 0.5 + 0.5 * sin(y * 2), 0.028) : 0);
  });
  return skins(c, [BODY, -1.7, -0.2, -0.64, 0.2, 2.1, 0.72], [BODY, 0.1, -0.2, -0.64, 1.78, 1.64, 0.72], [FACE, 0.12, 1.54, -0.46, 1.74, 2.8, 0.46]);
}
