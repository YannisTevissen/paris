import { look } from "./foundry.js";
import { region } from "./prints.js";
import { GREEN, STEEL, BLACK, GALV } from "./castings.js";

// What people come out for: the newspaper kiosk, hot chestnuts, a table outside the café,
// box trees in tubs and the winter lights.
const { PI, sin, cos, abs, sign, max, min } = Math;
let seed = 4021;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const spread = (v) => (rand() - 0.5) * 2 * v;
const printed = (name, o = {}) => look("#ffffff", { kind: "enamel", rough: 0.42, wear: 0, print: region(name), ...o });
const WARM = 11;

// Striped canvas between two edges, sagging, with a scalloped valance along the front.
function canvas(P, w, back, front, colors, bays) {
  const [y0, z0] = back,
    [y1, z1] = front;
  for (let i = 0; i < bays; i++) {
    const k = look(colors[i % colors.length], { kind: "cloth", rough: 0.88 }),
      a = -w / 2 + (i * w) / bays,
      b = a + w / bays;
    const from = P.count;
    P.skin(k, 1, P.segments(5, 2), (u, v) => [a + (b - a) * u, y0 + (y1 - y0) * v - 0.05 * sin(v * PI), z0 + (z1 - z0) * v]);
    const n = P.segments(6, 3),
      f = P.count;
    for (let j = 0; j <= n; j++) {
      const x = a + ((b - a) * j) / n;
      P.vertex(k, x, y1, z1, 0, 0, 1, 0, 0);
      P.vertex(k, x, y1 - 0.1 - 0.055 * sin((j / n) * PI), z1 + 0.012, 0, 0, 1, 0, 0);
      if (j) P.idx.push(f + 2 * j - 2, f + 2 * j - 1, f + 2 * j + 1, f + 2 * j - 2, f + 2 * j + 1, f + 2 * j);
    }
    P.twoSided(from);
  }
}

// Paris newspaper kiosk, 2.9 by 1.9 m. The counter faces +z.
export function kiosk(P, G) {
  const paint = look("#1d4a38", { rough: 0.4, metal: 0.15, wear: 0.5 }),
    trim = look("#b08d43", { rough: 0.35, metal: 0.8, wear: 0.4 }),
    zinc = look("#4d6b60", { rough: 0.5, metal: 0.4, wear: 0.5 }),
    dark = look("#1b1d1a", { rough: 0.8, wear: 0 });
  const w = 1.45,
    d = 0.95,
    cut = 0.16;
  const plan = [[-w, d - cut], [-w + cut, d], [w - cut, d], [w, d - cut], [w, -d + cut], [w - cut, -d], [-w + cut, -d], [-w, -d + cut]];
  P.pillar(paint, plan, [[0.03, 0], [0.03, 0.14], [0, 0.17], [0, 0.2]]);
  // Back and sides are panelled, the front opens above the counter.
  P.block(paint, 2 * w - 2 * cut, 2.3, 0.05, 0, 1.3, -d + 0.02, { b: 0.01 });
  for (const s of [-1, 1]) {
    P.block(paint, 0.05, 2.3, 2 * d - 2 * cut, s * (w - 0.02), 1.3, 0, { b: 0.01 });
    for (const z of [-1, 1]) {
      P.push(s * (w - cut * 0.52), 0.2, z * (d - cut * 0.52));
      P.turned(paint, [[0.1, 0], [0.1, 0.12], [0.075, 0.16], [0.07, 2.0], [0.09, 2.05], [0.09, 2.12], [0.075, 2.16], [0.11, 2.26]], 10);
      P.pop();
    }
    // Posters in frames on the sides.
    P.push(s * (w + 0.012), 1.42, 0, (s * PI) / 2);
    P.block(trim, 0.98, 1.44, 0.02, 0, 0, 0, { b: 0.006 });
    P.block(printed(s > 0 ? "poster0" : "poster1", { glow: 0.05, lamp: 13 }), 0.9, 1.35, 0.012, 0, 0, 0.012, { b: 0.002 });
    P.pop();
  }
  P.push(0, 1.42, -d - 0.012, PI);
  for (const [x, name] of [[-0.62, "plan"], [0.62, "poster0"]]) {
    P.block(trim, 0.96, name === "plan" ? 0.98 : 1.4, 0.02, x, 0, 0, { b: 0.006 });
    P.block(printed(name), 0.88, name === "plan" ? 0.9 : 1.32, 0.012, x, 0, 0.012, { b: 0.002 });
  }
  P.pop();
  P.block(paint, 2 * w - 2 * cut, 0.62, 0.06, 0, 0.5, d - 0.03, { b: 0.012 });
  for (let i = 0; i < 4; i++) P.block(trim, 0.5, 0.42, 0.008, -0.93 + i * 0.62, 0.5, d + 0.002, { b: 0.002 }), P.block(paint, 0.47, 0.39, 0.014, -0.93 + i * 0.62, 0.5, d + 0.002, { b: 0.004 });
  P.block(dark, 2 * w - 0.2, 0.03, 2 * d - 0.2, 0, 2.42, 0);
  P.block(dark, 2 * w - 0.2, 0.03, 2 * d - 0.2, 0, 0.62, 0);
  P.block(look("#fff0cf", { rough: 0.4, wear: 0, glow: 0.5, lamp: WARM }), 1.8, 0.03, 0.09, 0, 2.39, 0.3, { b: 0.008 });
  // Shelves of magazines: no two rows line up, some are half pulled out.
  let n = 0;
  const shelf = (x0, x1, y, z, lean, h, glow) => {
    P.block(GREEN, x1 - x0, 0.016, 0.07, (x0 + x1) / 2, y - 0.012, z + 0.02);
    for (let x = x0 + 0.05; x < x1 - 0.12; n++) {
      const news = n % 9 === 4,
        W = h * (news ? 0.72 : 0.75);
      P.push(x + W / 2, y + (n % 7 === 3 ? 0.03 : 0), z + spread(0.006), 0, -lean, spread(0.025));
      P.quad(printed(news ? "paper" + (n % 2) : "cover" + ((n * 5 + 3) % 12), { glow: glow * (0.8 + rand() * 0.4), lamp: WARM, rough: 0.32 }), [-W / 2, 0, 0], [W / 2, 0, 0], [W / 2, h, 0], [-W / 2, h, 0]);
      P.pop();
      x += W * (0.8 + rand() * 0.3);
    }
  };
  for (let r = 0; r < 4; r++) shelf(-w + 0.2, w - 0.2, 0.98 + r * 0.35, -d + 0.16 + 0.03 * r, 0.12, 0.3, 0.05);
  for (let r = 0; r < 3; r++) shelf(-w + 0.18, w - 0.18, 0.82 + r * 0.115, d - 0.02 - r * 0.17, 0.95, 0.29, 0.02);
  // Doors folded back as display racks.
  for (const s of [-1, 1]) {
    P.push(s * (w - 0.04), 0, d + 0.02, -s * 0.62);
    P.push(s * 0.36, 0, 0);
    P.block(paint, 0.72, 1.72, 0.045, 0, 1.24, 0, { b: 0.012 });
    P.push(0, 0, 0.03);
    for (let r = 0; r < 5; r++) shelf(-0.34, 0.34, 0.45 + r * 0.33, 0, 0.1, 0.29, 0.008);
    P.pop();
    P.pop();
    P.pop();
  }
  // Cornice, painted frieze and a fish-scale dome with its spike.
  P.pillar(paint, plan, [[0.0, 2.42], [0.06, 2.46], [0.06, 2.5], [0.02, 2.53], [0.02, 2.78], [0.1, 2.83], [0.14, 2.88], [0.14, 2.93], [0.02, 2.95]]);
  for (const [z, turn] of [[d + 0.03, 0], [-d - 0.03, PI]]) {
    P.push(0, 2.655, z, turn);
    P.block(printed("press", { rough: 0.25, wear: 0.2, glow: 0.05, lamp: 13 }), 1.9, 0.225, 0.012, 0, 0, 0, { b: 0.003 });
    P.pop();
  }
  const seg = P.segments(40, 12);
  P.skin(zinc, seg, P.segments(12, 5), (u, v) => {
    const a = -u * 2 * PI,
      t = v * 1.45,
      k = cos(t) ** 0.75,
      c = cos(a),
      s = sin(a),
      scale = 0.02 * (1 - ((v * 7) % 1)) * abs(sin(u * PI * 26 + (Math.floor(v * 7) % 2) * 1.57));
    return [(w - 0.1) * k * sign(s) * abs(s) ** 0.7 * (1 + scale), 2.94 + 0.52 * sin(t) + scale, (d - 0.02) * k * sign(c) * abs(c) ** 0.7 * (1 + scale), 0.62 + scale * 18];
  }, { loopU: true, flip: true });
  P.push(0, 3.42, 0);
  P.turned(trim, [[0.2, 0], [0.18, 0.05], [0.09, 0.08], [0.06, 0.13], [0.1, 0.19], [0.06, 0.25], [0.025, 0.3], [0.03, 0.34], [0.008, 0.5], [0, 0.52]], 12);
  P.pop();
  for (let i = 0; i < 28; i++) {
    const front = i < 14,
      x = -1.3 + (i % 14) * 0.2;
    P.push(x, 2.93, (front ? 1 : -1) * (d + 0.09), front ? 0 : PI);
    P.quad(trim, [-0.07, 0, 0], [0.07, 0, 0], [0.012, 0.13, -0.01], [-0.012, 0.13, -0.01]);
    P.pop();
  }
  canvas(P, 2.75, [2.4, d + 0.04], [2.06, d + 1.02], ["#1d4a38", "#e6dfc9"], 11);
  for (const s of [-1, 1]) P.rod(STEEL, [[s * 1.34, 1.95, d + 0.03], [s * 1.36, 2.06, d + 1.01]], 0.011, { sides: 5 });
  P.rod(STEEL, [[-1.37, 2.06, d + 1.015], [1.37, 2.06, d + 1.015]], 0.013, { sides: 6 });
  // Today's bundles on the ground, tied with string.
  for (const [x, z, h, i] of [[-0.98, 1.22, 0.24, 0], [-0.62, 1.28, 0.14, 1], [1.02, 1.2, 0.3, 1]]) {
    P.push(x, 0, z, spread(0.3));
    P.block(look("#d9d3c3", { kind: "cloth", rough: 0.9 }), 0.3, h, 0.42, 0, h / 2, 0, { b: 0.006 });
    P.push(0, h + 0.004, 0, 0, -PI / 2);
    P.quad(printed("paper" + i, { rough: 0.8 }), [-0.15, -0.21, 0], [0.15, -0.21, 0], [0.15, 0.21, 0], [-0.15, 0.21, 0]);
    P.pop();
    P.rod(look("#8b8676", { kind: "cloth", rough: 0.9 }), [[-0.152, h / 2, 0.02], [0, h + 0.007, 0.02], [0.152, h / 2, 0.02]], 0.0025, { straight: true, sides: 3 });
    P.pop();
  }
  if (G) G.quad(look("#dfe9e6", { rough: 0.05, metal: 0.05 }), [-w + 0.2, 1.75, d - 0.1], [-0.4, 1.75, d - 0.1], [-0.4, 2.4, d - 0.1], [-w + 0.2, 2.4, d - 0.1]);
}

// Sandwich board; the two faces lean on each other.
export function sandwichBoard(P, front = "menu", back = "chestnuts") {
  const wood = look("#5b3a22", { kind: "wood", rough: 0.6, wear: 0.5 });
  [front, back].forEach((name, i) => {
    P.push(0, 0, 0, i * PI);
    P.push(0, 0, 0.24, 0, -0.235);
    for (const s of [-1, 1]) P.block(wood, 0.04, 1.06, 0.026, s * 0.29, 0.53, 0, { b: 0.006 });
    for (const y of [0.2, 1.03]) P.block(wood, 0.6, 0.045, 0.026, 0, y, 0, { b: 0.006 });
    P.quad(printed(name, { rough: 0.85 }), [-0.27, 0.22, 0.006], [0.27, 0.22, 0.006], [0.27, 1.01, 0.006], [-0.27, 1.01, 0.006]);
    P.pop();
    P.pop();
  });
}

// Chestnut seller: a two-wheeled cart, a coal drum with a pierced pan, paper cones, a lantern.
// Smoke is drawn apart; chimney gives the place it rises from.
export const chimney = [-0.42, 1.92, -0.12];
export function chestnutCart(P) {
  const red = look("#6d1f1a", { kind: "wood", rough: 0.5, wear: 0.62 }),
    iron = look("#1c1b1a", { kind: "metal", rough: 0.75, metal: 0.4, wear: 0.9 }),
    wood = look("#6a4526", { kind: "wood", rough: 0.6, wear: 0.6 });
  P.block(red, 1.42, 0.5, 0.74, 0, 0.82, 0, { b: 0.014 });
  P.block(wood, 1.52, 0.04, 0.84, 0, 1.09, 0, { b: 0.012 });
  for (const z of [-0.375, 0.375]) P.push(0, 0.83, z, z < 0 ? PI : 0), P.block(printed("chestnuts", { rough: 0.45, wear: 0.4 }), 1.22, 0.305, 0.014, 0, 0, 0, { b: 0.003 }), P.pop();
  // Spoked cart wheels.
  for (const s of [-1, 1]) {
    P.push(-0.28, 0.42, s * 0.44);
    P.rod(iron, Array.from({ length: 14 }, (_, i) => [0.4 * cos((i / 14) * 2 * PI), 0.4 * sin((i / 14) * 2 * PI), 0]), [0.012, 0.022], { closed: true, seg: 26, sides: 5, up: [0, 0, 1] });
    P.rod(red, Array.from({ length: 14 }, (_, i) => [0.375 * cos((i / 14) * 2 * PI), 0.375 * sin((i / 14) * 2 * PI), 0]), [0.02, 0.018], { closed: true, seg: 22, sides: 4, up: [0, 0, 1] });
    for (let i = 0; i < 10; i++) P.rod(red, [[0.05 * cos(i * 0.628), 0.05 * sin(i * 0.628), 0], [0.37 * cos(i * 0.628), 0.37 * sin(i * 0.628), 0]], 0.012, { sides: 5, caps: false });
    P.push(0, 0, 0, 0, PI / 2);
    P.turned(iron, [[0, -0.06], [0.05, -0.05], [0.06, 0], [0.05, 0.05], [0, 0.06]], 9);
    P.pop();
    P.pop();
    P.rod(wood, [[0.62, 0.98, s * 0.3], [0.9, 0.98, s * 0.3], [1.16, 1.02, s * 0.27]], 0.02, { seg: 5, sides: 6 });
    P.block(wood, 0.05, 0.6, 0.05, 0.58, 0.3, s * 0.28, { b: 0.01 });
  }
  // Coal drum and pan.
  P.push(-0.3, 1.1, 0);
  P.turned(iron, [[0.25, 0], [0.27, 0.03], [0.26, 0.08], [0.27, 0.2], [0.29, 0.23], [0.3, 0.25]], 18);
  P.turned(look("#ff5a14", { kind: "enamel", rough: 0.9, wear: 0, glow: 0.2, lamp: 16 }), [[0.262, 0.105], [0.266, 0.15]], 18);
  for (let i = 0; i < 9; i++) P.block(iron, 0.05, 0.075, 0.02, 0.266 * sin(i * 0.698), 0.128, 0.266 * cos(i * 0.698), { ry: i * 0.698, b: 0.003 });
  P.turned(iron, [[0.3, 0.24], [0.34, 0.3], [0.345, 0.305], [0.33, 0.3], [0.28, 0.265], [0, 0.262]], 20);
  const n = P.near ? 46 : 12;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      r = 0.27 * Math.sqrt((i + 0.5) / n);
    P.push(r * cos(a), 0.278 + 0.012 * (i % 3) + 0.03 * (1 - r / 0.27), r * sin(a), a, spread(0.6), spread(0.6), [1, 0.72, 1]);
    P.turned(look(i % 5 ? "#4a200f" : "#1f110b", { rough: 0.4, wear: 0 }), [[0, -0.015], [0.018, -0.008], [0.019, 0.004], [0.009, 0.015], [0, 0.02]], 5, { crease: 2, exact: true });
    P.pop();
  }
  P.pop();
  P.rod(iron, [[chimney[0], 1.2, chimney[2] - 0.17], [chimney[0], 1.5, chimney[2] - 0.1], [chimney[0], 1.86, chimney[2]]], 0.034, { seg: 5, sides: 8 });
  // Cones of newspaper standing in a crate, a scoop, a tin for coins.
  P.block(wood, 0.42, 0.12, 0.34, 0.45, 1.17, 0.08, { b: 0.01 });
  for (let i = 0; i < 9; i++) {
    P.push(0.32 + (i % 3) * 0.13, 1.2, -0.03 + Math.floor(i / 3) * 0.11, rand() * 6, spread(0.12), spread(0.12));
    P.turned(printed("paper" + (i % 2), { rough: 0.85 }), [[0.004, 0], [0.047, 0.17]], 7);
    P.turned(look("#3c1a0d", { rough: 0.5, wear: 0 }), [[0.04, 0.15], [0.02, 0.172], [0, 0.176]], 7);
    P.pop();
  }
  P.push(0.12, 1.11, 0.24);
  P.turned(look("#9aa0a2", { kind: "metal", rough: 0.35, metal: 0.85 }), [[0.045, 0], [0.045, 0.09], [0.041, 0.09], [0.041, 0.02], [0, 0.02]], 10);
  P.pop();
  // Little canvas roof on four poles, with a lantern hung under the ridge.
  for (const x of [-0.7, 0.7]) for (const z of [-0.38, 0.38]) P.rod(wood, [[x, 1.1, z], [x, 2.12, z]], 0.017, { sides: 6 });
  for (const s of [0, 1]) {
    P.push(0, 0, 0, s * PI);
    canvas(P, 1.62, [2.4, 0], [2.12, 0.52], ["#7a1d1a", "#efe4c8"], 9);
    P.pop();
  }
  P.push(0.5, 2.02, 0.3);
  P.turned(iron, [[0.05, -0.09], [0.055, -0.08], [0.03, -0.07]], 8);
  P.turned(look("#ffb454", { kind: "enamel", rough: 0.2, wear: 0, glow: 0.35, lamp: 16 }), [[0.03, -0.07], [0.043, -0.03], [0.04, 0.02], [0.025, 0.05]], 9);
  P.turned(iron, [[0.05, 0.05], [0.03, 0.08], [0.008, 0.1], [0.006, 0.2]], 8);
  P.pop();
}

// Rattan café chair, 0.45 m seat, facing +z.
export function bistroChair(P, tone = "weaveRed") {
  const cane = look("#9c6a34", { kind: "cloth", rough: 0.55 }),
    weave = look("#ffffff", { kind: "cloth", rough: 0.6, print: region(tone) });
  const legs = (s) => {
    P.rod(cane, [[s * 0.185, 0, 0.2], [s * 0.18, 0.25, 0.185], [s * 0.17, 0.45, 0.165]], 0.0125, { seg: 3, sides: 6 });
    P.rod(cane, [[s * 0.2, 0, -0.24], [s * 0.175, 0.3, -0.175], [s * 0.175, 0.48, -0.17], [s * 0.18, 0.7, -0.21], [s * 0.13, 0.86, -0.25], [0, 0.9, -0.265]], 0.0125, { seg: 9, sides: 6 });
    P.rod(cane, [[s * 0.18, 0.2, 0.18], [s * 0.18, 0.21, -0.19]], 0.008, { sides: 5 });
    P.rod(cane, [[s * 0.178, 0.22, 0.17], [s * 0.176, 0.38, 0.06], [s * 0.176, 0.42, -0.08], [s * 0.176, 0.24, -0.18]], 0.007, { seg: 7, sides: 4 });
  };
  legs(-1);
  legs(1);
  P.rod(cane, [[-0.18, 0.2, 0.18], [0.18, 0.2, 0.18]], 0.008, { sides: 5 });
  P.push(0, 0.455, 0);
  P.skin(weave, P.segments(6, 3), P.segments(6, 3), (u, v) => {
    const x = (u - 0.5) * 2,
      z = (0.5 - v) * 2,
      k = 1 - 0.12 * x * x * z * z;
    return [x * 0.205 * k, 0.016 - 0.012 * (1 - x * x) * (1 - z * z), z * 0.205 * k];
  });
  P.rod(cane, Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * 2 * PI,
      c = cos(a),
      s = sin(a);
    return [0.208 * sign(c) * abs(c) ** 0.55, 0.004, 0.208 * sign(s) * abs(s) ** 0.55];
  }), 0.0145, { closed: true, seg: 20, sides: 5 });
  P.pop();
  for (const front of [1, 0]) {
    P.skin(weave, P.segments(6, 3), P.segments(5, 3), (u, v) => {
      const x = (u - 0.5) * 2,
        y = v,
        w = 0.17 - 0.05 * y ** 4,
        side = front ? x : -x;
      return [side * w, 0.56 + 0.31 * y * (1 - 0.06 * x * x), -0.2 - 0.055 * y - 0.028 * (1 - x * x) + (front ? 0.004 : -0.004)];
    });
  }
}
export function bistroTable(P, G, laid = 0) {
  const iron = look("#1d211f", { rough: 0.5, metal: 0.4, wear: 0.6 });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4;
    P.rod(iron, [[0, 0.13, 0], [0.09 * sin(a), 0.1, 0.09 * cos(a)], [0.2 * sin(a), 0.03, 0.2 * cos(a)], [0.24 * sin(a), 0.012, 0.24 * cos(a)]], (t) => 0.022 - 0.008 * t, { seg: 7, sides: 6 });
  }
  P.turned(iron, [[0.022, 0.08], [0.036, 0.13], [0.024, 0.18], [0.02, 0.6], [0.034, 0.66], [0.1, 0.705], [0.1, 0.712]], 10);
  P.turned(look("#d9d4ca", { kind: "stone", rough: 0.2 }), [[0.25, 0.712], [0.293, 0.714], [0.3, 0.72], [0.3, 0.733], [0.294, 0.738], [0, 0.738]], 24);
  P.turned(look("#b08d43", { kind: "metal", rough: 0.3, metal: 0.9 }), [[0.301, 0.712], [0.306, 0.714], [0.306, 0.736], [0.301, 0.739]], 24);
  const china = look("#f3f0e8", { rough: 0.15, wear: 0 });
  if (laid & 1) {
    P.push(0.1, 0.738, 0.06);
    P.turned(china, [[0.03, 0], [0.062, 0.01], [0.064, 0.013], [0.03, 0.006], [0.022, 0.008], [0.036, 0.05], [0.039, 0.058], [0.034, 0.05], [0, 0.042]], 14);
    P.rod(china, [[0.036, 0.05, 0], [0.056, 0.043, 0], [0.05, 0.024, 0], [0.028, 0.02, 0]], 0.0035, { seg: 6, sides: 4 });
    P.pop();
  }
  if (laid & 2) {
    P.push(-0.12, 0.738, 0.02, 0.5);
    P.block(look("#7a1d1a", { rough: 0.6, wear: 0.3 }), 0.12, 0.012, 0.05, 0, 0.006, 0, { b: 0.003 });
    P.quad(printed("menu"), [-0.05, 0.012, 0.004], [0.05, 0.012, 0.004], [0.05, 0.15, -0.012], [-0.05, 0.15, -0.012]);
    P.pop();
  }
  if (laid & 4) {
    P.push(-0.03, 0.738, -0.12);
    G?.turned(look("#dfe8ea", { rough: 0.04, metal: 0.16 }), [[0, 0.004], [0.026, 0.004], [0.034, 0.12]], 10);
    P.turned(look("#8a1f12", { rough: 0.1, wear: 0 }), [[0.025, 0.005], [0.029, 0.045], [0, 0.046]], 10);
    P.pop();
  }
}
// Glazed screen that keeps the wind off the tables; local x runs along it.
export function windscreen(P, G, w = 1.9) {
  const frame = look("#4d1518", { rough: 0.42, metal: 0.2, wear: 0.45 });
  for (const s of [-1, 1]) {
    P.rod(frame, [[(s * w) / 2, 0, 0], [(s * w) / 2, 1.42, 0]], 0.02, { sides: 8 });
    P.block(frame, 0.06, 0.02, 0.36, (s * w) / 2, 0.01, 0, { b: 0.005 });
  }
  for (const y of [0.14, 0.6, 1.4]) P.block(frame, w, 0.035, 0.026, 0, y, 0, { b: 0.006 });
  P.block(frame, w, 0.44, 0.014, 0, 0.37, 0, { b: 0.003 });
  P.block(printed("cafe", { wear: 0.2, rough: 0.35 }), w * 0.82, 0.19, 0.02, 0, 0.37, 0, { b: 0.002 });
  G?.quad(look("#dbe6e6", { rough: 0.04, metal: 0.08 }), [-w / 2, 0.61, 0], [w / 2, 0.61, 0], [w / 2, 1.39, 0], [-w / 2, 1.39, 0]);
}

// A clipped or loose shrub: a dark core with leaves standing off it.
function shrub(P, y, r, h, { leaf = "#3e5a2b", sprig = "box", size = 0.2, count = 60, loose = 0.1 } = {}) {
  const at = (u, v, k) => {
    const a = u * 2 * PI,
      b = (v - 0.5) * PI,
      n = 1 + loose * (sin(a * 3 + 2 * v * 5) * 0.5 + sin(a * 7 + v * 11) * 0.3);
    return [cos(b) * cos(a) * r * k * n, y + h / 2 + (sin(b) * h * 0.5 + 0) * k * n, cos(b) * sin(a) * r * k * n];
  };
  P.skin(look("#16210f", { kind: "leaf", rough: 0.9 }), P.segments(12, 6), P.segments(8, 4), (u, v) => at(-u, v, 0.86), { loopU: true });
  const from = P.count,
    n = P.near ? count : count / 4,
    s = P.near ? size : size * 1.9;
  for (let i = 0; i < n; i++) {
    const v = Math.acos(1 - 2 * (0.04 + 0.93 * ((i * 0.618) % 1))) / PI,
      p = at(i * 0.7549, v, 0.94 + rand() * 0.12),
      out = [p[0] / r, (p[1] - y - h / 2) / (h / 2), p[2] / r],
      tone = 0.7 + rand() * 0.55;
    const k = look(leaf, { kind: "leaf", rough: 0.55, print: region(sprig) });
    k.c = k.c.map((c, j) => c * tone * (j ? 1 : 0.85 + rand() * 0.45));
    // Cards lie along the surface and are lit as part of the whole ball.
    const f = P.count;
    P.push(...p, Math.atan2(out[0], out[2]) + spread(0.5), -Math.asin(max(-1, min(1, out[1]))) + spread(0.5), rand() * 6.3);
    for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) P.vertex(k, (u - 0.5) * s, (w - 0.5) * s, 0.02 * (u === w ? 1 : -1), 0, 0, 1, u, w);
    P.pop();
    for (let j = f; j < P.count; j++) for (let c = 0; c < 3; c++) P.nor[3 * j + c] = out[c];
    P.idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
  }
  P.twoSided(from, true);
}
// Square oak tub with ball finials, as in the orangeries.
export function tub(P, kind = 0) {
  const paint = look(["#24483a", "#5a5f58"][kind % 2], { kind: "wood", rough: 0.55, wear: 0.62 }),
    s = 0.29;
  P.block(paint, 2 * s, 0.5, 2 * s, 0, 0.32, 0, { b: 0.012 });
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      P.block(paint, 0.065, 0.63, 0.065, x * s, 0.315, z * s, { b: 0.01 });
      P.push(x * s, 0.63, z * s);
      P.turned(paint, [[0.018, 0], [0.034, 0.022], [0.034, 0.04], [0.018, 0.06], [0, 0.064]], 8, { crease: 2 });
      P.pop();
    }
  for (const y of [0.13, 0.51]) for (const r of [0, 1]) {
    P.push(0, y, 0, (r * PI) / 2);
    for (const z of [-1, 1]) P.block(BLACK, 2 * s + 0.02, 0.03, 0.008, 0, 0, z * (s + 0.004), { b: 0.002 });
    P.pop();
  }
  P.block(look("#2b2018", { kind: "stone", rough: 0.95 }), 2 * s - 0.05, 0.02, 2 * s - 0.05, 0, 0.565, 0);
  if (kind < 2) shrub(P, 0.56, 0.34, 0.68, { loose: 0.05, size: 0.2, count: 95, leaf: "#4a6a30" });
  else {
    P.rod(look("#5a4632", { kind: "stone", rough: 0.9 }), [[0, 0.55, 0], [0.012, 0.9, 0], [0, 1.25, 0.01]], 0.022, { seg: 4, sides: 6 });
    shrub(P, 1.12, 0.36, 0.7, { loose: 0.16, sprig: "laurel", size: 0.27, count: 85, leaf: "#56733f" });
  }
}
// Long zinc trough along the terrace edge, filled with winter box and heather.
export function trough(P, w = 1.5) {
  const zinc = look("#5e6462", { kind: "metal", rough: 0.55, metal: 0.45, wear: 0.6 });
  P.block(zinc, w, 0.44, 0.36, 0, 0.24, 0, { b: 0.02 });
  P.block(zinc, w + 0.03, 0.035, 0.39, 0, 0.455, 0, { b: 0.012 });
  P.block(look("#2b2018", { kind: "stone", rough: 0.95 }), w - 0.05, 0.02, 0.3, 0, 0.466, 0);
  for (let i = 0; i < 4; i++) {
    P.push((i - 1.5) * (w / 4.2) + spread(0.03), 0, spread(0.03), rand() * 6);
    shrub(P, 0.42, 0.21 + spread(0.03), 0.36 + rand() * 0.2, i % 3 === 1 ? { leaf: "#8f5a70", size: 0.15, count: 42, loose: 0.24 } : { size: 0.18, count: 44, loose: 0.14, leaf: "#4f6c36" });
    P.pop();
  }
}

// Winter lights: a cable that hangs between two points with warm bulbs along it.
export function lightString(P, a, b, sag, first = 0) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  P.rod(BLACK, Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.007, { seg: 12, sides: 3, caps: false });
  const n = max(3, Math.round(L / (P.near ? 0.46 : 0.92)));
  for (let i = 1; i < n; i++) {
    const p = at((i + spread(0.12)) / n),
      warm = look(["#ffb45a", "#ffc270", "#ffa844"][(i + first) % 3], { kind: "enamel", rough: 0.2, wear: 0, glow: 0.6, lamp: 15 });
    P.push(p[0], p[1] - 0.045, p[2]);
    P.turned(warm, [[0, -0.04], [0.027, -0.012], [0.018, 0.022], [0, 0.03]], 5, { exact: true, crease: 2 });
    P.pop();
  }
}
