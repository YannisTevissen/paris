import * as THREE from "./vendor/three.module.js";
import { BANK } from "./fogbank.js";
import { hazeUniforms } from "./haze.js";
import { dice } from "./foliage.js";
import { aired, cutOut, layerOf, sitsAs } from "./portrait.js";
// The Eiffel Tower as ironwork panels hung in space: four legs of four faces each, arches,
// girders, galleries and shaft, all cut from a few drawn tiles. The tiles hold coverage and the
// slope of every bar, and are averaged down for distance, so the lattice stays crisp without
// crawling, takes the live sun, and shifts against itself as you ride past.
const N = 512;

// ---- Tiles ---------------------------------------------------------------------------------
class Tile {
  constructor() {
    this.cover = new Float32Array(N * N);
    this.high = new Float32Array(N * N).fill(-1);
    this.slope = new Float32Array(N * N * 2);
    this.shade = new Float32Array(N * N).fill(1);
  }
  // A flat bar with chamfered edges, from a to b, all in fractions of the tile.
  bar(ax, ay, bx, by, width, level = 1, shade = 1) {
    const w = (width * N) / 2,
      X = ax * N,
      Y = ay * N,
      dx = bx * N - X,
      dy = by * N - Y,
      len = Math.hypot(dx, dy) || 1,
      tx = dx / len,
      ty = dy / len,
      pad = w + 2;
    const x0 = Math.max(0, Math.floor(Math.min(X, X + dx) - pad)),
      x1 = Math.min(N - 1, Math.ceil(Math.max(X, X + dx) + pad)),
      y0 = Math.max(0, Math.floor(Math.min(Y, Y + dy) - pad)),
      y1 = Math.min(N - 1, Math.ceil(Math.max(Y, Y + dy) + pad));
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const px = i + 0.5 - X,
          py = j + 0.5 - Y,
          t = px * tx + py * ty,
          side = px * -ty + py * tx;
        if (t < -w || t > len + w) continue;
        this.dot(i, j, Math.min(1, w - Math.abs(side) + 0.5), level, side / w, -ty, tx, shade);
      }
  }
  dot(i, j, a, level, across, nx, ny, shade) {
    if (a <= 0) return;
    const k = j * N + i;
    this.cover[k] = Math.max(this.cover[k], a);
    if (a < 0.5 || level < this.high[k]) return;
    const edge = Math.max(0, Math.abs(across) - 0.55) / 0.45,
      lean = Math.sign(across) * edge * 0.85;
    this.high[k] = level;
    this.slope[k * 2] = nx * lean;
    this.slope[k * 2 + 1] = ny * lean;
    this.shade[k] = shade * (1 - 0.18 * edge);
  }
  // A box girder seen side on: two chords and the lacing between them.
  girder(ax, ay, bx, by, depth, chord, level = 1, shade = 1, step = 1) {
    const len = Math.hypot(bx - ax, by - ay),
      nx = (-(by - ay) / len) * depth * 0.5,
      ny = ((bx - ax) / len) * depth * 0.5,
      n = Math.max(2, Math.round((len / depth) * step));
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1,
        at = (t, q) => [ax + (bx - ax) * t + nx * q, ay + (by - ay) * t + ny * q];
      this.bar(...at(i / n, -s), ...at((i + 1) / n, s), chord * 0.62, level - 0.1, shade * 0.86);
    }
    for (const s of [-1, 1]) this.bar(ax + nx * s, ay + ny * s, bx + nx * s, by + ny * s, chord, level, shade);
  }
  arc(cx, cy, r, from, to, width, level = 1, shade = 1) {
    const n = Math.ceil(Math.abs(to - from) * 14);
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / n,
        b = from + ((to - from) * (i + 1)) / n;
      this.bar(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(b) * r, cy + Math.sin(b) * r, width, level, shade);
    }
  }
  plate(x0, y0, x1, y1, level, shade) {
    for (let j = Math.floor(y0 * N); j < y1 * N; j++) for (let i = Math.floor(x0 * N); i < x1 * N; i++) this.dot(i, j, 1, level, 0, 0, 1, shade);
  }
}
const drawings = {
  // One bay of a leg: corner ribs, crossed lattice girders, a tie across the middle.
  leg(t) {
    t.girder(0, 0, 1, 1, 0.062, 0.017, 2);
    t.girder(1, 0, 0, 1, 0.062, 0.017, 2.2);
    t.girder(0, 0.5, 1, 0.5, 0.036, 0.011, 1.4, 0.92);
    for (const [ax, ay, bx, by] of [[0.25, 0.25, 0.5, 0], [0.75, 0.25, 0.5, 0], [0.25, 0.75, 0.5, 1], [0.75, 0.75, 0.5, 1]]) t.bar(ax, ay, bx, by, 0.009, 1, 0.85);
    for (const y of [0.012, 0.988]) t.girder(0, y, 1, y, 0.05, 0.016, 3);
    for (const x of [0.03, 0.97]) t.bar(x, 0, x, 1, 0.06, 5);
    for (const x of [0.1, 0.9]) t.bar(x, 0, x, 1, 0.012, 1.8, 0.9);
    t.plate(0.44, 0.44, 0.56, 0.56, 2.4, 0.95);
  },
  // Higher up the bars are plainer.
  shaft(t) {
    t.girder(0, 0, 1, 1, 0.075, 0.021, 2);
    t.girder(1, 0, 0, 1, 0.075, 0.021, 2.2);
    t.bar(0, 0.5, 1, 0.5, 0.022, 1.4, 0.92);
    for (const y of [0.015, 0.985]) t.bar(0, y, 1, y, 0.05, 3);
    for (const x of [0.045, 0.955]) t.bar(x, 0, x, 1, 0.09, 5);
  },
  middle(t) {
    t.girder(0, 0, 1, 1, 0.05, 0.015, 2, 0.95);
    t.girder(1, 0, 0, 1, 0.05, 0.015, 2.2, 0.95);
    for (const y of [0.015, 0.985]) t.girder(0, y, 1, y, 0.05, 0.015, 3);
    t.bar(0.5, 0, 0.5, 1, 0.014, 1);
  },
  // The deep girders that tie the legs under each floor.
  girder(t) {
    for (let i = 0; i < 2; i++) {
      const x = i / 2;
      t.girder(x, 0.06, x + 0.5, 0.94, 0.055, 0.022, 2);
      t.girder(x + 0.5, 0.06, x, 0.94, 0.055, 0.022, 2.2);
      t.bar(x + 0.02, 0, x + 0.02, 1, 0.045, 3);
      t.bar(x + 0.27, 0, x + 0.27, 1, 0.02, 1.5, 0.9);
    }
    for (const y of [0.045, 0.955]) t.bar(0, y, 1, y, 0.09, 4);
  },
  lace(t) {
    for (let i = -4; i < 8; i++) {
      t.bar(i / 4, 0, i / 4 + 1, 1, 0.034, 2);
      t.bar(i / 4 + 1, 0, i / 4, 1, 0.034, 2.2);
    }
    for (const y of [0.05, 0.95]) t.bar(0, y, 1, y, 0.1, 4);
  },
  // Plate with brackets under the gallery and the band of names above them.
  frieze(t) {
    t.plate(0, 0, 1, 1, 0, 0.42);
    t.plate(0, 0.66, 1, 1, 1, 0.94);
    for (let i = 0; i < 4; i++) {
      const x = i / 4 + 0.125;
      t.bar(x, 0, x, 0.66, 0.045, 3);
      t.arc(x + 0.125, 0.36, 0.115, 0, Math.PI, 0.03, 2, 0.95);
      t.plate(x - 0.02, 0.62, x + 0.02, 0.98, 4, 1.05);
      for (let k = 0; k < 6; k++) t.bar(x + 0.05 + k * 0.026, 0.76, x + 0.05 + k * 0.026, 0.86, 0.013, 3, 1.35);
    }
    for (const y of [0.02, 0.66, 0.985]) t.bar(0, y, 1, y, 0.045, 5, 1.05);
  },
  // Open gallery: posts, handrail, darkness and glass behind.
  gallery(t) {
    t.plate(0, 0, 1, 0.62, 0, 0.32);
    for (let i = 0; i < 4; i++) {
      t.bar(i / 4 + 0.02, 0, i / 4 + 0.02, 1, 0.03, 3);
      t.bar(i / 4 + 0.145, 0, i / 4 + 0.145, 0.62, 0.014, 2, 0.8);
      t.arc(i / 4 + 0.145, 0.78, 0.11, 0, Math.PI, 0.02, 2);
    }
    for (let i = 0; i < 24; i++) t.bar(i / 24, 0, i / 24, 0.2, 0.011, 2.5, 0.8);
    for (const y of [0.02, 0.21, 0.62, 0.96]) t.bar(0, y, 1, y, y > 0.9 ? 0.08 : 0.03, 4);
  },
  // The great arch, unrolled: two rims, rosettes and small round arches between.
  arch(t) {
    for (const [y, w] of [[0.07, 0.14], [0.93, 0.13]]) t.bar(0, y, 1, y, w, 5);
    for (let i = 0; i < 2; i++) {
      const x = i / 2 + 0.25;
      t.arc(x, 0.5, 0.15, 0, Math.PI * 2, 0.035, 3);
      t.arc(x, 0.5, 0.06, 0, Math.PI * 2, 0.03, 3);
      t.bar(x - 0.25, 0.1, x + 0.25, 0.9, 0.03, 2, 0.9);
      t.bar(x + 0.25, 0.1, x - 0.25, 0.9, 0.03, 2, 0.9);
      t.bar(x - 0.235, 0, x - 0.235, 1, 0.05, 4);
    }
  },
  // Tall round-headed openings between the arch and the girder.
  arcade(t) {
    for (let i = 0; i < 4; i++) {
      const x = i / 4;
      t.bar(x + 0.012, 0, x + 0.012, 1, 0.036, 3);
      t.arc(x + 0.137, 0.8, 0.1, 0, Math.PI, 0.03, 3);
      t.arc(x + 0.137, 0.8, 0.045, 0, Math.PI * 2, 0.02, 2, 0.9);
    }
    t.bar(0, 0.965, 1, 0.965, 0.07, 4);
    t.bar(0, 0.02, 1, 0.02, 0.05, 4);
  },
  plate(t) {
    t.plate(0, 0, 1, 1, 0, 0.9);
    for (let i = 0; i < 8; i++) {
      t.bar(i / 8 + 0.01, 0, i / 8 + 0.01, 1, 0.02, 1);
      t.bar(0, i / 8 + 0.01, 1, i / 8 + 0.01, 0.02, 1);
    }
  },
};
const LAYER = Object.fromEntries(Object.keys(drawings).map((k, i) => [k, i]));

// Slope and shade are stored times coverage, so averaging them for distance stays exact.
function tiles() {
  const names = Object.keys(drawings),
    data = new Uint8Array(N * N * 4 * names.length);
  names.forEach((name, layer) => {
    const t = new Tile();
    drawings[name](t);
    for (let k = 0, o = layer * N * N * 4; k < N * N; k++, o += 4) {
      const a = t.cover[k];
      data[o] = 255 * a * (t.slope[k * 2] * 0.5 + 0.5);
      data[o + 1] = 255 * a * (t.slope[k * 2 + 1] * 0.5 + 0.5);
      data[o + 2] = 255 * a * Math.min(1, t.shade[k] * 0.7);
      data[o + 3] = 255 * a;
    }
  });
  const map = new THREE.DataArrayTexture(data, N, N, names.length);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

// ---- Shape ---------------------------------------------------------------------------------
// Measured from an elevation: half the width across the outer ribs, and the width of one leg.
const table = (rows) => (y) => {
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < y) i++;
  const [a, u] = rows[i - 1],
    [b, v] = rows[i];
  return u + ((v - u) * (y - a)) / (b - a);
};
const half = table([[0, 62.4], [10, 60.2], [20, 57.2], [30, 52.6], [40, 47.4], [50, 42], [58, 37.6], [68, 33.6], [78, 30.4], [88, 27.4], [98, 24.6], [108, 22], [116, 20.2], [126, 18], [138, 15.7], [150, 13.9], [165, 12.1], [180, 10.7], [196, 9.5], [212, 8.6], [230, 7.8], [250, 7], [274, 6.2]]);
const leg = table([[0, 18.6], [30, 17.2], [58, 17.4], [80, 17.6], [100, 14.6], [116, 12.6], [126, 11.2], [150, 9.6], [170, 9.3], [190, 9.9]]);
const RUST = [0.2, 0.128, 0.074],
  STONE = [0.42, 0.37, 0.29];

class Panels {
  constructor() {
    this.list = [];
  }
  // Corners run left to right along the bottom, then the top. `light` darkens what sits inside.
  add(a, b, c, d, layer, across = 1, up = 1, light = 1, colour = null, inside = 0) {
    this.list.push({ p: [a, b, c, d], layer, across, up, light, colour, inside });
  }
  build(eye) {
    const far = (q) => Math.hypot(...[0, 1, 2].map((k) => (q.p[0][k] + q.p[1][k] + q.p[2][k] + q.p[3][k]) / 4 - eye[k]));
    // Painted back to front for anyone on the Trocadéro side, which is where the game is.
    this.list.sort((a, b) => far(b) - far(a));
    const position = [],
      normal = [],
      along = [],
      uv = [],
      iron = [],
      colour = [],
      index = [];
    for (const { p, layer, across, up, light, colour: own, inside } of this.list) {
      const [a, b, c, d] = p.map((v) => new THREE.Vector3(...v)),
        u = b.clone().sub(a).add(c).sub(d).normalize(),
        v = d.clone().sub(a).add(c).sub(b),
        n = u.clone().cross(v).normalize(),
        base = position.length / 3;
      // Bays taper: weigh the texture by width so the crossings stay straight.
      const wide = [b.distanceTo(a), c.distanceTo(d)];
      [a, b, c, d].forEach((q, i) => {
        position.push(q.x, q.y, q.z);
        normal.push(n.x, n.y, n.z);
        along.push(u.x, u.y, u.z);
        const w = wide[i > 1 ? 1 : 0] || 0.01;
        uv.push((i === 1 || i === 2 ? across : 0) * w, (i > 1 ? up : 0) * w, w);
        iron.push(layer, light, inside);
        const tone = 0.86 + 0.34 * Math.min(1, q.y / 280);
        colour.push(...(own ?? RUST.map((k) => k * tone)));
      });
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [["position", position, 3], ["normal", normal, 3], ["along", along, 3], ["lattice", uv, 3], ["iron", iron, 3], ["color", colour, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    g.setIndex(index);
    return g;
  }
}

function shape() {
  const P = new Panels(),
    L = LAYER;
  const range = (list) => list.slice(1).map((v, i) => [list[i], v]);
  for (let k = 0; k < 4; k++) {
    const cos = [1, 0, -1, 0][k],
      sin = [0, 1, 0, -1][k];
    // u along the face, w outwards from the axis
    const at = (u, y, w) => [u * cos + w * sin, y, w * cos - u * sin];
    const band = (y0, y1, h0, h1, layer, count, light, colour, inside) => P.add(at(-h0, y0, h0), at(h0, y0, h0), at(h1, y1, h1), at(-h1, y1, h1), layer, count, 1, light, colour, inside);
    const legs = (rows, layer) => {
      for (const [y0, y1] of rows)
        for (const s of [-1, 1]) {
          const [a, b] = [half(y0), half(y1)],
            [c, d] = [Math.max(0.01, a - leg(y0)), Math.max(0.01, b - leg(y1))];
          P.add(at(s * c, y0, a), at(s * a, y0, a), at(s * b, y1, b), at(s * d, y1, b), layer);
          P.add(at(s * c, y0, c), at(s * a, y0, c), at(s * b, y1, d), at(s * d, y1, d), layer, 1, 1, 0.62, null, 1);
          // Lifts and stairs fill the inside of each leg.
          if (k < 2 && y1 < 120) P.add(at(s * c, y0, a), at(s * a, y0, c), at(s * b, y1, d), at(s * d, y1, b), L.middle, 1, 1, 0.42, null, 1);
        }
    };
    legs(range([3.6, 13, 22.6, 32, 41]), L.leg);
    legs(range([41, 46, 54]), L.leg);
    legs(range([60, 71, 82, 92.5, 102.5]), L.leg);
    legs(range([102.5, 109, 116]), L.leg);
    legs(range([122, 133, 143, 152.5, 161.5, 170, 178, 185, 191]), L.shaft);
    // Between the legs above the second floor.
    for (const [y0, y1] of range([122, 133, 143, 152.5, 161.5, 170])) {
      const [c, d] = [half(y0) - leg(y0), half(y1) - leg(y1)];
      P.add(at(-c, y0, half(y0)), at(c, y0, half(y0)), at(d, y1, half(y1)), at(-d, y1, half(y1)), L.middle);
    }
    // One shaft from there on, its bays getting shorter as it narrows.
    for (let y = 191; y < 273.9; ) {
      const next = Math.min(274, y + Math.max(5.2, half(y) * 0.92));
      band(y, next, half(y), half(next), L.shaft, 2);
      y = next;
    }
    band(195, 197.6, half(195) + 1.1, half(197) + 1.3, L.frieze, 2);
    // Lift guides and stairs up the middle.
    for (const [y0, y1] of range([122, 150, 178, 206, 240, 274])) P.add(at(-2.1, y0, 2.1), at(2.1, y0, 2.1), at(1.9, y1, 1.9), at(-1.9, y1, 1.9), L.lace, 1, (y1 - y0) / 4.2, 0.5, null, 1);

    // Under the first floor: lace, girder, brackets, gallery.
    band(41.4, 45.6, half(41.4) + 0.3, half(45.6) + 0.3, L.lace, 20);
    band(45.6, 53.8, half(45.6) + 0.3, half(53.8) + 0.3, L.girder, 5);
    band(45.6, 53.8, half(45.6) - 9, half(53.8) - 9, L.girder, 5, 0.5, null, 1);
    band(53.8, 60.4, half(53.8) + 0.8, 40.4, L.frieze, 5);
    band(60.4, 65.2, 40.4, 40.4, L.gallery, 6);
    band(60.4, 66.4, 31.5, 31.5, L.gallery, 4, 0.7, null, 1);
    band(104, 108, half(104) + 0.25, half(108) + 0.25, L.lace, 11);
    band(108, 115, half(108) + 0.25, half(115) + 0.25, L.girder, 3);
    band(115, 121, half(115) + 0.4, 23, L.frieze, 3);
    band(121, 124.8, 23, 23, L.gallery, 4);
    band(121, 127, 17.6, 17.6, L.gallery, 3, 0.75, null, 1);
    // Floors, seen from below.
    for (const [y, w, hole] of [[59, 40, 14], [120, 22.8, 6], [277.6, 9, 0]]) P.add(at(-w, y, w), at(w, y, w), at(hole, y, hole), at(-hole, y, hole), L.plate, 6, 2, 0.4, null, 1);
    // The top: flared brackets, the gallery, a smaller deck, the lantern and the mast.
    band(271, 277.6, half(271) + 0.2, 9.2, L.frieze, 1);
    band(277.6, 281.4, 9.2, 9.2, L.gallery, 2);
    band(281.4, 285, 9.4, 8.6, L.frieze, 2);
    band(285, 290, 6.4, 5.4, L.gallery, 1);
    band(290, 293.4, 5.8, 2.6, L.plate, 1);
    band(293.4, 300, 2.6, 2, L.shaft, 1);
    band(300, 303, 2.6, 0.9, L.plate, 1);
    band(303, 318, 0.75, 0.6, L.lace, 0.5);
    band(318, 330, 0.36, 0.14, L.plate, 0.1);
    for (const y of [306, 310.5, 315]) band(y, y + 1.6, 1.5, 1.5, L.gallery, 1);

    // The great arch and the round-headed openings that carry the girder on it.
    const mid = 5.4,
      R0 = 36.4,
      R1 = 39.6,
      n = 28,
      on = (r, a) => {
        const y = mid + Math.sin(a) * r;
        return at(Math.cos(a) * r, y, half(Math.max(0, y)) + 0.55);
      };
    for (let i = 0; i < n; i++) {
      const [a, b] = [i, i + 1].map((q) => Math.PI * (1.04 - (1.08 * q) / n));
      P.add(on(R0, a), on(R0, b), on(R1, b), on(R1, a), L.arch, 1, 1);
      // The arch is a vault about two metres deep: show its underside.
      const [p, q] = [on(R0, a), on(R0, b)],
        back = ([x, y, z]) => [x - sin * 3.4, y, z - cos * 3.4];
      P.add(back(p), back(q), q, p, L.lace, 1, 1, 0.5, null, 1);
    }
    for (let i = 0; i < 24; i++) {
      const [x0, x1] = [i, i + 1].map((q) => -36 + q * 3),
        low = (x) => mid + Math.sqrt(R1 * R1 - x * x) - 0.3,
        [y0, y1] = [low(x0), low(x1)];
      const top = 41.6;
      if (Math.max(y0, y1) < top - 0.4) P.add(at(x0, y0, half(y0) + 0.4), at(x1, y1, half(y1) + 0.4), at(x1, top, half(top) + 0.4), at(x0, top, half(top) + 0.4), L.arcade, 0.5, 1);
    }
    // Masonry under each foot.
    for (const s of [-1, 1]) {
      const [a, b] = [62.4 - 13 - 13.4, 62.4 + 1.2];
      P.add(at(s * a, -1.5, b), at(s * b, -1.5, b), at(s * (b - 1.2), 4.4, b - 1.6), at(s * (a + 1.2), 4.4, b - 1.6), L.plate, 1, 0.3, 1, STONE);
      P.add(at(s * a, -1.5, a), at(s * b, -1.5, a), at(s * (b - 1.2), 4.4, a + 1.2), at(s * (a + 1.2), 4.4, a + 1.2), L.plate, 1, 0.3, 0.6, STONE);
    }
  }
  return P;
}

// ---- Light ---------------------------------------------------------------------------------
export const TOWER = {};
const night = { value: 0 };
function ironMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, transparent: true, premultipliedAlpha: true, depthWrite: false, forceSinglePass: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { ironMap: { value: map }, towerNight: night });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 along,lattice,iron;varying vec3 vAlong,vLattice,vIron;varying float vHigh;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlong=normalMatrix*along;vLattice=lattice;vIron=iron;vHigh=position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform highp sampler2DArray ironMap;uniform float towerNight;varying vec3 vAlong,vLattice,vIron;varying float vHigh;")
      .replace(
        "#include <map_fragment>",
        `vec4 bars=texture(ironMap,vec3(vLattice.xy/vLattice.z,floor(vIron.x+.5)));if(bars.a<.004)discard;bars.rgb/=bars.a;
 float shade=bars.b/.7*vIron.y;diffuseColor.rgb*=shade;diffuseColor.a=bars.a;`
      )
      .replace("#include <normal_fragment_maps>", "{vec2 lean=(bars.rg*2.-1.);vec3 T=normalize(vAlong),B=normalize(cross(normal,T));B*=faceDirection;normal=normalize(normal+T*lean.x+B*lean.y);}")
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse*=.35+.65*vIron.y;reflectedLight.indirectSpecular*=.5*vIron.y;")
      // Floodlights stand inside the structure and shine up from each floor.
      .replace(
        "#include <emissivemap_fragment>",
        `{float up=vHigh<57.?vHigh/57.:vHigh<116.?(vHigh-57.)/59.:vHigh<196.?(vHigh-116.)/80.:(vHigh-196.)/84.;
 float flood=(.34+.95*exp(-up*2.1))*mix(.62,1.25,vIron.z)*(.55+.45*bars.b/.7);flood*=mix(1.,.6,smoothstep(180.,280.,vHigh));
 totalEmissiveRadiance+=vec3(1.,.53,.15)*flood*towerNight*1.05;}`
      );
  };
  m.userData.map = map;
  m.customProgramCacheKey = () => "tower-iron";
  return m;
}
// Twenty thousand flashbulbs in life. Here a few thousand, each on a clock of its own.
function sparkles(panels, at) {
  const rnd = dice(1889),
    position = [],
    phase = [];
  const outer = panels.list.filter((p) => p.light === 1 && !p.colour);
  for (let i = 0; i < 2600; i++) {
    const { p } = outer[Math.floor(rnd() * outer.length)],
      u = rnd(),
      v = rnd();
    for (let k = 0; k < 3; k++) position.push((p[0][k] * (1 - u) + p[1][k] * u) * (1 - v) + (p[3][k] * (1 - u) + p[2][k] * u) * v);
    phase.push(rnd());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("phase", new THREE.Float32BufferAttribute(phase, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { clock: TOWER.clock, size: TOWER.size, ...hazeUniforms },
    vertexShader: `attribute float phase;uniform float clock,size;varying float vFlash;
 ${BANK}
 void main(){float t=clock*(1.6+phase*1.7)+phase*91.;vFlash=pow(max(0.,1.-fract(t)*3.2),2.)*step(.35,fract(sin(floor(t)*12.99+phase*78.2)*43758.5));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=max(1.8,size*2.6/gl_Position.w)*(.7+.6*vFlash);
  vFlash*=exp(-bankDepth((modelMatrix*vec4(position,1.)).xyz-cameraPosition));}`,
    fragmentShader: "varying float vFlash;void main(){if(vFlash<.01)discard;float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.96,.88)*7.*vFlash*exp(-d*d*3.),1.);}",
  });
  const points = new THREE.Points(g, m);
  points.position.copy(at);
  points.frustumCulled = false;
  points.visible = false;
  points.name = "towerSparkle";
  return points;
}
// The beacon: two beams that sweep the sky all evening, drawn as ribbons that face the viewer.
function beacon(at) {
  const g = new THREE.BufferGeometry(),
    end = [],
    index = [];
  for (let b = 0; b < 2; b++)
    for (let i = 0; i <= 10; i++) {
      end.push(b, i / 10, -1, b, i / 10, 1);
      const q = (b * 11 + i) * 2;
      if (i < 10) index.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    }
  g.setAttribute("position", new THREE.Float32BufferAttribute(end, 3));
  g.setIndex(index);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { clock: TOWER.clock, night, thick: TOWER.thick, ...hazeUniforms },
    vertexShader: `uniform float clock;varying vec2 vBeam;varying float vClear;
 ${BANK}
 void main(){float a=clock*.42+position.x*3.14159;vec3 d=normalize(vec3(sin(a),.045,cos(a)));float run=position.y*position.y*1500.;
  vec3 p=(modelMatrix*vec4(0.,0.,0.,1.)).xyz+d*run;vec3 side=normalize(cross(d,cameraPosition-p));
  vBeam=vec2(position.z,position.y);vClear=exp(-bankDepth(p-cameraPosition));gl_Position=projectionMatrix*viewMatrix*vec4(p+side*position.z*(1.2+run*.018),1.);}`,
    fragmentShader: "uniform float night,thick;varying vec2 vBeam;varying float vClear;void main(){float e=1.-vBeam.x*vBeam.x;gl_FragColor=vec4(vec3(.8,.88,1.)*night*thick*vClear*e*e*pow(1.-vBeam.y,1.6)*.16,1.);}",
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.copy(at).y += 291;
  mesh.frustumCulled = false;
  return mesh;
}

export function buildTower(scene, at) {
  TOWER.clock = { value: 0 };
  TOWER.size = { value: 900 };
  TOWER.thick = { value: 1 };
  const panels = shape(),
    iron = new THREE.Mesh(panels.build([0, 30, 620]), ironMaterial(tiles()));
  iron.position.copy(at);
  sitsAs(iron, (sheets) => {
    const { position, normal, lattice, iron: kind, color } = iron.geometry.attributes,
      cuts = [],
      three = (a, i) => [a.getX(i), a.getY(i), a.getZ(i)];
    sheets.geometry(
      iron.geometry,
      (i) => (cuts[kind.getX(i)] ??= cutOut(layerOf(iron.material.userData.map, kind.getX(i), true), 0.7)),
      (i) => [three(position, i).map((v, k) => v + at.getComponent(k)), three(normal, i), [lattice.getX(i) / lattice.getZ(i), lattice.getY(i) / lattice.getZ(i)], aired(three(color, i), 620)]
    );
  });
  const flashes = sparkles(panels, at),
    beams = beacon(at);
  for (const m of [iron, flashes, beams]) {
    m.userData.static = m.userData.far = true;
    m.castShadow = m.receiveShadow = false;
    m.renderOrder = -1;
    scene.add(m);
  }
  flashes.renderOrder = beams.renderOrder = 0;
  TOWER.sparkle = flashes;
  TOWER.light = (dark, visibility = 1) => {
    night.value = dark;
    beams.visible = dark > 0.05;
    TOWER.thick.value = 1 + 2.5 * (1 - visibility);
  };
  TOWER.follow = (now, high) => {
    TOWER.clock.value = now % 3600;
    TOWER.size.value = high;
  };
  return iron;
}
