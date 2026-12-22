import { look, Part } from "./foundry.js";
import { region } from "./prints.js";
import { stair } from "./terrain.js";

// A Guimard metro entrance. The origin is the middle of the top step and +z leads out to the
// street, so the stair goes down towards -z. Everything below y = 0 is a real hole.
const { PI, sin, cos, abs, max, min, exp } = Math;
const IRON = look("#3a6450", { rough: 0.42, metal: 0.25, wear: 0.62 }),
  SHIELD = look("#4d8068", { kind: "relief", rough: 0.42, metal: 0.25, wear: 0, print: region("shield") }),
  GRANITE = look("#b9b2a6", { kind: "stone", rough: 0.82 }),
  STEP = look("#a39d92", { kind: "stone", rough: 0.78 }),
  TILE = look("#fff6e4", { kind: "tile", rough: 0.16, print: region("tiles") }),
  RAILING = look("#6f7370", { kind: "metal", rough: 0.3, metal: 0.85, wear: 0.4 });
const { length: L, half: W, tread, rise, count } = stair;
const DEEP = -rise * count,
  HALL = 3.6,
  CEILING = DEEP + 2.12;

// Tiled wall: o is the bottom left corner seen from the front, u and v its two directions.
function tiled(P, o, u, v, w, h, keep = () => true) {
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) {
      const s = min(1, w - i),
        t = min(1, h - j);
      if (!keep(i, j, s, t)) continue;
      const f = P.count;
      for (const [a, b] of [[0, 0], [s, 0], [s, t], [0, t]]) {
        const p = o.map((c, k) => c + u[k] * (i + a) + v[k] * (j + b));
        P.vertex(TILE, ...p, ...n, a, b);
      }
      P.idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
    }
}

function well(P) {
  for (let i = 0; i < count - 1; i++) {
    const from = P.count,
      z = -tread * (i + 0.5) + 0.0175;
    P.block(STEP, 2 * W, rise + 0.05, tread + 0.035, 0, -rise * (i + 1) - (rise + 0.05) / 2, z, { b: 0.012 });
    // Feet polish the nosing and dirt stays in the corner behind.
    for (let k = from; k < P.count; k++) for (let c = 0; c < 3; c++) P.col[3 * k + c] *= P.pos[3 * k + 2] < z ? 0.42 : 1.16;
  }
  // Pale nosing on the first and last steps.
  for (const i of [0, count - 2]) P.block(look("#e9e4d2", { rough: 0.7, wear: 0.7 }), 2 * W - 0.1, 0.006, 0.06, 0, -rise * (i + 1) + 0.002, -tread * i - 0.03, { b: 0.002 });
  const end = L + HALL,
    floor = tread * (count - 1);
  P.quad(look("#5b564d", { kind: "stone", rough: 0.6 }), [-W, DEEP, -floor], [W, DEEP, -floor], [W, DEEP, -end], [-W, DEEP, -end]);
  // Side walls, only where they show above the steps; then the passage and its far wall.
  const above = (from) => (i, j, s, t) => DEEP + j + t > -rise * (from(i, s) / tread + 2);
  tiled(P, [-W, DEEP, 0], [0, 0, -1], [0, 1, 0], L, -DEEP - 0.02, above((i, s) => i + s));
  tiled(P, [W, DEEP, -L], [0, 0, 1], [0, 1, 0], L, -DEEP - 0.02, above((i) => L - i));
  tiled(P, [-W, DEEP, -L], [0, 0, -1], [0, 1, 0], HALL, CEILING - DEEP);
  tiled(P, [W, DEEP, -end], [0, 0, 1], [0, 1, 0], HALL, CEILING - DEEP);
  tiled(P, [-W, DEEP, -end], [1, 0, 0], [0, 1, 0], 2 * W, CEILING - DEEP);
  // Lintel over the passage: tiles below the coping, a blue enamel name band, a thick slab.
  tiled(P, [-W, CEILING, -L], [1, 0, 0], [0, 1, 0], 2 * W, -CEILING - 0.02);
  P.block(look("#d9d2c2", { kind: "stone", rough: 0.8 }), 2 * W + 0.4, 0.12, HALL + 0.3, 0, CEILING + 0.06, -L - HALL / 2 - 0.16, { b: 0.02 });
  P.block(look("#21407c", { kind: "enamel", rough: 0.2, wear: 0.3 }), 2 * W - 0.5, 0.16, 0.02, 0, CEILING + 0.2, -L + 0.012, { b: 0.004 });
  // Posters in glazed frames on the end wall and beside the stair.
  for (const [name, x] of [["poster1", -0.62], ["poster0", 0.62]]) {
    P.block(look("#3b2f22", { rough: 0.4, wear: 0.4 }), 0.92, 1.3, 0.05, x, DEEP + 1.12, -end + 0.03, { b: 0.012 });
    P.quad(look("#ffffff", { kind: "enamel", rough: 0.3, wear: 0, print: region(name) }), [x - 0.4, DEEP + 0.53, -end + 0.06], [x + 0.4, DEEP + 0.53, -end + 0.06], [x + 0.4, DEEP + 1.71, -end + 0.06], [x - 0.4, DEEP + 1.71, -end + 0.06]);
  }
  for (const z of [-L - 0.9, -L - 2.5]) P.block(look("#fff0cf", { rough: 0.4, wear: 0, glow: 0.55, lamp: 14 }), 0.9, 0.06, 0.15, 0, CEILING - 0.035, z, { b: 0.015 });
  // Handrails follow the flight and run level over the landing.
  for (const s of [-1, 1]) {
    const x = s * (W - 0.09),
      y = 0.88;
    P.rod(RAILING, [[x, y - 0.02, 0.1], [x, y - 0.06, -0.1], [x, y + DEEP + 0.15, -floor + 0.12], [x, y + DEEP, -floor - 0.25], [x, y + DEEP, -L + 0.12]], 0.021, { straight: true, sides: 8 });
    for (let i = 0; i < 4; i++) {
      const t = 0.7 + i * 1.35;
      P.rod(RAILING, [[x, y - 0.03 - (rise * t) / tread, -t], [x, y - 0.1 - (rise * t) / tread, -t], [x + s * 0.09, y - 0.12 - (rise * t) / tread, -t]], 0.009, { sides: 5, seg: 4 });
    }
    // Folding gate, pushed back against the walls.
    for (let i = 0; i < 5; i++) {
      const gx = s * (W - 0.05 - i * 0.085);
      P.block(look("#4c5450", { rough: 0.5, metal: 0.5, wear: 0.6 }), 0.018, CEILING - DEEP - 0.06, 0.028, gx, (CEILING + DEEP) / 2, -L + 0.07, { b: 0.003 });
      if (i && P.near) for (let k = 0; k < 4; k++) for (const d of [-1, 1]) P.rod(look("#4c5450", { rough: 0.5, metal: 0.5, wear: 0.6 }), [[gx, DEEP + 0.36 + k * 0.46 - d * 0.1, -L + 0.07], [gx + s * 0.085, DEEP + 0.36 + k * 0.46 + d * 0.1, -L + 0.07]], 0.006, { sides: 3, caps: false });
    }
  }
}

// Daylight falls in from the top and lamps glow at the bottom: write both on the vertices.
function light(P, from) {
  for (let i = from; i < P.count; i++) {
    const y = P.pos[3 * i + 1],
      z = P.pos[3 * i + 2];
    if (y > 0.001) continue;
    const inside = max(0, -z - L),
      open = exp(y * 0.5) * exp(-inside * 1.1) * (1 - 0.25 * exp(-(((y - DEEP) / 0.25) ** 2)));
    const day = 0.12 + 0.88 * open;
    const lamp = 0.55 * exp(-(max(0, -L - 0.4 - z < 0 ? L + z + 0.9 : 0) ** 2) / 5) * (0.55 + 0.45 * min(1, (y - DEEP) / 1.6));
    for (let k = 0; k < 3; k++) P.col[3 * i + k] *= day * [1, 0.94, 0.84][k];
    if (!P.ext[4 * i + 1]) {
      P.ext[4 * i + 1] = min(0.9, (lamp * 0.13) / day);
      P.ext[4 * i + 2] = 14;
    }
    P.ext[4 * i] = 0.34;
  }
}

// One bay of the balustrade along +x: swelling posts, a rail that breathes and a shield.
const shield = (w, h) => {
  const o = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 2 * PI,
      c = sin(a),
      s = cos(a);
    o.push([-w * c * (0.84 + 0.2 * s + 0.1 * cos(3 * a)), h * s * (1 - 0.13 * exp(-((c / 0.3) ** 2)) * (s > 0 ? 1 : 0))]);
  }
  return o;
};
function post(P) {
  P.rod(IRON, [[0, 0.1, 0], [0, 0.3, 0], [0.004, 0.7, 0], [0, 1.02, 0], [0, 1.16, 0]], (t) => 0.029 + 0.026 * exp(-((t / 0.13) ** 2)) + 0.017 * exp(-(((t - 0.86) / 0.09) ** 2)) - 0.018 * max(0, t - 0.9) * 10, { seg: 7, sides: 5 });
}
function bay(P, d) {
  const r = (pts, t, o) => P.rod(IRON, pts.map(([x, y, z = 0]) => [x * d, y, z]), t, o);
  r([[0, 0.99], [0.18, 1.0], [0.36, 1.07], [0.5, 1.085], [0.64, 1.07], [0.82, 1.0], [1, 0.99]], [0.021, 0.03], { up: [0, 1, 0], seg: 8, sides: 4 });
  r([[0, 0.24], [0.3, 0.225], [0.5, 0.21], [0.7, 0.225], [1, 0.24]], [0.016, 0.022], { up: [0, 1, 0], seg: 4, sides: 4 });
  for (const s of [0, 1]) {
    const m = (x) => (s ? 1 - x : x);
    r([[m(0.03), 0.3], [m(0.1), 0.5], [m(0.24), 0.66], [m(0.2), 0.86], [m(0.34), 1.05]], (t) => 0.018 - 0.006 * t, { seg: 7, sides: 3, caps: false });
    if (P.near) r([[m(0.05), 0.92], [m(0.12), 0.78], [m(0.26), 0.62], [m(0.22), 0.4], [m(0.32), 0.24]], (t) => 0.013 + 0.003 * sin(t * 9), { seg: 7, sides: 3, caps: false });
  }
  P.push(d / 2, 0.64, 0);
  P.plate(SHIELD, shield(0.2, 0.31).filter((_, i) => P.near || i % 2 === 0), 0.034, { b: 0.01, wrap: (x, y) => [0.5 + x / 0.46, 0.5 + y / 0.68] });
  P.pop();
}

// The two lamp stems grow out of the pavement and bow towards each other.
function stem(P, s) {
  const X = W + 0.16;
  const R = (t) => 0.043 + 0.085 * exp(-((t / 0.09) ** 2)) + 0.018 * exp(-(((t - 0.26) / 0.05) ** 2)) + 0.022 * exp(-(((t - 0.6) / 0.06) ** 2)) - 0.012 * t;
  P.rod(IRON, [[s * X, 0.0, 0.06], [s * (X + 0.015), 0.6, 0.06], [s * (X - 0.02), 1.5, 0.05], [s * (X + 0.03), 2.5, 0.04], [s * X, 3.3, 0.05], [s * (X - 0.16), 3.98, 0.1], [s * (X - 0.42), 4.27, 0.2], [s * (X - 0.62), 4.2, 0.32], [s * (X - 0.68), 4.02, 0.38]], (t) => [R(t), R(t) * 1.12], { seg: 26, sides: 9 });
  // Tendons that split from the stalk like roots and shoots.
  const cord = (pts, r, seg = 9) => P.rod(IRON, pts.map(([x, y, z]) => [s * (X + x), y, z]), r, { seg, sides: 5 });
  cord([[0.13, 0, 0.13], [0.09, 0.22, 0.12], [0.06, 0.7, 0.1], [0.035, 1.2, 0.08]], (t) => 0.036 * (1 - 0.75 * t));
  cord([[-0.12, 0, 0.14], [-0.08, 0.25, 0.13], [-0.06, 0.8, 0.1], [-0.04, 1.35, 0.07]], (t) => 0.036 * (1 - 0.75 * t));
  cord([[0, 0, -0.12], [0, 0.25, -0.07], [0, 0.7, -0.02]], (t) => 0.036 * (1 - 0.75 * t));
  cord([[0.0, 2.25, 0.06], [-0.12, 2.6, 0.07], [-0.27, 2.72, 0.07], [-0.36, 2.63, 0.07], [-0.3, 2.56, 0.07]], (t) => 0.026 * (1 - 0.6 * t), 11);
  cord([[0.02, 2.85, 0.05], [-0.09, 3.3, 0.06], [-0.27, 3.5, 0.07], [-0.4, 3.44, 0.07]], (t) => 0.024 * (1 - 0.5 * t), 9);
  cord([[-0.02, 3.55, 0.06], [0.09, 3.9, 0.08], [0.04, 4.22, 0.13], [-0.12, 4.42, 0.2], [-0.34, 4.47, 0.27]], (t) => 0.024 * (1 - 0.8 * t), 11);
  // The lamp: an amber bud hanging out of a ribbed leaf.
  P.push(s * (X - 0.69), 3.86, 0.42, 0, -0.42, s * 0.16);
  P.turned(look("#f08a00", { kind: "enamel", rough: 0.16, wear: 0, glow: 0.12, lamp: 12 }), [[0, -0.235], [0.045, -0.222], [0.095, -0.165], [0.118, -0.08], [0.112, 0.01], [0.08, 0.09], [0.05, 0.12]], 16, { crease: 2 });
  P.skin(IRON, P.segments(20, 9), P.segments(8, 4), (u, v) => {
    const a = u * 2 * PI,
      r = 0.05 + 0.1 * sin(v * 1.75) + 0.012 * v * abs(cos(a * 3)),
      drop = 0.24 * v ** 1.6 * (0.62 + 0.38 * cos(a - PI) + 0.12 * cos(a * 6));
    return [sin(a) * r, 0.16 - drop, cos(a) * r];
  }, { loopU: true, flip: true });
  P.pop();
}

function sign(P) {
  const w = 1.06,
    h = 0.3,
    y0 = 3.05,
    o = [];
  for (let i = 0; i <= 12; i++) o.push([w * (1 - i / 6), h * (0.8 + 0.28 * sin((i / 12) * PI))]);
  for (let i = 0; i <= 12; i++) o.push([-w * (1 - i / 6) * 0.97, -h * (0.86 + 0.14 * sin((i / 12) * PI))]);
  const bent = (x, y) => [0.5 + x / (2 * w), 0.5 + y / (2 * h * 1.08)];
  P.push(0, y0, 0.07);
  P.plate(look("#ffffff", { kind: "enamel", rough: 0.2, wear: 0.35, print: region("metro") }), o, 0.02, { b: 0.004, wrap: (x, y, z) => { const [u, v] = bent(x, y); return [z < 0 ? 1 - u : u, v]; } });
  P.rod(IRON, o.map(([x, y]) => [x, y, 0]), [0.02, 0.026], { closed: true, seg: 34, sides: 5, up: [0, 0, 1] });
  for (const s of [-1, 1]) {
    P.rod(IRON, [[s * w * 0.98, 0.1, 0], [s * 1.2, 0.06, 0], [s * 1.44, -0.12, 0]], 0.022, { seg: 7 });
    P.rod(IRON, [[s * w * 0.98, -0.16, 0], [s * 1.22, -0.26, 0], [s * 1.45, -0.5, 0]], 0.022, { seg: 7 });
  }
  P.rod(IRON, [[-0.62, h * 1.02, 0], [-0.3, h * 1.36, 0], [0, h * 1.18, 0], [0.3, h * 1.36, 0], [0.62, h * 1.02, 0]], (t) => 0.012 + 0.012 * sin(t * PI), { seg: 18, sides: 6 });
  P.pop();
}

export function metro(P) {
  const from = P.count;
  well(P);
  light(P, from);
  // Granite plinth on three sides carries the ironwork.
  const X = W + 0.16;
  for (const s of [-1, 1]) P.block(GRANITE, 0.3, 0.16, L + 0.42, s * X, 0.055, -L / 2 - 0.13, { b: 0.018 });
  P.block(GRANITE, 2 * W + 0.02, 0.16, 0.3, 0, 0.056, -L - 0.17, { b: 0.018 });
  const n = 6,
    d = (L + 0.04) / n;
  for (const s of [-1, 1]) {
    P.push(s * X, 0.02, 0.02, PI / 2);
    for (let i = 0; i < n; i++) {
      P.push(i * d, 0, 0);
      bay(P, d);
      if (i) post(P);
      P.pop();
    }
    P.push(n * d + 0.15, 0, 0);
    post(P);
    P.pop();
    P.pop();
    stem(P, s);
  }
  P.push(-X, 0.02, -L - 0.17);
  for (let i = 0; i < 3; i++) {
    P.push(i * ((2 * X) / 3), 0, 0);
    bay(P, (2 * X) / 3);
    if (i) post(P);
    P.pop();
  }
  P.pop();
  sign(P);
  // Map of the lines at the back, facing the pavement, and studs to warn blind walkers.
  P.push(0, 0, -L - 0.23, PI);
  P.block(IRON, 1.04, 1.46, 0.07, 0, 1.5, 0.03, { b: 0.02 });
  for (const s of [-1, 1]) P.rod(IRON, [[s * 0.42, 0.08, 0.02], [s * 0.42, 0.8, 0.02]], 0.03, { sides: 8 });
  P.quad(look("#ffffff", { kind: "enamel", rough: 0.18, wear: 0, glow: 0.07, lamp: 13, print: region("lines") }), [-0.46, 0.83, 0.067], [0.46, 0.83, 0.067], [0.46, 2.17, 0.067], [-0.46, 2.17, 0.067]);
  P.push(0, 0, 0, PI);
  P.quad(look("#ffffff", { kind: "enamel", rough: 0.18, wear: 0, glow: 0.07, lamp: 13, print: region("plan") }), [-0.46, 0.99, 0.007], [0.46, 0.99, 0.007], [0.46, 2.02, 0.007], [-0.46, 2.02, 0.007]);
  P.pop();
  P.pop();
  for (let i = 0; i < 4; i++) {
    const x = -1.2 + i * 0.6;
    P.quad(look("#f2efe4", { kind: "relief", rough: 0.75, wear: 0, print: region("studs") }), [x, 0.008, 1.0], [x + 0.595, 0.008, 1.0], [x + 0.595, 0.008, 0.6], [x, 0.008, 0.6]);
  }
}

// The three closed sides as thin capsules in the same frame, plus the two lamp stems.
export const metroRails = [
  [-W - 0.16, 0.06, -W - 0.16, -L - 0.17, 0.09],
  [W + 0.16, 0.06, W + 0.16, -L - 0.17, 0.09],
  [-W - 0.16, -L - 0.17, W + 0.16, -L - 0.17, 0.11],
];
export const metroLamps = [-1, 1].map((s) => [s * (W - 0.53), 3.78, 0.46]);
