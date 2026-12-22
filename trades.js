import { skin, shade } from "./kit.js";
import { ROAD_SIGNS, PLATES } from "./kit-sheets.js";
import { poster } from "./hoardings.js";
// What stands on the pavements of the avenues: terraces, stalls, stands,
// deliveries and roadworks. Every function draws round its own origin, x along
// the kerb, z towards the road, and leaves exactly the contacts it needs.
let seed = 7331;
export const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const vary = (v, by) => v * (1 + (rand() * 2 - 1) * by);
const pick = (a) => a[Math.floor(rand() * a.length)];
const { PI, sin, cos } = Math;
const S = {
  iron: skin("#23262a", { rough: 1, metal: 0.4 }),
  green: skin("#1f3a2d", { rough: 0.9, metal: 0.25 }),
  steel: skin("#b9bcbd", { layer: "metal", metal: 0.75, rough: 1.1 }),
  galva: skin("#a4aaac", { layer: "metal", metal: 0.55, rough: 1.3 }),
  brass: skin("#c89a4a", { layer: "metal", metal: 0.9, rough: 0.9 }),
  dark: skin("#17181a", { rough: 1.5 }),
  rubber: skin("#1d1d1e", { layer: "vinyl", rough: 1.7 }),
  oak: skin("#a5774b", { layer: "wood" }),
  pine: skin("#d8b583", { layer: "wood" }),
  deck: skin("#8d8272", { layer: "wood" }),
  cane: skin("#9a6a3e", { rough: 1.1 }),
  marble: skin("#e6e1d8", { layer: "render", rough: 0.35, scale: 0.4 }),
  concrete: skin("#aaa69d", { layer: "render" }),
  soil: skin("#3b2c20", { layer: "rubble", rough: 1.1, scale: 0.35 }),
  leaf: skin("#8ca27a", { layer: "leaves", rough: 1.1, foot: false }),
  sage: skin("#a7b08f", { layer: "leaves", rough: 1.1, foot: false }),
  white: skin("#e9e7e1", { rough: 0.9 }),
  red: skin("#b5231f", { rough: 0.8 }),
  orange: skin("#d9561d", { rough: 0.9 }),
  yellow: skin("#e0a31c", { rough: 0.8 }),
  lamp: skin("#fff0d2", { glow: 1, rough: 0.6, foot: false }),
  signs: skin("#ffffff", { layer: "roadSigns", rough: 0.9, foot: false }),
  boards: skin("#ffffff", { layer: "boards", glow: 0.1, foot: false }),
  card: skin("#ffffff", { layer: "card" }),
  tray: skin("#ffffff", { layer: "produce", foot: false }),
};
const cellAt = (k, n, inset = 0.006) => [(k % n) / n + inset, 1 - (Math.floor(k / n) + 1) / n + inset, ((k % n) + 1) / n - inset, 1 - Math.floor(k / n) / n - inset];
const small = (K, draw) => K.inside(true, draw);

// Clump of foliage: cards at every angle over a dark heart.
function bush(K, s, x, y, z, a, b, c, n) {
  K.lathe(shade(s, 0.32), [[0.05 * a, y - b * 0.85], [a * 0.72, y - b * 0.2], [a * 0.62, y + b * 0.45], [0, y + b * 0.75]], 7, x, 0, z);
  for (let i = 0; i < n; i++) {
    const t = (i + rand()) * 2.4,
      v = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - v * v),
      size = vary(0.62, 0.25) * Math.max(a, c),
      // Bigger bushes have more leaves, not bigger ones.
      k = Math.max(1, size / 0.24);
    K.push(x + a * 0.66 * r * cos(t), y + b * 0.62 * v, z + c * 0.66 * r * sin(t), -t + PI / 2 + rand() - 0.5, -v * 0.9 + rand() * 0.5 - 0.25, rand() * 6);
    K.both(shade(s, 0.72 + 0.42 * (v * 0.5 + 0.5) + rand() * 0.16), [-size, -size, 0], [size, -size, 0], [size, size, 0], [-size, size, 0], [0, 0, k, k]);
    K.pop();
  }
}
export function chair(K, cloth = S.cane, weave = "#d9d2bf") {
  const seat = skin(weave, { layer: "rattan" });
  K.drape(seat, (u, v) => [0.42 * (u - 0.5) * (1 - 0.12 * v), 0.46 + 0.018 * cos((u - 0.5) * 5) - 0.02 * v, 0.2 - 0.4 * v], 3, 2);
  K.drape(seat, (u, v) => [0.4 * (u - 0.5), 0.52 + 0.36 * v, -0.2 - 0.09 * v - 0.05 * cos((u - 0.5) * 3)], 4, 2, { twoSided: true });
  for (const s of [-1, 1]) {
    K.tube(cloth, [[s * 0.18, 0, 0.19], [s * 0.18, 0.45, 0.17]], 0.013, 5);
    K.tube(cloth, [[s * 0.2, 0, -0.27], [s * 0.19, 0.46, -0.19], [s * 0.2, 0.72, -0.25], [s * 0.17, 0.89, -0.3], [0, 0.92, -0.34]], 0.013, 5);
  }
  K.tube(cloth, [[-0.18, 0.24, 0.18], [-0.19, 0.24, -0.23], [0.19, 0.24, -0.23], [0.18, 0.24, 0.18]], 0.009, 4, true);
}
export function table(K, laid = rand() < 0.6) {
  const r = 0.3;
  K.lathe(S.iron, [[0.22, 0], [0.21, 0.03], [0.05, 0.07], [0.028, 0.14], [0.024, 0.66], [0.07, 0.71]], 9);
  K.lathe(S.marble, [[r - 0.01, 0.712], [r, 0.722], [r, 0.736], [r - 0.012, 0.745], [0, 0.745]], 18);
  K.lathe(S.brass, [[r + 0.002, 0.712], [r + 0.008, 0.725], [r + 0.002, 0.738]], 18);
  if (!laid) return;
  for (let i = 0; i < 2; i++) {
    const a = rand() * 6;
    K.lathe(S.white, [[0.055, 0.747], [0.06, 0.753], [0, 0.753]], 9, 0.14 * cos(a), 0, 0.14 * sin(a));
    K.lathe(S.white, [[0.018, 0.755], [0.034, 0.79], [0.036, 0.805]], 8, 0.14 * cos(a), 0, 0.14 * sin(a));
  }
  K.box(skin("#e8dcc0"), 0.09, 0.13, 0.004, 0.06, 0.81, -0.08, rand(), 0.25);
}
export function planter(K, w = 1.2, { tall = 0.62, box = S.green, bloom = null } = {}) {
  K.box(box, w, 0.46, 0.42, 0, 0.27, 0, 0, 0, 0, 0.02);
  K.box(shade(box, 1.25), w + 0.05, 0.05, 0.47, 0, 0.5, 0, 0, 0, 0, 0.014);
  for (const s of [-1, 1]) K.box(shade(box, 0.6), 0.09, 0.06, 0.34, s * (w / 2 - 0.14), 0.03, 0);
  K.quad(S.soil, [-w / 2 + 0.03, 0.51, 0.19], [w / 2 - 0.03, 0.51, 0.19], [w / 2 - 0.03, 0.51, -0.19], [-w / 2 + 0.03, 0.51, -0.19]);
  const n = Math.max(2, Math.round(w / 0.36));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    bush(K, S.leaf, x, 0.5 + tall / 2, 0, 0.27, tall * 0.56, 0.24, 9);
    if (bloom) blooms(K, bloom, x, 0.56 + tall * 0.72, 0.02, 0.23, 3);
  }
  K.rod(-w / 2 + 0.21, 0, w / 2 - 0.21, 0, 0.225, 0.5 + tall, "Jardinière");
}
function blooms(K, colour, x, y, z, size, n) {
  const s = skin(colour, { layer: "flowers", foot: false });
  for (let i = 0; i < n; i++) {
    K.push(x + (rand() - 0.5) * 0.1, y + rand() * 0.05, z, (i * PI) / n + rand(), -0.35);
    K.both(shade(s, vary(1, 0.15)), [-size, -size, 0], [size, -size, 0], [size, size, 0], [-size, size, 0], [0, 0, 1, 1]);
    K.pop();
  }
}
function menuBoard(K, k = Math.floor(rand() * 4)) {
  small(K, () => {
    for (const s of [-1, 1]) {
      K.push(0, 0, 0, s > 0 ? 0 : PI, 0, 0);
      K.push(0, 0, 0.2, 0, -0.2);
      K.box(S.oak, 0.62, 1.02, 0.03, 0, 0.51, 0, 0, 0, 0, 0.008);
      K.quad(S.boards, [-0.26, 0.09, 0.0165], [0.26, 0.09, 0.0165], [0.26, 0.95, 0.0165], [-0.26, 0.95, 0.0165], cellAt((k + (s > 0 ? 0 : 2)) % 4, 2));
      K.pop().pop();
    }
  });
  K.rod(-0.2, 0, 0.2, 0, 0.2, 1, "Ardoise");
}
// Two rows of tables with their backs to the window, hedged at both ends.
export function terrace(K, w, d = 2.5) {
  const cloth = pick([["#8f3a35", "#d9c7a0"], ["#2c5a49", "#ddd6c2"], ["#44586e", "#d7cfbb"], ["#8c5a2e", "#cdbb98"]]);
  const rows = d > 2.1 ? 2 : 1;
  for (const s of [-1, 1]) {
    K.push(s * (w / 2 - 0.25), 0, d / 2 + 0.1, PI / 2);
    planter(K, d - 0.35, { bloom: rand() < 0.5 ? "#d85f74" : null });
    K.pop();
  }
  small(K, () => {
    for (let row = 0; row < rows; row++)
      for (let x = -w / 2 + 1.1; x < w / 2 - 0.7; x += 1.42) {
        const z = 0.62 + row * 1.25 + (rand() - 0.5) * 0.12,
          tx = x + (rand() - 0.5) * 0.1;
        K.push(tx, 0, z, rand() * 6);
        table(K);
        K.disc(0, 0, 0.3, 0.75, "Table").pop();
        for (const s of [-1, 1]) {
          if (rand() < 0.1) continue;
          K.push(tx + s * vary(0.56, 0.08), 0, z - 0.03 + (rand() - 0.5) * 0.14, -s * PI / 2 + (rand() - 0.5) * 0.5);
          chair(K, S.cane, cloth[1]);
          K.disc(0, -0.04, 0.23, 0.9, "Chaise").pop();
        }
      }
  });
  if (d > 2.1) for (const x of [-w / 4, w / 4]) if (w > 5 || x < 0) parasol(K, w > 5 ? x : 0, 1.22, cloth[0]);
}
export function parasol(K, x, z, colour, r = 1.35) {
  const cloth = skin(colour, { layer: "canvas", foot: false });
  K.tube(S.white, [[x, 0.08, z], [x, 2.62, z]], 0.022, 6);
  K.lathe(S.concrete, [[0.27, 0], [0.27, 0.06], [0.06, 0.09], [0.04, 0.26]], 12, x, 0, z);
  for (let i = 0; i < 8; i++) {
    const a0 = (i * PI) / 4 + 0.2,
      a1 = a0 + PI / 4,
      s = shade(cloth, i % 2 ? 0.93 : 1.05);
    const f = (u, v) => {
      const sag = 0.06 * sin(u * PI) * v,
        q = r * v * (1 - 0.05 * sin(u * PI));
      return [x + q * (cos(a0) * (1 - u) + cos(a1) * u), 2.62 - 0.42 * v ** 1.15 - sag, z + q * (sin(a0) * (1 - u) + sin(a1) * u)];
    };
    K.drape(s, f, 2, 2);
    K.drape(shade(s, 0.55), (u, v) => f(1 - u, v), 2, 1);
    const edge = [0, 0.5, 1].map((u) => f(u, 1));
    for (let k = 0; k < 2; k++) K.both(s, [edge[k][0], edge[k][1] - 0.16, edge[k][2]], [edge[k + 1][0], edge[k + 1][1] - 0.16, edge[k + 1][2]], edge[k + 1], edge[k]);
  }
  K.disc(x, z, 0.27, 0.26, "Pied de parasol");
}
// Buckets of cut flowers on stepped boards.
const BLOOMS = ["#e8c9d4", "#d8506a", "#f0c23f", "#f4f1ea", "#b45ba3", "#e6803a", "#c3282f", "#8a6cc4", "#f3b6a4"];
export function florist(K, w = 3) {
  for (const [z, y] of [[0.32, 0.62], [0.68, 0.36], [1.02, 0.12]]) K.box(S.pine, w, 0.035, 0.34, 0, y, z, 0, 0, 0, 0.008);
  for (let x = -w / 2 + 0.08; x <= w / 2; x += (w - 0.16) / 2) K.box(S.pine, 0.05, 0.6, 0.05, x, 0.31, 0.24).box(S.pine, 0.05, 0.05, 1, x, 0.09, 0.68);
  for (const [z, y, r] of [[0.32, 0.64, 0.115], [0.68, 0.38, 0.13], [1.02, 0.14, 0.15]])
    for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += r * 2.35) {
      if (rand() < 0.05) continue;
      const h = r * 2.1,
        px = x + (rand() - 0.5) * 0.04;
      K.lathe(S.galva, [[r * 0.74, 0], [r * 0.98, h], [r * 1.05, h + 0.012], [r * 0.95, h - 0.02]], 10, px, y, z);
      small(K, () => {
        const c = pick(BLOOMS);
        bush(K, S.sage, px, y + h + 0.1, z, r * 1.15, 0.16, r * 1.1, 5);
        blooms(K, c, px, y + h + 0.23, z + 0.02, r * 1.65, 4);
      });
    }
  for (const s of [-1, 1]) {
    // An olive in a pot either side of the door.
    const x = s * (w / 2 + 0.42);
    K.lathe(skin("#b3694a", { layer: "render" }), [[0.17, 0], [0.24, 0.36], [0.27, 0.36], [0.27, 0.42], [0.22, 0.42]], 14, x, 0, 0.5);
    K.tube(skin("#7a6a58", { layer: "wood", rough: 1.2 }), [[x, 0.38, 0.5], [x + 0.03, 0.8, 0.52], [x - 0.02, 1.2, 0.49]], [0.03, 0.024, 0.02], 6);
    bush(K, S.sage, x, 1.45, 0.5, 0.34, 0.36, 0.34, 15);
    K.disc(x, 0.5, 0.27, 1.8, "Olivier");
  }
  K.body(w, 1.05, 0.95, "Fleuriste", 0, 0.66);
}
function crate(K, x, y, z, ry = 0, k = Math.floor(rand() * 16), tilt = 0, w = 0.52, d = 0.36) {
  K.push(x, y, z, ry, tilt);
  const side = [0.505, 0.755, 0.995, 0.995],
    h = 0.15;
  K.both(S.card, [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2], side);
  K.both(S.card, [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [w / 2, h, -d / 2], [w / 2, h, d / 2], side);
  K.both(S.card, [-w / 2, 0, -d / 2], [-w / 2, 0, d / 2], [-w / 2, h, d / 2], [-w / 2, h, -d / 2], side);
  K.quad(S.card, [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2], [-w / 2, h, -d / 2], [w / 2, h, -d / 2], side);
  if (k >= 0) {
    const [u0, v0, u1, v1] = cellAt(k, 4, 0.012);
    K.drape(S.tray, (u, v) => [(u - 0.5) * (w - 0.02), h - 0.045 + 0.075 * sin(u * PI) * sin(v * PI), (0.5 - v) * (d - 0.02)], 5, 4, { cell: [u0, v0, u1, v1] });
  }
  K.pop();
}
export function greengrocer(K, w = 3.2) {
  for (const s of [-1, 1]) K.box(S.pine, 0.05, 0.72, 0.9, s * (w / 2 - 0.1), 0.36, 0.6);
  K.box(S.green, w, 0.34, 0.03, 0, 0.34, 1.06, 0, 0, 0, 0.006);
  small(K, () => {
    for (let row = 0; row < 3; row++) for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.56) crate(K, x, 0.52 + row * 0.16, 0.92 - row * 0.36, (rand() - 0.5) * 0.05, undefined, 0.38);
    for (let i = 0; i < 4; i++) crate(K, w / 2 + 0.42, i * 0.16, 0.45, (rand() - 0.5) * 0.12, i === 3 ? 8 : -1);
    for (let i = 0; i < 5; i++) K.box(skin("#f2ecd8"), 0.13, 0.09, 0.006, -w / 2 + 0.4 + (i * (w - 0.8)) / 4, 0.78, 1.02, 0, -0.3);
  });
  K.body(w, 0.95, 0.95, "Primeur", 0, 0.62);
  K.body(0.54, 0.38, 0.7, "Cageots", w / 2 + 0.42, 0.45);
}
export function bookTrolley(K) {
  for (const s of [-1, 1]) {
    K.box(S.oak, 0.04, 0.95, 0.5, s * 0.6, 0.6, 0.45);
    for (const z of [0.27, 0.63]) K.lathe(S.dark, [[0, -0.015], [0.05, -0.015], [0.05, 0.015], [0, 0.015]], 8, s * 0.6, 0.06, z);
  }
  for (const y of [0.35, 0.72]) {
    K.box(S.oak, 1.2, 0.03, 0.46, 0, y, 0.45);
    small(K, () => {
      for (let x = -0.55; x < 0.53; ) {
        const t = 0.018 + rand() * 0.03,
          h = 0.17 + rand() * 0.1;
        K.box(skin(pick(["#7a2f2a", "#2f4a5e", "#d9cba8", "#3f5a3c", "#b98a3a", "#e6dfcf", "#4a3a52", "#1f2a33"]), { rough: 1.6 }), t, h, 0.16, x + t / 2, y + 0.015 + h / 2, 0.55, 0, -0.12, 0, 0.002);
        x += t + 0.002;
      }
    });
  }
  K.body(1.26, 0.5, 1.05, "Livres", 0, 0.45);
}
// Covered market stall: tubular frame, sagging sheet, trestles of produce.
export function stall(K, w = 4, { tint = pick(["#d9d3c3", "#b9786a", "#cfc8b6", "#8fa596", "#d8c08c", "#a3b0ba", "#e4ddcc"]), kind = pick(["veg", "veg", "fish", "flowers", "cloth"]) } = {}) {
  const cloth = skin(tint, { layer: "canvas", foot: false }),
    under = shade(cloth, 0.6),
    d = 2.5;
  for (const x of [-w / 2, 0, w / 2])
    for (const z of [0.1, d]) {
      K.tube(S.galva, [[x, 0, z], [x, z > 1 ? 2.2 : 2.55, z]], 0.021, 5);
      K.disc(x, z, 0.05, 2.4, "Montant");
    }
  for (const [z, y] of [[0.1, 2.55], [d, 2.2]]) K.tube(S.galva, [[-w / 2, y, z], [w / 2, y, z]], 0.019, 5);
  const top = (u, v) => [(u - 0.5) * (w + 0.3), 2.58 - 0.45 * v - 0.075 * sin(v * PI) * (0.6 + 0.4 * cos(u * 12)) - 0.03 * sin(u * w * 3), -0.05 + (d + 0.5) * v];
  K.drape(cloth, (u, v) => top(u, 1 - v), 10, 4);
  K.drape(under, top, 8, 2);
  K.drape(cloth, (u, v) => [(u - 0.5) * (w + 0.3), 2.13 - 0.24 * (1 - v), d + 0.45 + 0.02 * sin(u * 40) * (1 - v)], 12, 1, { twoSided: true });
  if (rand() < 0.6) K.drape(shade(cloth, 0.86), (u, v) => [w / 2 + 0.05 + 0.04 * sin(v * 5 + u * 3), 0.7 + 1.75 * v - 0.35 * v * u, 0.1 + 2.3 * u], 4, 3, { twoSided: true });
  K.box(S.pine, w - 0.3, 0.03, 0.95, 0, 0.8, 1.6, 0, 0.1);
  K.drape(shade(cloth, 0.8), (u, v) => [(u - 0.5) * (w - 0.3), 0.06 + 0.68 * v, 2.1 + 0.018 * sin(u * 34) * (1 - v)], 12, 1);
  small(K, () => {
    if (kind === "cloth")
      for (let i = 0; i < w * 5; i++) {
        const c = skin(pick(["#b5453d", "#e4d5b0", "#31577b", "#6d8a5a", "#d9a441", "#ded8cc", "#7a4a6b"]), { layer: "canvas" }),
          n = 1 + Math.floor(rand() * 5);
        for (let k = 0; k < n; k++) K.box(shade(c, vary(1, 0.2)), 0.3, 0.035, 0.24, -w / 2 + 0.4 + (i % (w * 2.5)) * 0.38, 0.86 + k * 0.036, 1.35 + Math.floor(i / (w * 2.5)) * 0.42, rand() * 0.2);
      }
    else
      for (let row = 0; row < 2; row++)
        for (let x = -w / 2 + 0.45; x < w / 2 - 0.3; x += 0.55) {
          if (kind === "flowers") {
            K.lathe(S.galva, [[0.09, 0], [0.12, 0.24]], 8, x, 0.82, 1.4 + row * 0.42);
            blooms(K, pick(BLOOMS), x, 1.2, 1.4 + row * 0.42, 0.24, 4);
          } else crate(K, x, 0.86 - row * 0.05, 1.42 + row * 0.4, (rand() - 0.5) * 0.06, kind === "fish" ? pick([9, 13]) : undefined, 0.16);
        }
    for (const x of [-w / 3, w / 3]) {
      K.tube(S.dark, [[x, 2.4, 1.2], [x, 2.05, 1.2]], 0.006, 4);
      K.lathe(S.lamp, [[0, 1.93], [0.045, 1.96], [0.05, 2], [0.02, 2.06]], 8, x, 0, 1.2);
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 1 + rand() * 3; j++) crate(K, -w / 2 + 0.45 + i * 0.62, j * 0.155, 0.35, (rand() - 0.5) * 0.2, j > 1 ? 4 : -1);
    K.box(S.white, 0.34, 0.1, 0.3, w / 2 - 0.55, 0.92, 1.05).box(S.steel, 0.3, 0.012, 0.26, w / 2 - 0.55, 1.0, 1.05).box(S.dark, 0.22, 0.12, 0.04, w / 2 - 0.55, 1.1, 0.9);
  });
  K.body(w - 0.28, 1.0, 0.95, "Étal", 0, 1.62);
  K.rod(-w / 2 + 0.3, 0.35, w / 2 - 1.4, 0.35, 0.2, 0.5, "Cageots");
}
export function crowdBarrier(K, w = 2.2) {
  K.tube(S.galva, [[-w / 2, 0.2, 0], [-w / 2, 0.98, 0], [-w / 2 + 0.12, 1.08, 0], [w / 2 - 0.12, 1.08, 0], [w / 2, 0.98, 0], [w / 2, 0.2, 0]], 0.019, 6);
  K.tube(S.galva, [[-w / 2, 0.22, 0], [w / 2, 0.22, 0]], 0.014, 5);
  small(K, () => {
    for (let i = 1; i < 14; i++) K.tube(S.galva, [[-w / 2 + (i * w) / 14, 0.22, 0], [-w / 2 + (i * w) / 14, 1.07, 0]], 0.008, 4);
  });
  for (const s of [-1, 1]) K.tube(S.galva, [[s * (w / 2 - 0.25), 0.02, -0.3], [s * (w / 2 - 0.25), 0.2, 0], [s * (w / 2 - 0.25), 0.02, 0.3]], 0.016, 5);
  K.rod(-w / 2, 0, w / 2, 0, 0.03, 1.1, "Barrière");
}
// Panelled site fence on concrete feet, a red and white band at the foot.
export function siteFence(K, w = 2, tint = "#8fa39a") {
  const s = shade(skin(tint, { layer: "sheeting" }), vary(0.94, 0.09));
  K.box(s, w - 0.02, 1.62, 0.025, 0, 1.2, 0, 0, 0, 0, 0.004);
  for (const f of [1, -1]) K.quad(S.signs, [-f * (w / 2 - 0.02), 0.2, f * 0.016], [f * (w / 2 - 0.02), 0.2, f * 0.016], [f * (w / 2 - 0.02), 0.39, f * 0.016], [-f * (w / 2 - 0.02), 0.39, f * 0.016], [0.01, 0.02, 0.49, 0.235]);
  K.box(S.white, w - 0.02, 0.2, 0.02, 0, 0.295, 0, 0, 0, 0, 0.004);
  for (const e of [-1, 1]) K.tube(S.galva, [[(e * w) / 2, 0.08, 0], [(e * w) / 2, 2.05, 0]], 0.022, 5);
  K.box(S.concrete, 0.24, 0.13, 0.66, -w / 2, 0.065, 0, vary(0, 1), 0, 0, 0.03);
  K.rod(-w / 2, 0, w / 2, 0, 0.03, 2.05, "Palissade");
  K.rod(-w / 2, -0.2, -w / 2, 0.2, 0.12, 0.13, "Plot");
}
export function boardBarrier(K, w = 1.6) {
  // Low red and white works barrier, slightly askew, with a flashing lamp.
  for (const y of [0.42, 0.86]) {
    K.box(S.white, w, 0.2, 0.03, 0, y, 0, 0, 0, 0, 0.005);
    for (const f of [1, -1]) K.quad(S.signs, [(-f * w) / 2, y - 0.095, f * 0.017], [(f * w) / 2, y - 0.095, f * 0.017], [(f * w) / 2, y + 0.095, f * 0.017], [(-f * w) / 2, y + 0.095, f * 0.017], [0.01, 0.02, 0.49, 0.235]);
  }
  for (const s of [-1, 1]) K.box(S.galva, 0.05, 1, 0.05, s * (w / 2 - 0.12), 0.5, 0).box(S.rubber, 0.16, 0.07, 0.6, s * (w / 2 - 0.12), 0.035, 0);
  K.lathe(skin("#ffb347", { glow: 1, rough: 0.6 }), [[0.05, 0.98], [0.075, 1.0], [0.075, 1.12], [0.04, 1.15], [0, 1.15]], 10, w / 2 - 0.12);
  K.rod(-w / 2, 0, w / 2, 0, 0.04, 1, "Barrière de chantier");
}
const post = (K, h) => {
  K.tube(S.galva, [[0, 0, 0], [0, h, 0]], 0.03, 7);
  K.lathe(S.concrete, [[0.09, 0], [0.07, 0.02], [0.03, 0.03]], 8);
  K.disc(0, 0, 0.045, h, "Panneau");
};
// Road signs on one post, the lowest face 2.2 m up as the rule asks.
export function signPost(K, names, size = 0.6) {
  let y = 2.2;
  for (const name of [...names].reverse()) {
    const [u0, v0, u1, v1] = cellAt(ROAD_SIGNS[name], 4, 0.004),
      s = name === "permit" ? 0.4 : size;
    K.quad(S.signs, [-s / 2, y, 0.05], [s / 2, y, 0.05], [s / 2, y + s, 0.05], [-s / 2, y + s, 0.05], [u0, v0, u1, v1]);
    K.quad({ ...shade(S.signs, 0.35), s: S.signs.s }, [s / 2, y, 0.042], [-s / 2, y, 0.042], [-s / 2, y + s, 0.042], [s / 2, y + s, 0.042], [u1, v0, u0, v1]);
    K.box(S.galva, 0.05, 0.05, 0.06, 0, y + s / 2, 0.02);
    y += s + 0.08;
  }
  post(K, y + 0.05);
}
// Blue enamel plate screwed to a corner building, 2.5 m up.
export function streetPlate(K, name, y = 2.55) {
  const k = PLATES[name],
    s = skin("#ffffff", { layer: "plates", foot: false }),
    u = (k % 2) / 2,
    v = 1 - (Math.floor(k / 2) + 1) / 4;
  K.box(skin("#1c4433"), 0.74, 0.39, 0.02, 0, y, 0.012, 0, 0, 0, 0.004);
  K.quad(s, [-0.36, y - 0.18, 0.024], [0.36, y - 0.18, 0.024], [0.36, y + 0.18, 0.024], [-0.36, y + 0.18, 0.024], [u + 0.003, v + 0.003, u + 0.497, v + 0.247]);
}
export function cone(K, x, z) {
  small(K, () => {
    K.lathe(S.orange, [[0.15, 0.03], [0.12, 0.2]], 10, x, 0, z).lathe(S.white, [[0.12, 0.2], [0.09, 0.36]], 10, x, 0, z).lathe(S.orange, [[0.09, 0.36], [0.03, 0.68], [0, 0.69]], 10, x, 0, z);
    K.box(S.rubber, 0.38, 0.035, 0.38, x, 0.018, z, rand());
  });
  K.disc(x, z, 0.16, 0.7, "Cône");
}
// Builder's skip filled with plaster, brick and an old door.
export function skip(K) {
  const tub = skin("#c9a02b", { rough: 1.2 }),
    L = 1.75,
    W = 0.92,
    H = 1.25;
  const rim = (t, y) => [[-L * t, y, W], [L * t, y, W], [L * t, y, -W], [-L * t, y, -W]];
  const lo = rim(0.68, 0.16),
    hi = rim(1, H);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    K.quad(tub, lo[i], lo[j], hi[j], hi[i]);
    K.quad(shade(tub, 0.55), lo[j], lo[i], hi[i], hi[j]);
    K.tube(shade(tub, 0.9), [hi[i], hi[j]], 0.045, 6);
  }
  for (const s of [-1, 1]) for (const x of [-0.85, 0, 0.85]) K.box(shade(tub, 0.85), 0.09, 1.02, 0.06, x, 0.7, s * (W + 0.02), 0, 0, x * 0.18, 0.015);
  for (const x of [-0.8, 0.8]) K.box(S.dark, 0.14, 0.16, 1.7, x, 0.08, 0);
  K.drape(skin("#d5cdc0", { layer: "rubble" }), (u, v) => {
    const x = (u - 0.5) * 2 * L * 0.96,
      z = (0.5 - v) * 2 * W * 0.96,
      rise = sin(u * PI) ** 0.6 * sin(v * PI) ** 0.6;
    return [x, H - 0.24 + 0.5 * rise * (0.75 + 0.25 * sin(x * 4.1 + z * 3)) + 0.05 * sin(x * 13) * sin(z * 11), z];
  }, 14, 8);
  K.box(skin("#9fb0a6", { layer: "render", rough: 0.9 }), 0.78, 2.0, 0.045, 0.5, 1.6, 0.1, 0.3, -1.05, 0.3);
  for (let i = 0; i < 5; i++) K.box(S.pine, vary(1.3, 0.4), 0.05, 0.1, vary(-0.4, 1), 1.55 + rand() * 0.12, (rand() - 0.5), rand() * 3, 0.2, (rand() - 0.5) * 0.7);
  for (const s of [-1, 1]) for (const f of [1, -1]) K.quad(S.signs, [s * 1.35 - f * 0.2, 0.85, f * (W + 0.07)], [s * 1.35 + f * 0.2, 0.85, f * (W + 0.07)], [s * 1.35 + f * 0.2, 1.05, f * (W + 0.07)], [s * 1.35 - f * 0.2, 1.05, f * (W + 0.07)], [0.01, 0.02, 0.24, 0.235]);
  K.body(3.5, 1.86, 1.3, "Benne");
}
// Furniture hoist against a facade, with a household waiting on the pavement.
// The frame's origin is the wall; the ladder leans back on it.
export function removal(K, top = 12.5) {
  const foot = 4.4,
    len = Math.hypot(top, foot),
    a = Math.atan2(top, foot);
  K.box(S.red, 1.5, 0.22, 2.2, 0, 0.56, foot + 0.2, 0, 0, 0, 0.04);
  K.box(S.steel, 0.8, 0.5, 0.7, 0, 0.92, foot + 0.9, 0, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    K.push(s * 0.82, 0.34, foot + 0.35, 0, 0, PI / 2);
    K.lathe(S.rubber, [[0, -0.09], [0.2, -0.09], [0.33, -0.07], [0.34, 0], [0.33, 0.07], [0.2, 0.09], [0, 0.09]], 18);
    K.lathe(S.steel, [[0, -0.095], [0.17, -0.095]], 12);
    K.lathe(S.steel, [[0.17, 0.095], [0, 0.095]], 12).pop();
    K.tube(S.steel, [[s * 0.6, 0.5, foot - 0.7], [s * 1.05, 0.03, foot - 0.9]], 0.035, 6).tube(S.steel, [[s * 0.6, 0.5, foot + 1.1], [s * 1.05, 0.03, foot + 1.4]], 0.035, 6);
    K.tube(S.steel, [[s * 0.33, 0.7, foot], [s * 0.33, 0.7 + top - 0.7, 0.35]], 0.04, 6).tube(S.steel, [[s * 0.33, 0.58, foot - 0.16], [s * 0.33, top - 0.14, 0.2]], 0.024, 5);
  }
  for (let t = 0.04; t < 1; t += 0.5 / len) K.box(S.steel, 0.66, 0.035, 0.035, 0, 0.7 + (top - 0.7) * t, foot + (0.35 - foot) * t, 0, -(PI / 2 - a));
  // The platform on its way up.
  const t = 0.57,
    y = 0.75 + (top - 0.7) * t,
    z = foot + (0.35 - foot) * t;
  K.box(S.deck, 1.0, 0.05, 0.95, 0, y + 0.1, z + 0.42, 0, 0, 0, 0.01);
  boxes(K, -0.22, y + 0.13, z + 0.45, 2);
  boxes(K, 0.25, y + 0.13, z + 0.5, 1);
  K.body(1.9, 2.9, 1.2, "Monte-meubles", 0, foot + 0.2);
  // Sofa under a blanket, a standard lamp, a rolled rug, cartons.
  K.push(2.6, 0, 1.6, 0.12);
  armchair(K, 1.7);
  K.body(1.7, 0.85, 0.85, "Canapé").pop();
  K.tube(skin("#8a4a3c", { layer: "canvas" }), [[1.3, 0.12, 0.7], [3.4, 0.14, 0.62]], 0.12, 10).rod(1.3, 0.7, 3.4, 0.62, 0.12, 0.25, "Tapis");
  K.lathe(S.brass, [[0.15, 0], [0.14, 0.025], [0.014, 0.05], [0.012, 1.45]], 12, 3.85, 0, 1.4);
  K.lathe(skin("#efe2c4", { layer: "canvas" }), [[0.23, 1.36], [0.15, 1.68]], 14, 3.85, 0, 1.4).disc(3.85, 1.4, 0.18, 1.6, "Lampadaire");
  for (const [x, z2, n] of [[-1.9, 1.1, 3], [-2.5, 1.25, 2], [-2.1, 1.75, 1]]) {
    boxes(K, x, 0, z2, n);
    K.body(0.54, 0.42, n * 0.38, "Cartons", x, z2);
  }
  for (const [x, z2] of [[-1.7, foot + 2.2], [1.7, foot + 2.3], [0, foot + 2.3]]) cone(K, x, z2);
}
export function boxes(K, x, y, z, n) {
  for (let i = 0; i < n; i++) {
    const w = vary(0.5, 0.08),
      h = 0.37,
      d = vary(0.38, 0.08);
    K.push(x + (rand() - 0.5) * 0.05, y + i * h, z + (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.3);
    const face = (p, q, r, s, k) => K.quad(S.card, p, q, r, s, [0.01, k ? 0.5 : 0.01, 0.49, k ? 0.99 : 0.49]);
    const [a, b] = [w / 2, d / 2];
    face([-a, 0, b], [a, 0, b], [a, h, b], [-a, h, b], i % 2);
    face([a, 0, b], [a, 0, -b], [a, h, -b], [a, h, b], 1);
    face([a, 0, -b], [-a, 0, -b], [-a, h, -b], [a, h, -b], 0);
    face([-a, 0, -b], [-a, 0, b], [-a, h, b], [-a, h, -b], 1);
    K.quad(S.card, [-a, h, b], [a, h, b], [a, h, -b], [-a, h, -b], [0.01, 0.44, 0.49, 0.56]);
    K.pop();
  }
}
function armchair(K, w) {
  const c = skin("#4f6a63", { layer: "vinyl", rough: 1.5 });
  K.box(c, w - 0.1, 0.24, 0.8, 0, 0.26, 0, 0, 0, 0, 0.06);
  for (let i = 0; i < 2; i++) K.box(shade(c, 1.12), (w - 0.42) / 2 - 0.02, 0.16, 0.62, (i - 0.5) * ((w - 0.42) / 2), 0.45, 0.06, 0, 0, 0, 0.055);
  K.box(c, w - 0.1, 0.5, 0.2, 0, 0.6, -0.33, 0, -0.14, 0, 0.08);
  for (const s of [-1, 1]) K.box(c, 0.2, 0.36, 0.82, s * (w / 2 - 0.12), 0.48, 0, 0, 0, 0, 0.08);
  for (const x of [-1, 1]) for (const z of [-1, 1]) K.lathe(S.oak, [[0.018, 0], [0.03, 0.14]], 6, x * (w / 2 - 0.16), 0, z * 0.33);
}
// Shelter in the manner of the city's own: slim posts, a curved glass roof,
// a perch, and one lit panel at the end. `glass` collects the clear panes.
export function busShelter(K, glass, w = 4.2) {
  const d = 1.45,
    grey = skin("#4a5250", { rough: 0.9, metal: 0.35 });
  for (const x of [-w / 2 + 0.1, 0, w / 2 - 0.1]) {
    K.tube(grey, [[x, 0, -d / 2], [x, 2.25, -d / 2], [x, 2.44, -d / 2 + 0.12], [x, 2.52, 0], [x, 2.46, d / 2 + 0.2]], [0.045, 0.04, 0.035, 0.03, 0.022], 7);
    K.disc(x, -d / 2, 0.05, 2.4, "Abribus");
  }
  K.tube(grey, [[-w / 2, 2.455, d / 2 + 0.21], [w / 2, 2.455, d / 2 + 0.21]], 0.03, 6).tube(grey, [[-w / 2, 2.32, -d / 2], [w / 2, 2.32, -d / 2]], 0.03, 6);
  const roof = [[-d / 2 - 0.02, 2.33], [-d / 2 + 0.14, 2.47], [0, 2.55], [d / 2 + 0.2, 2.49]];
  for (let i = 0; i < 3; i++) glass(K, [-w / 2, roof[i][1], roof[i][0]], [w / 2, roof[i][1], roof[i][0]], [w / 2, roof[i + 1][1], roof[i + 1][0]], [-w / 2, roof[i + 1][1], roof[i + 1][0]]);
  for (const [a, b] of [[-w / 2 + 0.16, -0.05], [0.05, w / 2 - 0.16]]) {
    glass(K, [a, 0.28, -d / 2], [b, 0.28, -d / 2], [b, 2.18, -d / 2], [a, 2.18, -d / 2]);
    for (const x of [a + 0.3, b - 0.3]) for (const y of [0.34, 2.1]) K.lathe(S.steel, [[0, -0.02], [0.025, -0.02], [0.025, 0.02], [0, 0.02]], 8, x, y, -d / 2);
  }
  K.rod(-w / 2, -d / 2, w / 2, -d / 2, 0.03, 2.3, "Vitre d'abribus");
  for (let i = 0; i < 4; i++) K.box(S.oak, w * 0.55, 0.028, 0.075, -0.45, 0.52, -d / 2 + 0.2 + i * 0.09, 0, 0, 0, 0.008);
  for (const x of [-w * 0.27 - 0.45, w * 0.27 - 0.45]) K.tube(grey, [[x + 0.1, 0, -d / 2 + 0.35], [x + 0.1, 0.5, -d / 2 + 0.35]], 0.025, 6);
  K.rod(-w * 0.27 - 0.4, -d / 2 + 0.32, w * 0.27 - 0.45, -d / 2 + 0.32, 0.17, 0.54, "Banc d'abribus");
  // Route card on the glass, stop sign on the roof edge.
  K.quad(S.signs, [0.5, 1.0, -d / 2 + 0.02], [1.05, 1.0, -d / 2 + 0.02], [1.05, 1.75, -d / 2 + 0.02], [0.5, 1.75, -d / 2 + 0.02], [0.785, 0.01, 0.97, 0.245]);
  K.push(w / 2 - 0.05, 0, 0, PI / 2);
  K.box(grey, 1.3, 1.95, 0.14, 0, 1.28, 0, 0, 0, 0, 0.03);
  for (const s of [-1, 1]) K.box(grey, 0.09, 0.4, 0.1, s * 0.5, 0.2, 0);
  for (const f of [0, PI]) {
    K.push(0, 1.28, 0, f);
    poster.draw(K, 1.14, 1.72, 0.075);
    K.pop();
  }
  K.rod(-0.6, 0, 0.6, 0, 0.07, 2.3, "Panneau d'abribus").pop();
}
// Facade under repair: decks, standards, green net, hoarding at street level.
export function scaffold(K, w, h) {
  const d = 1.15,
    tint = skin("#a3bfae", { layer: "net", foot: false }),
    bays = Math.round(w / 2.4);
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + (i * w) / bays;
    for (const z of [0.25, d]) K.tube(S.galva, [[x, 0, z], [x, h + 0.9, z]], 0.024, 5);
    K.box(S.pine, 0.3, 0.04, 1.3, x, 0.02, 0.7);
  }
  for (let y = 2.35; y < h; y += 2) {
    K.box(S.deck, w, 0.05, d - 0.22, 0, y, d / 2 + 0.12, 0, 0, 0, 0.01);
    for (const [q, z] of [[0.5, d], [1, d], [0, 0.25], [0, d]]) K.tube(S.galva, [[-w / 2, y + q, z], [w / 2, y + q, z]], 0.02, 4);
    K.box(S.pine, w, 0.15, 0.025, 0, y + 0.1, d - 0.03);
    const x = -w / 2 + w * (0.2 + 0.6 * rand());
    if (y > 2.4) K.tube(S.galva, [[x, y - 2, 0.45], [x + 0.9, y, 0.45]], 0.02, 4).tube(S.galva, [[x + 0.3, y - 2, 0.45], [x + 1.2, y, 0.45]], 0.02, 4);
  }
  for (let i = 0; i < bays; i += 2) K.tube(S.galva, [[-w / 2 + (i * w) / bays, 2.3, d + 0.03], [-w / 2 + ((i + 1) * w) / bays, 4.3, d + 0.03], [-w / 2 + (i * w) / bays, 6.3, d + 0.03]], 0.02, 4);
  // The net bellies between its ties and stops short on one bay.
  for (let i = 0; i < bays; i++) {
    const a = -w / 2 + (i * w) / bays,
      b = a + w / bays,
      top = i === bays - 2 ? h * 0.72 : h + 0.8;
    K.drape(tint, (u, v) => [a + (b - a) * u, 2.4 + (top - 2.4) * v, d + 0.06 + 0.13 * sin(u * PI) * (0.5 + 0.5 * sin(v * 17 + i))], 4, 12, { twoSided: true });
  }
  const hoarding = skin("#d9d6cc", { layer: "sheeting" });
  K.box(hoarding, w + 0.3, 2.3, 0.05, 0, 1.17, d + 0.12, 0, 0, 0, 0.01);
  for (const s of [-1, 1]) K.box(hoarding, 0.05, 2.3, d, s * (w / 2 + 0.13), 1.17, d / 2 + 0.1);
  K.quad(S.signs, [-0.35, 1.2, d + 0.15], [0.35, 1.2, d + 0.15], [0.35, 1.9, d + 0.15], [-0.35, 1.9, d + 0.15], cellAt(ROAD_SIGNS.works, 4));
  K.quad(S.signs, [0.6, 1.15, d + 0.15], [1.0, 1.15, d + 0.15], [1.0, 1.7, d + 0.15], [0.6, 1.7, d + 0.15], [0.785, 0.01, 0.97, 0.245]);
  for (let x = -w / 2; x <= w / 2; x += 2.4) K.lathe(skin("#ffcf8a", { glow: 1 }), [[0.05, 2.32], [0.06, 2.36], [0.05, 2.46], [0, 2.48]], 8, x, 0, d + 0.12);
  K.rod(-w / 2 - 0.13, d + 0.12, w / 2 + 0.13, d + 0.12, 0.03, 2.35, "Palissade");
  for (const s of [-1, 1]) K.rod(s * (w / 2 + 0.13), 0, s * (w / 2 + 0.13), d + 0.12, 0.03, 2.35, "Palissade");
}
// Mini excavator, bucket resting on the spoil.
export function digger(K) {
  const y = S.yellow;
  for (const s of [-1, 1]) {
    K.push(s * 0.6, 0, 0);
    K.drape(S.rubber, (u, v) => {
      const a = u * 2 * PI;
      return [0.28 * (v - 0.5), 0.245 + 0.24 * sin(a), 0.78 * Math.sign(cos(a)) * Math.abs(cos(a)) ** 0.4];
    }, 24, 1);
    K.box(S.dark, 0.2, 0.26, 1.3, 0, 0.24, 0, 0, 0, 0, 0.05);
    for (const z of [-0.6, -0.2, 0.2, 0.6]) {
      K.push(0, 0.2, z, 0, 0, PI / 2);
      K.lathe(S.galva, [[0, -0.13], [0.12, -0.13], [0.12, 0.13], [0, 0.13]], 10).pop();
    }
    K.pop();
  }
  K.lathe(S.dark, [[0.36, 0.42], [0.36, 0.55]], 14);
  K.push(0, 0, 0, 0.45);
  K.box(y, 1.25, 0.42, 1.5, 0, 0.78, -0.2, 0, 0, 0, 0.09).box(shade(y, 0.92), 1.2, 0.42, 0.55, 0, 1.12, -0.68, 0, 0, 0, 0.12);
  for (const x of [-0.5, 0.5]) for (const z of [-0.42, 0.42]) K.tube(S.dark, [[x, 0.98, z], [x, 2.3, z * 0.8]], 0.035, 6);
  K.box(y, 1.16, 0.07, 1.05, 0, 2.33, 0, 0, 0, 0, 0.03).box(S.rubber, 0.44, 0.1, 0.42, -0.05, 1.12, 0.02, 0, 0, 0, 0.04).box(S.rubber, 0.42, 0.5, 0.1, -0.05, 1.38, -0.2, 0, -0.1, 0, 0.04);
  const boom = [[0.42, 0.85, 0.6], [0.42, 1.75, 1.25], [0.42, 1.95, 1.95], [0.42, 1.0, 2.6]];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [boom[i], boom[i + 1]],
      l = Math.hypot(b[1] - a[1], b[2] - a[2]);
    K.push(a[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, -Math.atan2(b[1] - a[1], b[2] - a[2]));
    K.box(y, 0.17, 0.2 - i * 0.02, l + 0.12, 0, 0, 0, 0, 0, 0, 0.03).pop();
  }
  K.tube(S.steel, [[0.42, 0.95, 0.95], [0.42, 1.55, 1.3]], 0.03, 6).tube(S.dark, [[0.42, 2.08, 1.35], [0.42, 2.12, 1.85]], 0.045, 6);
  K.drape(S.galva, (u, v) => [0.17 + 0.5 * u, 0.62 + 0.34 * cos(v * 4 - 0.6), 2.55 + 0.3 * sin(v * 4 - 0.6)], 1, 8, { twoSided: true });
  K.rod(0.42, 0.7, 0.42, 2.7, 0.14, 2.1, "Pelleteuse", { minY: K.ground + 0.4 }).pop();
  K.body(1.5, 1.7, 2.3, "Pelleteuse");
}
export function spoil(K, r = 1.3, h = 0.75, tint = "#b79a72") {
  K.drape(skin(tint, { layer: "rubble", scale: 1.3 }), (u, v) => {
    const a = u * 2 * PI,
      q = r * v * (1 + 0.13 * sin(a * 3 + 1) + 0.06 * sin(a * 7));
    return [q * cos(a), h * (1 - v) ** 1.2 * (1 + 0.1 * sin(a * 2)) - 0.03 * v, q * sin(a)];
  }, 18, 5);
  K.disc(0, 0, r * 0.62, h * 0.8, "Déblais");
}
// Heavy tub with a small tree: what the city drops to close a street gently.
export function tub(K, r = 0.62) {
  const c = skin(pick(["#8e8a80", "#a49d8f", "#77766f"]), { layer: "render" });
  K.lathe(c, [[r * 0.72, 0], [r * 0.78, 0.05], [r * 0.98, 0.62], [r, 0.7], [r * 1.03, 0.72], [r * 1.03, 0.8], [r * 0.92, 0.81], [r * 0.9, 0.7]], 20);
  K.lathe(S.soil, [[r * 0.9, 0.72], [0, 0.76]], 12);
  K.tube(skin("#75665a", { layer: "wood", rough: 1.3 }), [[0, 0.7, 0], [0.05, 1.2, 0.02], [0.02, 1.8, -0.03]], [0.045, 0.035, 0.028], 7);
  bush(K, pick([S.leaf, S.sage]), 0.02, 2.25, 0, 0.62, 0.62, 0.62, 26);
  small(K, () => {
    for (let i = 0; i < 6; i++) blooms(K, pick(["#d86a7c", "#f0e6dc", "#c05a9a"]), r * 0.6 * cos(i * 1.05), 0.86, r * 0.6 * sin(i * 1.05), 0.19, 2);
  });
  K.disc(0, 0, r, 0.81, "Bac").disc(0, 0, 0.1, 2.6, "Bac");
}
// The slim anti-parking post of every Paris kerb.
export function bollard(K, x, z) {
  small(K, () => K.lathe(S.iron, [[0.055, 0], [0.052, 0.06], [0.036, 0.09], [0.034, 0.82], [0.045, 0.85], [0.046, 0.88], [0.03, 0.9], [0.052, 0.96], [0.044, 1.02], [0, 1.045]], 9, x, 0, z));
  K.disc(x, z, 0.05, 1.04, "Potelet");
}
export function cycleSeparator(K, w = 1.6) {
  // Low granite block, rounded where pedals and rims find it.
  K.box(skin("#a9a59b", { layer: "render" }), w, 0.19, 0.2, 0, 0.055, 0, 0, 0, 0, 0.055);
  K.rod(-w / 2 + 0.09, 0, w / 2 - 0.09, 0, 0.1, 0.15, "Séparateur");
}
export function cabinet(K) {
  const g = skin(pick(["#6f7a74", "#8b8c84", "#4d5a50"]), { rough: 1.2 });
  K.box(S.concrete, 1.06, 0.12, 0.42, 0, 0.05, 0).box(g, 1, 1.12, 0.36, 0, 0.67, 0, 0, 0, 0, 0.02).box(shade(g, 1.1), 1.08, 0.05, 0.44, 0, 1.25, 0, 0, 0, 0, 0.015);
  for (const x of [-0.25, 0.25]) K.box(shade(g, 1.08), 0.46, 0.98, 0.02, x, 0.68, 0.185, 0, 0, 0, 0.006).box(S.steel, 0.02, 0.1, 0.02, x * 0.2, 0.72, 0.2);
  K.body(1.06, 0.44, 1.27, "Armoire");
}
// Bottle bank: a ribbed drum with portholes, bags leaning against it.
export function bottleBank(K) {
  const g = skin("#2f5b46", { rough: 1.1 });
  K.lathe(g, [[0.6, 0.02], [0.62, 0.1], [0.62, 1.1], [0.6, 1.3], [0.48, 1.52], [0.26, 1.63], [0, 1.66]], 22);
  for (const a of [0, 2.1, 4.2]) {
    K.push(0, 1.12, 0, a);
    K.push(0, 0, 0.61, 0, PI / 2);
    K.lathe(S.dark, [[0.13, -0.05], [0.13, 0.03], [0.09, 0.03], [0.09, -0.06]], 14).lathe(S.dark, [[0, -0.02], [0.09, -0.01]], 12);
    K.pop().pop();
  }
  K.lathe(S.white, [[0.625, 0.82], [0.625, 0.9]], 22).disc(0, 0, 0.62, 1.6, "Colonne à verre");
  small(K, () => {
    for (let i = 0; i < 3; i++) sack(K, 0.72 + rand() * 0.2, 0.3 - i * 0.35);
    crate(K, -0.75, 0, 0.3, 0.6, -1);
  });
}
export function sack(K, x, z) {
  const t = pick(["#33363a", "#e4e2dc", "#4a5d50"]);
  K.drape(skin(t, { layer: "vinyl", rough: 0.8 }), (u, v) => {
    const a = -u * 2 * PI,
      r = 0.25 * sin(Math.min(1, v * 1.08 + 0.08) * PI) ** 0.6 * (1 + 0.1 * sin(a * 5 + v * 4));
    return [x + r * cos(a), 0.56 * v, z + r * sin(a)];
  }, 12, 7);
}
// Projecting shop sign on its bracket.
export function flagSign(K, x, y, kind) {
  small(K, () => {
    K.tube(S.iron, [[x, y + 0.42, 0], [x, y + 0.42, 0.75]], 0.013, 5).tube(S.iron, [[x, y + 0.1, 0.01], [x, y + 0.2, 0.1], [x, y + 0.41, 0.34]], 0.009, 5);
    if (kind === "cross") {
      const s = skin("#4fdc7f", { glow: 1, rough: 0.8 });
      for (const [w, h] of [[0.62, 0.21], [0.21, 0.62]]) K.box(s, 0.07, h, w, x, y, 0.42, 0, 0, 0, 0.02);
      return;
    }
    const s = skin(pick(["#7a2a24", "#24473a", "#273a5c", "#c79a3a"]), { rough: 0.8 });
    K.push(x, y, 0.42, 0, 0, PI / 2);
    K.lathe(s, [[0, -0.025], [0.27, -0.025], [0.29, 0], [0.27, 0.025], [0, 0.025]], 22).lathe(S.brass, [[0.27, -0.027], [0.3, 0], [0.27, 0.027]], 22);
    K.pop();
  });
}
export function cellarGrille(K, x) {
  K.quad(S.dark, [x - 0.32, 0.1, 0.038], [x + 0.32, 0.1, 0.038], [x + 0.32, 0.31, 0.038], [x - 0.32, 0.31, 0.038]);
  for (let i = 0; i < 7; i++) K.box(S.iron, 0.018, 0.23, 0.02, x - 0.27 + i * 0.09, 0.205, 0.05, 0, 0, 0, 0.003);
}
export function trolley(K, full = true) {
  // Delivery trolley with its load, left while someone finds the door code.
  K.box(S.steel, 0.62, 0.03, 0.95, 0, 0.19, 0, 0, 0, 0, 0.008);
  for (const x of [-0.24, 0.24]) for (const z of [-0.36, 0.36]) K.lathe(S.rubber, [[0.02, 0], [0.07, 0.05], [0.02, 0.15]], 8, x, 0.02, z);
  K.tube(S.steel, [[-0.28, 0.2, -0.45], [-0.28, 1.0, -0.52], [0.28, 1.0, -0.52], [0.28, 0.2, -0.45]], 0.017, 6);
  boxes(K, 0, 0.21, -0.2, 2);
  boxes(K, 0.02, 0.21, 0.24, full ? 2 : 1);
  K.body(0.64, 1.02, 1, "Chariot");
}
export function menuBoardAt(K, x, z) {
  K.push(x, 0, z, (rand() - 0.5) * 0.5);
  menuBoard(K);
  K.pop();
}
// Turning stand of postcards and threads outside a haberdasher's.
export function cardRack(K) {
  K.push(0, 0, 0.5, rand() * 6);
  K.lathe(S.steel, [[0.24, 0], [0.22, 0.03], [0.02, 0.06], [0.016, 1.62], [0.05, 1.64], [0, 1.68]], 12);
  small(K, () => {
    for (let side = 0; side < 4; side++)
      for (let row = 0; row < 5; row++)
        for (const x of [-0.08, 0.08]) {
          K.push(0, 0.62 + row * 0.21, 0, (side * PI) / 2);
          K.box(skin(pick(["#7fa3b8", "#c98d5a", "#d8cfae", "#8aa07a", "#b5584f", "#5b6c94", "#e2d9c6"]), { rough: 0.7 }), 0.14, 0.17, 0.02, x, 0, 0.17, 0, -0.16, 0, 0.002);
          K.pop();
        }
  });
  K.disc(0, 0, 0.24, 1.68, "Présentoir").pop();
}
