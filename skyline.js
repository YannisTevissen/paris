import { dice } from "./foliage.js";
import { KIND, frameAt, modern, rooftops } from "./fabric.js";
import { land, river, outside } from "./land.js";
// What shows above the roofs, each in its true bearing and at its true height, and the ragged
// rows of rooftops that carry the eye out to the hills.
const RAD = Math.PI / 180,
  STONE = [0.52, 0.47, 0.38],
  SLATE = [0.15, 0.17, 0.2],
  LEAD = [0.3, 0.33, 0.36],
  GOLD = [0.75, 0.52, 0.18];
const { wall, roof, stone, tower, gold, foliage, dormer } = KIND;
const at = (bearing, distance) => [Math.sin(bearing * RAD) * distance, -Math.cos(bearing * RAD) * distance];

// Past 1.7 km things are drawn nearer and smaller, so that ten kilometres fit in three.
function squeeze([x, y, z]) {
  const d = Math.hypot(x, z);
  if (d < 1700) return [x, y, z];
  const k = (1700 + (d - 1700) * 0.18) / d;
  return [x * k, 1.6 + (y - 1.6) * k, z * k];
}
// A frame that looks back at the square, turned a little if asked.
function facing(bearing, distance, y, turn = 0) {
  const [x, z] = at(bearing, distance),
    a = (bearing + turn) * RAD;
  return frameAt(x, y, z, Math.cos(a), Math.sin(a));
}

// ---- Landmarks -----------------------------------------------------------------------------
function invalides(m) {
  const [x, z] = at(-19, 1920),
    y = -24,
    p = facing(-19, 1920, y);
  m.box(p, -30, 30, -4, 32, -30, 30, wall, STONE, 4.3, 5);
  m.box(p, -98, -30, -4, 18, -20, 0, wall, STONE, 4.2, 4.5);
  m.box(p, 30, 98, -4, 18, -20, 0, wall, STONE, 4.2, 4.5);
  m.lathe([x, y, z], [[15.5, 30, { colour: STONE, kind: wall, seed: 3.3 }], [15.5, 50, { colour: STONE, kind: stone }], [16.4, 50.5, { colour: STONE, kind: stone }], [14.6, 51.5, { colour: STONE, kind: wall, seed: 2.4 }], [14.2, 60], [13.9, 65], [12.4, 71], [9.4, 77], [5, 81.6], [3, 82.4], [2.9, 90], [3.3, 90.6], [1.5, 95], [0.35, 105], [0.05, 107]], 20, gold, GOLD, 1);
}
function pantheon(m) {
  const [x, z] = at(-20, 4550),
    y = -2;
  m.box(facing(-20, 4550, y), -42, 42, 0, 34, -40, 40, stone, STONE, 0, 1);
  m.lathe([x, y, z], [[16, 34], [16, 52], [17, 52.5], [12.5, 54], [12.5, 62, { colour: LEAD, kind: roof }], [11.4, 68, { colour: LEAD, kind: roof }], [7, 74, { colour: LEAD, kind: roof }], [3, 76], [2.8, 81], [0.4, 84]], 14, stone, STONE, 3);
}
function twinTowers(m, bearing, distance, y, half, w, h, cap) {
  const p = facing(bearing, distance, y);
  m.box(p, -half, half, 0, h * 0.62, -60, 0, stone, STONE, 0, 1);
  m.quad(p(-half, h * 0.62, -4), p(half, h * 0.62, -4), p(half * 0.2, h * 0.86, -30), p(-half * 0.2, h * 0.86, -30), roof, LEAD);
  for (const s of [-1, 1]) {
    const u = s * (half - w / 2);
    m.box(p, u - w / 2, u + w / 2, 0, h, -w, 0, wall, STONE, 5.2, 5);
    if (cap) m.lathe(p(u, h, -w / 2), [[w * 0.36, 0], [w * 0.36, cap * 0.5], [w * 0.2, cap * 0.8], [0.1, cap]], 8, stone, STONE);
  }
}
function spire(m, bearing, distance, h, w = 7) {
  const [x, z] = at(bearing, distance),
    y = land(x, z),
    p = facing(bearing, distance, y, 12);
  m.box(p, -w / 2, w / 2, 0, h * 0.55, -w, 0, wall, STONE, 5.2, 4);
  m.box(p, -w * 1.3, w * 1.3, 0, h * 0.3, -w * 6, -w * 0.4, stone, STONE);
  const top = p(0, h * 0.55, -w / 2);
  m.lathe(top, [[w * 0.62, 0], [w * 0.24, h * 0.22], [0.05, h * 0.45]], 6, roof, SLATE);
}
function grandPalais(m) {
  const p = facing(-57, 1800, -26, 35);
  m.box(p, -105, 105, 0, 21, -44, 0, wall, STONE, 3.2, 5);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const [a, b] = [i, i + 1].map((k) => (k / n) * Math.PI),
      [u0, h0, u1, h1] = [-Math.cos(a) * 22, Math.sin(a) * 19, -Math.cos(b) * 22, Math.sin(b) * 19];
    m.quad(p(-100, 21 + h1, -22 - u1), p(-100, 21 + h0, -22 - u0), p(100, 21 + h0, -22 - u0), p(100, 21 + h1, -22 - u1), roof, [0.34, 0.42, 0.42]);
  }
  const [x, z] = at(-57, 1822);
  m.lathe([x, -26, z], [[24, 30], [21, 38], [12, 44], [4, 46.5], [3, 50], [0.4, 53], [0.2, 64]], 14, roof, [0.36, 0.44, 0.44], 2);
}
function sacreCoeur(m) {
  const white = [0.78, 0.76, 0.7],
    p = facing(-77, 4850, 66),
    dome = (u, w, r, h) => m.lathe(p(u, 0, w), [[r, h], [r, h + r * 1.1], [r * 0.95, h + r * 1.8], [r * 0.62, h + r * 2.9], [r * 0.2, h + r * 3.6], [0.1, h + r * 4.2]], 10, stone, white);
  m.box(p, -25, 25, 0, 30, -60, 0, stone, white, 0, 1);
  dome(0, -30, 9.5, 42);
  for (const u of [-16, 16]) for (const w of [-14, -46]) dome(u, w, 4.6, 28);
  m.box(p, -5, 5, 0, 76, -82, -72, stone, white, 0, 1);
}
function montparnasse(m) {
  const p = facing(-0.9, 3300, -4, 24);
  m.box(p, -31, 31, 0, 209, -32, 0, tower, [0.13, 0.115, 0.1], 58.4, 3.6);
  m.box(p, -29, 29, 209, 213, -30, -2, stone, [0.1, 0.09, 0.08]);
}
// The military school closes the Champ de Mars, square dome over the middle.
function schoolOfWar(m) {
  const p = frameAt(0, land(0, -1545), -1545, 1, 0);
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-108, -17] : [17, 108];
    m.box(p, a, b, -2, 15, -16, 0, wall, STONE, 3.4, 5);
    m.quad(p(a, 15, 0), p(b, 15, 0), p(b, 20.5, -8), p(a, 20.5, -8), roof, SLATE, [0, 0, 91, 9]);
    const [c, d] = s < 0 ? [-128, -106] : [106, 128];
    m.box(p, c, d, -2, 17, -20, 3, wall, STONE, 3.6, 5);
    m.quad(p(c, 17, 3), p(d, 17, 3), p(d - 6, 24, -8), p(c + 6, 24, -8), roof, SLATE, [0, 0, 22, 9]);
    for (let u = a + 6; u < b - 4; u += 9) m.quad(p(u - 0.9, 15.4, -0.4), p(u + 0.9, 15.4, -0.4), p(u + 0.9, 17.8, -0.4), p(u - 0.9, 17.8, -0.4), dormer, STONE, [0, 0, 1, 1], 0.2);
  }
  m.box(p, -17, 17, -2, 21, -20, 4, wall, STONE, 3.2, 4.4);
  m.quad(p(-13, 21, 4.3), p(13, 21, 4.3), p(0, 26.5, 4.3), p(0, 26.5, 4.3), stone, STONE);
  const [x, y, z] = p(0, 21, -8),
    ring = (r, h) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([u, w]) => [x + u, y + h, z + w]);
  const steps = [[13.5, 0], [13, 5], [10.6, 10.5], [6.4, 14], [3, 15.2], [2.6, 19], [0.2, 23]];
  for (let k = 1; k < steps.length; k++) {
    const [a, b] = [ring(...steps[k - 1]), ring(...steps[k])];
    for (let i = 0; i < 4; i++) m.quad(a[(i + 1) % 4], a[i], b[i], b[(i + 1) % 4], roof, SLATE, [0, 0, 20, 5]);
  }
}
// The slender towers of the seventies along the Quai de Grenelle.
function frontDeSeine(m) {
  const rnd = dice(75),
    tones = [[0.42, 0.24, 0.16], [0.5, 0.48, 0.44], [0.6, 0.58, 0.54], [0.24, 0.22, 0.2], [0.36, 0.38, 0.4], [0.5, 0.42, 0.32]];
  for (let i = 0; i < 17; i++) {
    const x = 1000 + (i % 9) * 52 + rnd() * 18,
      z = -650 - (i > 8 ? 95 : 0) - rnd() * 40,
      w = 20 + rnd() * 14,
      h = i % 5 === 3 ? 52 + rnd() * 16 : 88 + rnd() * 11,
      turn = 0.9 + rnd() * 0.5,
      p = frameAt(x, land(x, z), z, Math.cos(turn), Math.sin(turn));
    if (i % 6 === 2) m.lathe(p(0, 0, 0), [[w * 0.55, -3], [w * 0.55, h], [w * 0.45, h + 0.1], [w * 0.4, h + 5]], 12, tower, tones[i % 6], 1, 30.4);
    else m.box(p, 0, w, -3, h, -w * (0.7 + rnd() * 0.5), 0, tower, tones[i % 6], Math.round(h / 3) + rnd() * 0.9, 3.1, [0.8, 0]);
    m.box(p, w * 0.3, w * 0.7, h, h + 4.5, -w * 0.6, -w * 0.25, stone, [0.3, 0.29, 0.28]);
  }
}
// Loose groups of high-rises in the south and on the far bank.
function highRises(m) {
  const rnd = dice(13),
    cluster = (bearing, spread, distance, n, low, high) => {
      for (let i = 0; i < n; i++) {
        const b = bearing + (rnd() - 0.5) * spread,
          d = distance * (0.92 + rnd() * 0.16),
          h = low + rnd() * (high - low);
        modern(m, facing(b, d, land(...at(b, d)), (rnd() - 0.5) * 70), 18 + rnd() * 34, 15 + rnd() * 8, h, rnd);
      }
    };
  cluster(-6.3, 3, 6900, 9, 78, 112);
  cluster(-10, 9, 6600, 7, 50, 90);
  cluster(3.7, 5, 2100, 3, 28, 36);
  cluster(11, 10, 3900, 8, 40, 62);
  cluster(24, 16, 2900, 9, 38, 60);
  cluster(38, 14, 2500, 9, 38, 84);
  cluster(-31, 8, 7400, 6, 55, 95);
  cluster(-52, 14, 7200, 8, 55, 90);
  cluster(72, 18, 2700, 6, 45, 75);
  cluster(155, 8, 5200, 14, 90, 185); // La Défense, down the axis behind the square
  cluster(-120, 24, 5200, 7, 50, 95);
}

// ---- Rows of roofs ---------------------------------------------------------------------------
const HILLS = [[-77, 9, 4850, 68], [-50, 18, 8200, 66], [-14, 22, 8600, 48], [22, 20, 8400, 92], [44, 17, 7800, 112], [74, 16, 7600, 88], [118, 14, 6500, 100], [168, 26, 8800, 60]];
export function far(m) {
  m.eye = squeeze;
  invalides(m);
  pantheon(m);
  grandPalais(m);
  sacreCoeur(m);
  montparnasse(m);
  twinTowers(m, -23, 3600, -24, 28, 12, 62, 12);
  twinTowers(m, -30, 4600, -24, 21, 14, 69, 0);
  twinTowers(m, -8.5, 2750, -14, 13, 7, 40, 11);
  spire(m, -30, 4660, 94, 6);
  spire(m, -36, 1500, 62);
  spire(m, -27, 2350, 68);
  spire(m, -26.3, 2360, 68);
  spire(m, 14, 2450, 55);
  spire(m, 33, 1900, 58);
  spire(m, -45, 3300, 60);
  spire(m, 8, 5200, 70);
  spire(m, -98, 1500, 66);
  spire(m, 130, 1300, 58);
  highRises(m);
  const rnd = dice(2904);
  for (const r of [430, 540, 660, 790, 940, 1100, 1270, 1450, 1650, 1950, 2350, 2900, 3700, 4900, 6400]) {
    const wide = r < 1700 ? 17 : 17 * (r / (1700 + (r - 1700) * 0.18)) ** 0.75;
    for (let b = -180 + rnd() * 2; b < 180; ) {
      const W = wide * (0.75 + rnd() * 0.8),
        d = r * (0.965 + rnd() * 0.07),
        [x, z] = at(b, d);
      const step = (W / r / RAD) * (rnd() < 0.05 ? 2.4 : 0.98);
      b += step;
      if (Math.abs(river(x, z)) < 135 || outside(x, z) < 150) continue;
      if (z < -400 && Math.abs(x) < 190 && z > -1600) continue; // the Champ de Mars
      if (z < -400 && r < 1100) continue; // the left bank has its own streets
      const y = land(x, z),
        H = 15.5 + rnd() * 8 + (rnd() < 0.06 ? 7 : 0);
      if (rnd() < (r > 1200 ? 0.045 : 0.012)) modern(m, facing(b, d, y, (rnd() - 0.5) * 60), W * 1.3, 14, 26 + rnd() * 22, rnd);
      else rooftops(m, facing(b, d, y, (rnd() - 0.5) * 56), W, H * (r > 1700 ? 1 + (r - 1700) / 9000 : 1), rnd);
    }
  }
  // Wooded heights round the edge of the city, with a scatter of houses.
  for (let b = -180; b < 180; b += 1.5) {
    const crest = (q) => HILLS.reduce((h, [c, w, , top]) => Math.max(h, top * Math.exp(-(((((q - c + 540) % 360) - 180) / w) ** 2))), 14) + 5 * Math.sin(q * 0.9) + 3 * Math.sin(q * 2.3 + 1),
      d = 8200,
      [x0, z0] = at(b, d),
      [x1, z1] = at(b + 1.5, d),
      [h0, h1] = [crest(b), crest(b + 1.5)];
    m.quad([x0, -90, z0], [x1, -90, z1], [x1, h1, z1], [x0, h0, z0], foliage, [0.15, 0.17, 0.1], [0, 0, 1, 1]);
    if (rnd() < 0.5) modern(m, facing(b + rnd(), 8050, crest(b) - 14, 0), 60 + rnd() * 60, 20, 20 + rnd() * 16, rnd);
  }
  // Montmartre stands well in front of the rest.
  for (let b = -88; b < -66; b += 1) {
    const top = (q) => 66 * Math.exp(-(((q + 77) / 6) ** 2)) - 6,
      [x0, z0] = at(b, 4900),
      [x1, z1] = at(b + 1, 4900);
    m.quad([x0, -40, z0], [x1, -40, z1], [x1, top(b + 1), z1], [x0, top(b), z0], wall, STONE, [0, 0, 20, 16], 16.3);
  }
  m.eye = null;
  schoolOfWar(m);
  frontDeSeine(m);
}
