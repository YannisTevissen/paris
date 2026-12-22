import * as THREE from "./vendor/three.module.js";

// One bird, sculpted in code: a lofted body and neck, wings that fold along the
// flanks, a tail that fans, feet that walk. Every joint moves in the vertex
// shader from five numbers per bird, so a whole flock is one draw call.
const { lerp, clamp, smoothstep } = THREE.MathUtils;
const { sin, cos, PI, abs, sign, min, max } = Math;

// Standing profiles, tail to face: z, y, half width, half height, tilt (degrees).
const PIGEON = {
  spine: [
    [-0.118, 0.072, 0.014, 0.008, 6],
    [-0.097, 0.076, 0.028, 0.019, 10],
    [-0.064, 0.086, 0.042, 0.035, 15],
    [-0.024, 0.099, 0.053, 0.0485, 21],
    [0.016, 0.112, 0.058, 0.056, 28],
    [0.049, 0.127, 0.0555, 0.055, 40],
    [0.07, 0.149, 0.0445, 0.0455, 57],
    [0.0775, 0.171, 0.0315, 0.0325, 73],
    [0.081, 0.19, 0.0236, 0.0255, 74],
    [0.0865, 0.2055, 0.0198, 0.0222, 54],
    [0.0975, 0.2135, 0.0186, 0.02, 22],
    [0.1105, 0.2135, 0.0142, 0.0158, -4],
    [0.121, 0.2095, 0.007, 0.008, -16],
  ],
  tilt: 0.38,
  neck: [0.142, 0.06, 0.203, 0.088],
  shoulder: [0.03, 0.152, 0.03],
  hip: [0.021, 0.07, -0.004],
  foot: 0.018,
  beak: { length: 0.0225, width: 0.0044, drop: 0.007, cere: 1 },
  eye: [0.1025, 0.2172, 0.0172, 0.0044],
  toe: 0.03,
  wing: { span: 0.315, lead: [0.03, 0.052, 0.056, 0.022, -0.066], trail: [-0.086, -0.09, -0.084, -0.084, -0.08] },
  fold: { front: 5.35, rear: 1.4, tip: [0.017, 0.075, -0.168] },
  tail: { root: [0.083, -0.078], tip: [0.056, -0.192], half: 0.027, fan: 0.86 },
};
const SPARROW = {
  ...PIGEON,
  spine: [
    [-0.043, 0.043, 0.006, 0.004, 4],
    [-0.035, 0.0445, 0.011, 0.009, 8],
    [-0.022, 0.048, 0.018, 0.0165, 14],
    [-0.006, 0.0525, 0.0225, 0.0215, 20],
    [0.01, 0.058, 0.0235, 0.0235, 28],
    [0.022, 0.0655, 0.0215, 0.0225, 40],
    [0.0285, 0.0755, 0.0175, 0.0185, 52],
    [0.0315, 0.083, 0.0152, 0.0162, 58],
    [0.034, 0.0885, 0.0146, 0.0155, 50],
    [0.0375, 0.0925, 0.0144, 0.0148, 34],
    [0.043, 0.0945, 0.0132, 0.0135, 12],
    [0.049, 0.0935, 0.0096, 0.0102, -4],
    [0.0535, 0.0915, 0.0052, 0.0058, -10],
  ],
  tilt: 0.36,
  neck: [0.074, 0.025, 0.089, 0.036],
  shoulder: [0.013, 0.073, 0.016],
  hip: [0.009, 0.036, 0],
  foot: 0.006,
  beak: { length: 0.0115, width: 0.0042, drop: 0.002, cere: 0 },
  eye: [0.0465, 0.0965, 0.0112, 0.0021],
  toe: 0.013,
  wing: { span: 0.115, lead: [0.012, 0.018, 0.02, 0.01, -0.016], trail: [-0.036, -0.037, -0.035, -0.032, -0.024] },
  fold: { front: 5, rear: 1.5, tip: [0.006, 0.05, -0.052] },
  tail: { root: [0.047, -0.028], tip: [0.05, -0.091], half: 0.007, fan: 0.5 },
};
// Black-headed gull: only ever seen overhead, long narrow wings.
const GULL = {
  ...PIGEON,
  wing: { span: 0.5, lead: [0.03, 0.075, 0.1, 0.055, -0.07], trail: [-0.09, -0.07, -0.045, -0.055, -0.09] },
  tail: { root: [0.112, -0.078], tip: [0.083, -0.19], half: 0.03, fan: 0.5 },
};
const SHAPES = { pigeon: PIGEON, sparrow: SPARROW, gull: GULL };
export const KIND = { pigeon: 0, sparrow: 1, gull: 2 };

// Wing grids are given as rows from the shoulder out and from front to back:
// close together at the rim, where the plumage tucks under.
const even = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
const NEAR = {
  rings: 26,
  sides: 16,
  arm: [[0, 0.07, 0.3, 0.56, 0.8, 0.94, 1], [0, 0.06, 0.2, 0.4, 0.6, 0.8, 1]],
  hand: [even(5), even(5)],
  tail: [6, 2],
  lift: 0,
  toes: true,
};
const MID = {
  rings: 15,
  sides: 10,
  arm: [[0, 0.12, 0.55, 0.9, 1], [0, 0.1, 0.4, 0.7, 1]],
  hand: [even(2), even(3)],
  tail: [2, 1],
  lift: 0.25,
  toes: true,
};
const FAR = {
  rings: 9,
  sides: 7,
  arm: [[0, 0.15, 0.6, 1], [0, 0.5, 1]],
  hand: [even(2), even(2)],
  tail: [2, 1],
  lift: 0.7,
  toes: false,
};
export const DETAIL = { near: NEAR, mid: MID, far: FAR };

function ringAt(spine, u) {
  const n = spine.length - 1,
    i = min(n - 1, Math.floor(u)),
    t = u - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => spine[clamp(i + k, 0, n)]);
  return b.map((v, k) => v + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + t * (3 * (v - c[k]) + d[k] - a[k]))));
}
// A point on the plumage: u along the spine, f round it from the back (0) down
// the right side, lifted off the skin by the given height.
function skin(shape, u, f, lift = 0) {
  const [z, y, w, h, tilt] = ringAt(shape.spine, u),
    a = (tilt * PI) / 180,
    c = cos(f),
    keel = 1 - 0.13 * max(0, -c) ** 2,
    up = c * (h + lift);
  return [sin(f) * (w * keel + lift), y + up * cos(a), z - up * sin(a)];
}
class Sculpture {
  constructor() {
    Object.assign(this, { position: [], normal: [], uv: [], open: [], openNormal: [], rig: [], index: [] });
  }
  // A grid of nu by nv cells over a surface given twice: at rest and spread.
  // Normals come from the surface itself, so both poses are lit correctly.
  // Knots place the rows; without them they are even.
  sheet(nu, nv, rest, spread, uv, rig, flip, knots) {
    const first = this.position.length / 3,
      e = 2e-3;
    // Stay off the rim: a pole has no slope of its own.
    const slope = (f, U, V) => {
      const u = clamp(U, 0.01, 0.99),
        v = clamp(V, 0.01, 0.99);
      const [a, b] = [f(min(1, u + e), v), f(max(0, u - e), v)],
        [c, d] = [f(u, min(1, v + e)), f(u, max(0, v - e))],
        p = a.map((x, i) => x - b[i]),
        q = c.map((x, i) => x - d[i]),
        n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]],
        l = (flip ? -1 : 1) / (Math.hypot(...n) || 1);
      return n.map((x) => x * l);
    };
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = knots ? knots[0][i] : i / nu,
          v = knots ? knots[1][j] : j / nv;
        this.position.push(...rest(u, v));
        this.normal.push(...slope(rest, u, v));
        this.open.push(...(spread ?? rest)(u, v));
        this.openNormal.push(...slope(spread ?? rest, u, v));
        this.uv.push(...uv(u, v));
        this.rig.push(...rig(u, v));
        if (i === nu || j === nv) continue;
        const o = first + j * (nu + 1) + i,
          n = o + nu + 1;
        this.index.push(...(flip ? [o, n, o + 1, o + 1, n, n + 1] : [o, o + 1, n, o + 1, n + 1, n]));
      }
  }
  build() {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, size] of Object.entries({ position: 3, normal: 3, uv: 2, open: 3, openNormal: 3, rig: 4 }))
      g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    return g;
  }
}
// rig = part, joint coordinate, neck weight, position along the spine.
const PART = { body: 0, wing: 1, tail: 2, leg: 3, beak: 4, eye: 5 };

function body(out, shape, detail) {
  const last = shape.spine.length - 1;
  const neck = (u) => clamp((u - 5) / 4, 0, 1);
  out.sheet(
    detail.sides,
    detail.rings,
    // Seam under the belly. Crowd the rings towards the head.
    (u, v) => skin(shape, last * v ** 0.86, (u - 0.5) * 2 * PI),
    null,
    (u, v) => [u, v ** 0.86],
    (u, v) => [PART.body, 0, neck(last * v ** 0.86), v ** 0.86],
    true
  );
}
function beak(out, shape, detail) {
  const [z, y, w, h] = shape.spine.at(-1),
    { length, width, drop, cere } = shape.beak;
  out.sheet(
    detail.toes ? 6 : 3,
    detail.toes ? 4 : 1,
    (u, v) => {
      const a = (u - 0.5) * 2 * PI,
        // The white cere swells over the nostrils before the bill narrows.
        swell = 1 + 0.5 * cere * Math.exp(-(((v - 0.22) / 0.16) ** 2)) * max(0, cos(a)),
        r = lerp(w * 0.72, width, min(1, v * 3)) * (1 - 0.96 * v ** 2.2);
      return [sin(a) * r * 0.9, y + cos(a) * r * 0.86 * swell - drop * v ** 1.6, z - 0.0015 + length * v];
    },
    null,
    (u, v) => [u, v],
    () => [PART.beak, 0, 1, 1],
    true
  );
}
function eyes(out, shape, detail) {
  if (!detail.toes) return;
  const [z, y, x, r] = shape.eye;
  for (const s of [-1, 1])
    out.sheet(
      8,
      2,
      (u, v) => {
        const a = u * 2 * PI,
          k = v * r;
        return [s * (x + 0.35 * r * (1 - v * v)), y + sin(a) * k, z + cos(a) * k - 0.06 * k];
      },
      null,
      (u, v) => [u, v],
      () => [PART.eye, 0, 1, 1],
      s < 0
    );
}
// The folded wing is a shield on the flank whose rear edge carries the bars; the
// flight feathers slide under it and reach back over the tail.
function wings(out, shape, detail) {
  const { front, rear, tip } = shape.fold,
    { span, lead, trail } = shape.wing,
    size = span / 0.315,
    [sx, sy, sz] = shape.shoulder,
    T = shape.tilt;
  const shield = (s, c) => {
    const k = s * 2,
      top = lerp(0.62, 0.05, c ** 0.8),
      low = lerp(2.02, 1.55, c);
    // Tucked under the breast in front and under the back above, loose behind.
    const rim =
        smoothstep(c, 0, 0.07) *
        lerp(smoothstep(k, 0, 0.08), 1, smoothstep(c, 0.45, 0.8)) *
        lerp(1 - smoothstep(k, 0.93, 1), 1, smoothstep(c, 0.6, 0.9)),
      lift = size * (lerp(-0.0025, 0.0046 * (1 + detail.lift), rim) + 0.002 * c);
    // The bend of the wing is the foremost point, low on the breast.
    return skin(shape, lerp(front - (k < 0.62 ? 3.1 : 4) * (k - 0.62) ** 2, rear, c), lerp(top, low, k), lift);
  };
  const folded = (s, c) => {
    if (s <= 0.5) return shield(s, c);
    const k = s * 2 - 1,
      a = shield(lerp(0.12, 0.49, k), lerp(0.8, 0.4, k)),
      b = shield(0.16, 1).map((v, i) => lerp(v, tip[i], k ** 0.55));
    const p = a.map((v, i) => lerp(v, b[i], c));
    p[0] += size * (0.004 * sin(PI * c) * k - 0.0022 * (1 - c));
    return p;
  };
  const edge = (keys, s) => {
    const i = min(3, Math.floor(s * 4)),
      t = s * 4 - i,
      [a, b, c, d] = [-1, 0, 1, 2].map((k) => keys[clamp(i + k, 0, 4)]);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };
  const spread = (s, c) => {
    const along = lerp(edge(lead, s), edge(trail, s), c),
      camber = 0.014 * size * sin(PI * min(1, c * 1.15)) * (1 - 0.7 * s);
    return [sx + s * span, sy + along * sin(T) + camber * cos(T), sz + along * cos(T) - camber * sin(T)];
  };
  for (const side of [-1, 1]) {
    const mirror = (f) => (s, c) => {
      const p = f(s, c);
      p[0] *= side;
      return p;
    };
    for (const [from, knots] of [
      [0, detail.arm],
      [0.5, detail.hand],
    ]) {
      const part = (f) => mirror((u, v) => f(from + u * 0.4999 + (from ? 0.0001 : 0), v));
      out.sheet(
        knots[0].length - 1,
        knots[1].length - 1,
        part(folded),
        part(spread),
        (u, v) => [from + u * 0.5, v],
        (u, v) => [PART.wing, side * max(0.002, from + u * 0.5), 0, v],
        side < 0,
        knots
      );
    }
  }
}
function tail(out, shape, detail) {
  const { root, tip, half, fan } = shape.tail,
    length = Math.hypot(tip[0] - root[0], tip[1] - root[1]),
    dy = (tip[0] - root[0]) / length,
    dz = (tip[1] - root[1]) / length;
  const plate = (width, angle) => (u, v) => {
    const k = u * 2 - 1,
      a = k * angle,
      along = length * v * lerp(1, cos(a), 0.9) * (1 - 0.05 * k * k),
      x = k * width * (0.72 + 0.28 * v) + sin(a) * length * v;
    return [x, root[0] + dy * along - 0.22 * abs(x) * (angle > 0.3 ? 0.35 : 1), root[1] + dz * along];
  };
  out.sheet(...detail.tail, plate(half, 0.03), plate(half * 0.7, fan), (u, v) => [u, v], (u, v) => [PART.tail, 0, 0, v]);
}
function legs(out, shape, detail) {
  const [hx, hy, hz] = shape.hip,
    foot = shape.foot,
    r = shape.toe * 0.075,
    ankle = [hy * 0.52, hz - shape.toe * 0.3];
  const tube = (path, radii, nu, nv, side) =>
    out.sheet(
      nu,
      nv,
      (u, v) => {
        const i = min(path.length - 2, Math.floor(v * (path.length - 1))),
          t = v * (path.length - 1) - i,
          p = path[i].map((k, n) => lerp(k, path[i + 1][n], t)),
          q = lerp(radii[i], radii[i + 1], t),
          a = u * 2 * PI,
          d = path[i + 1].map((k, n) => k - path[i][n]),
          flat = abs(d[1]) < Math.hypot(d[0], d[2]);
        const across = Math.atan2(d[0], d[2]);
        return flat
          ? [p[0] + cos(a) * q * cos(across), p[1] + sin(a) * q * 0.8, p[2] - cos(a) * q * sin(across)]
          : [p[0] + cos(a) * q, p[1], p[2] + sin(a) * q];
      },
      null,
      (u, v) => [u, v],
      (u, v) => [PART.leg, side, 0, path[0][1] > hy * 0.7 ? 0 : 1],
      true
    );
  for (const s of [-1, 1]) {
    const x = s * hx,
      n = detail.toes ? 5 : 3;
    // Feathered thigh, then the bare shank down to the foot.
    tube([[x * 0.8, hy * 1.15, hz + 0.003], [x, ankle[0], ankle[1]]], [shape.toe * 0.62, r * 1.7], n, 1, s);
    tube([[x, ankle[0] * 1.06, ankle[1]], [x, r, foot]], [r * 1.25, r * 1.05], n, 1, s);
    for (const [turn, length] of detail.toes
      ? [
          [0, 1],
          [0.62, 0.84],
          [-0.62, 0.84],
          [PI, 0.52],
        ]
      : [
          [0.35, 0.9],
          [-0.35, 0.9],
        ]) {
      const a = turn + s * 0.16,
        l = shape.toe * length;
      tube(
        [
          [x, r, foot],
          [x + sin(a) * l * 0.55, r * 1.15, foot + cos(a) * l * 0.55],
          [x + sin(a) * l, r * 0.2, foot + cos(a) * l],
        ],
        [r, r * 0.85, r * 0.2],
        3,
        detail.toes ? 2 : 1,
        s
      );
    }
  }
}
function birdGeometry(kind, detail) {
  const out = new Sculpture(),
    shape = SHAPES[kind];
  for (const part of [body, beak, eyes, wings, tail, legs]) part(out, shape, detail);
  return out.build();
}

// ---- Feathers, drawn once ------------------------------------------------
function brush(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true });
}
let seed = 77;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// One vane: rounded tip, pale shaft, darker towards the edge it tucks under.
function vane(g, x, y, w, l, tone, tip = 0.5) {
  const outline = () => {
    g.beginPath();
    g.moveTo(x - w / 2, y);
    g.lineTo(x - w / 2, y + l * (1 - 0.32 * tip) - w * 0.2);
    g.quadraticCurveTo(x - w * 0.46, y + l, x + w * 0.06, y + l);
    g.quadraticCurveTo(x + w * 0.5, y + l * 0.985, x + w / 2, y + l * (1 - 0.22 * tip) - w * 0.2);
    g.lineTo(x + w / 2, y);
    g.closePath();
  };
  const shade = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0),
    grey = (v) => `rgb(${(v * 255) | 0},${(v * 255) | 0},${(v * 255) | 0})`;
  shade.addColorStop(0, grey(tone * 0.7));
  shade.addColorStop(0.2, grey(tone * 0.94));
  shade.addColorStop(0.55, grey(tone));
  shade.addColorStop(1, grey(tone * 1.04));
  outline();
  g.fillStyle = shade;
  g.fill();
  g.save();
  g.clip();
  g.lineWidth = 0.7;
  for (let k = 0; k < l / 2.4; k++) {
    const at = y + k * 2.4 + rand();
    g.strokeStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${0.05 + rand() * 0.08})`;
    g.beginPath();
    g.moveTo(x, at);
    g.lineTo(x - w * 0.55, at + w * 0.35);
    g.moveTo(x, at);
    g.lineTo(x + w * 0.55, at + w * 0.35);
    g.stroke();
  }
  g.strokeStyle = "rgba(20,20,20,.35)";
  g.lineWidth = Math.max(0.8, w * 0.04);
  g.beginPath();
  g.moveTo(x + w * 0.06, y);
  g.lineTo(x + w * 0.06, y + l * 0.96);
  g.stroke();
  outline();
  g.strokeStyle = "rgba(0,0,0,.42)";
  g.lineWidth = Math.max(1.2, w * 0.09);
  g.stroke();
  g.restore();
}
let textures;
function featherTextures() {
  if (textures) return textures;
  // Contour feathers: a tile of overlapping scales.
  const n = 256,
    tile = brush(n, n);
  tile.fillStyle = "#c8c8c8";
  tile.fillRect(0, 0, n, n);
  for (let row = 8; row >= -1; row--)
    for (let i = -1; i < 9; i++) vane(tile, (i + (row & 1 ? 0.5 : 0)) * 32 + 16, row * 32 - 22, 37, 60, 0.8 + 0.06 * sin(i * 5.1 + row * 2.7), 0.9);
  const scales = new THREE.CanvasTexture(tile.canvas);
  scales.wrapS = scales.wrapT = THREE.RepeatWrapping;
  scales.anisotropy = 4;
  // Wing from above, body at the left, leading edge at the top. Red is the
  // feather shading, green the two bars, blue the chequer, alpha the outline.
  const W = 512,
    H = 256,
    tone = brush(W, H),
    bars = brush(W, H),
    check = brush(W, H);
  const row = (from, to, w, y, l, shade, tip) => {
    for (let x = to; x > from - w; x -= w) vane(tone, x, y(x), w * 1.22, l(x), shade * (0.95 + rand() * 0.1), tip);
  };
  // Secondaries, then the long primaries with gaps between their fingers.
  row(0, 270, 22, () => 96, () => 156 + rand() * 3, 0.78, 0.35);
  for (let i = 9; i >= 0; i--) {
    const x = 274 + i * 25;
    vane(tone, x + 6, 84, 31 - i * 0.7, 170 - (i % 3) * 2 - max(0, i - 7) * 7, 0.76 - i * 0.012, 0.1 + i * 0.05);
  }
  row(0, 512, 20, () => 74, () => 72, 0.82, 0.8);
  row(0, 512, 17, () => 44, () => 56, 0.85, 0.9);
  row(0, 512, 14, () => 18, () => 46, 0.87, 0.9);
  row(0, 512, 11, () => -12, () => 48, 0.9, 0.9);
  bars.fillStyle = "#fff";
  for (const [y, h, bend] of [
    [142, 21, 10],
    [193, 27, 4],
  ])
    for (let x = 0; x < 262; x += 20) {
      const t = x / 262,
        wide = h * (1 - 0.35 * t) * (0.9 + rand() * 0.2);
      bars.beginPath();
      bars.ellipse(x + 9, y + bend * t + rand() * 3, 11.5, wide / 2, 0, 0, 7);
      bars.fill();
    }
  check.fillStyle = "#fff";
  for (const [y, w] of [
    [36, 14],
    [66, 17],
    [98, 20],
    [128, 21],
  ])
    for (let x = 0; x < 290; x += w) {
      const at = y + rand() * 6,
        k = 0.7 + rand() * 0.3;
      check.beginPath();
      check.moveTo(x + 1, at - 11 * k);
      check.quadraticCurveTo(x + w / 2, at - 15 * k, x + w * k, at - 11 * k);
      check.quadraticCurveTo(x + w * 0.8, at + 6, x + w / 2 + 2, at + 9 * k);
      check.quadraticCurveTo(x + w * 0.2, at + 4, x + 1, at - 11 * k);
      check.fill();
    }
  const [a, b, c] = [tone, bars, check].map((g) => g.getImageData(0, 0, W, H).data),
    data = new Uint8Array(W * H * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = a[i];
    data[i + 1] = b[i + 3];
    data[i + 2] = c[i + 3];
    data[i + 3] = a[i + 3];
  }
  const wing = new THREE.DataTexture(data, W, H);
  wing.magFilter = THREE.LinearFilter;
  wing.minFilter = THREE.LinearMipmapLinearFilter;
  wing.generateMipmaps = true;
  wing.anisotropy = 4;
  wing.needsUpdate = true;
  return (textures = { scales, wing });
}

// ---- Shader --------------------------------------------------------------
const POSE = `
attribute vec3 open,openNormal;attribute vec4 rig,iPlace,iBody,iHead,iGait,iLook;
uniform vec4 uNeck,uShoulder;uniform vec3 uHip;uniform float uToe;
// Turn the pair (forward, up) nose-down, or (right, forward) to the right.
vec2 nod(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(v.x*c+v.y*s,v.y*c-v.x*s);}
vec2 swing(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(v.x*c+v.y*s,v.y*c-v.x*s);}
void poseBird(inout vec3 p,inout vec3 n){
 float part=rig.x,air=iBody.z,tuck=iGait.z;
 if(part>2.5&&part<3.5){
  // One foot planted and sliding back under the body, the other lifted through.
  float f=fract(iGait.x+rig.y*.25),down=step(f,.62),k=clamp((uHip.y-p.y)/uHip.y,0.,1.);
  float t=down>.5?f/.62:(f-.62)/.38,reach=mix(1.,-1.,down>.5?t:1.-t*t*(3.-2.*t));
  p.z+=reach*uToe*1.45*iGait.y*k;
  p.y+=(1.-down)*sin(3.1416*t)*uToe*.85*iGait.y*k*step(p.y,uHip.y*.9);
  // In the air the legs trail under the tail.
  p.zy=mix(p.zy,uHip.zy+nod(p.zy-uHip.zy,1.35)*.6+vec2(-.2,.3)*uHip.y,tuck);
 }else if(part>1.5&&part<2.5){
  p=mix(p,open,iGait.w);n=normalize(mix(n,openNormal,iGait.w));
 }else if(part>.5&&part<1.5){
  float side=sign(rig.y),s=abs(rig.y);
  p=mix(p,open,air);n=normalize(mix(n,openNormal,air));
  // Beat about the body axis; the hand lags the arm, which bends the wing.
  float a=mix(iBody.w,iLook.y,s)*air,T=uShoulder.w;
  vec3 o=vec3(side*uShoulder.x,uShoulder.yz),r=p-o,d=vec3(0.,sin(T),cos(T)),u=vec3(0.,d.z,-d.y);
  vec2 q=vec2(r.x*side,dot(r,u)),m=vec2(n.x*side,dot(n,u));float c=cos(a),e=sin(a);
  q=vec2(q.x*c-q.y*e,q.x*e+q.y*c);m=vec2(m.x*c-m.y*e,m.x*e+m.y*c);
  p=o+d*dot(r,d)+u*q.y+vec3(side*q.x,0.,0.);n=d*dot(n,d)+u*m.y+vec3(side*m.x,0.,0.);
 }else{
  p+=n*iLook.w*(1.-.8*rig.z);
  float w=rig.z,h=smoothstep(.45,1.,w),k=smoothstep(0.,.75,w);
  vec2 q=nod(p.zy-uNeck.wz,iHead.z*h),m=nod(n.zy,iHead.z*h);
  vec2 y=swing(vec2(p.x,q.x),iHead.w*h),j=swing(vec2(n.x,m.x),iHead.w*h);
  p=vec3(y.x,q.y+uNeck.z,y.y+uNeck.w);n=vec3(j.x,m.y,j.y);
  p.zy=uNeck.yx+nod(p.zy-uNeck.yx,iHead.y*k);n.zy=nod(n.zy,iHead.y*k);
  p.z+=iHead.x*k;
 }
 // Legs stay under a bird that bows to peck, and swing with one that flies.
 float lean=-iBody.x*(part>2.5&&part<3.5?tuck:1.);
 p.zy=uHip.zy+nod(p.zy-uHip.zy,lean);n.zy=nod(n.zy,lean);
 p.xy=vec2(0.,uHip.y)+swing(p.xy-vec2(0.,uHip.y),iBody.y);n.xy=swing(n.xy,iBody.y);
 p.xz=swing(p.xz,iPlace.w);n.xz=swing(n.xz,iPlace.w);
 p=p*iLook.z+iPlace.xyz;
}`;
const PLUMAGE = `
uniform sampler2D uScales,uWing;uniform float uKind;
varying vec4 vBird;varying vec3 vLook;
float birdRough=.8,birdMetal=0.,birdRelief=.5,birdBump=0.;
float bHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float bNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bHash(i),bHash(i+vec2(1,0)),f.x),mix(bHash(i+vec2(0,1)),bHash(i+vec2(1,1)),f.x),f.y);}
vec4 plumage(vec3 view,vec3 n){
 float part=vBird.x,t=vBird.w,type=floor(vLook.x),luck=fract(vLook.x);vec2 uv=vBird.yz;
 vec3 slate=vec3(.17,.2,.262),pale=vec3(.36,.4,.455),dark=vec3(.062,.074,.104),bar=vec3(.014,.016,.022),leg=vec3(.36,.085,.075),iris=vec3(.8,.2,.02);
 float bars=1.,checks=0.,sheen=1.,patches=0.;
 if(uKind>1.5){slate=pale=vec3(.8);dark=vec3(.72);bar=vec3(.02);sheen=0.;leg=vec3(.4,.05,.03);}
 else if(uKind>.5){slate=vec3(.3,.25,.19);pale=vec3(.185,.105,.058);dark=vec3(.2,.17,.14);bar=vec3(.45,.39,.31);sheen=0.;leg=vec3(.3,.17,.12);iris=vec3(.02);}
 else if(type==1.){checks=1.;pale*=.92;}
 else if(type==2.){checks=1.;slate*=.55;pale=vec3(.09,.1,.125);dark*=.6;}
 else if(type==3.){slate=vec3(.4,.28,.235);pale=vec3(.52,.42,.35);dark=vec3(.2,.095,.066);bar=vec3(.17,.055,.035);sheen=.55;}
 else if(type==4.){patches=1.;}
 else if(type==5.){slate=pale=vec3(.78,.76,.72);dark=vec3(.7,.67,.63);bar=vec3(.6,.57,.54);sheen=.25;}
 slate*=.9+.2*luck;pale*=.88+.24*fract(luck*7.3);
 vec3 c=slate;float alpha=1.;
 if(part<.5){
  float up=cos((uv.x-.5)*6.2832),side=abs(uv.x-.5)*2.;
  float s=mix(texture2D(uScales,vec2(uv.x*3.5,-uv.y*4.4)).r,.78,smoothstep(.42,.6,t));birdBump=s;birdRelief=.13;
  c=mix(slate*1.16,mix(slate,pale,.75),smoothstep(-.1,.7,up)*(1.-smoothstep(.36,.5,t)));
  // White rump under the wing tips, dark head, and the shimmer of the neck.
  c=mix(c,vec3(.62,.64,.66),smoothstep(.12,.17,t)*(1.-smoothstep(.2,.26,t))*smoothstep(.1,.6,up)*step(uKind,.5));
  float edge=.035*(bNoise(vec2(uv.x*14.,t*30.+luck*50.))-.5);
  c=mix(c,dark,smoothstep(.62,.7,t+edge));
  float neck=smoothstep(.42,.52,t+edge)*(1.-smoothstep(.69,.75,t+edge))*sheen;
  float turn=dot(n,view)*.75+.32*up+.55*(t-.55)+.1*bNoise(uv*vec2(22.,60.));
  vec3 iri=mix(vec3(.13,.042,.125),vec3(.022,.135,.08),smoothstep(.3,.7,turn));
  iri=mix(iri,vec3(.04,.1,.14),smoothstep(.8,1.05,turn));
  c=mix(c,iri,neck*.78);birdMetal=neck*.38;birdRough=mix(.82,.46,neck);
  c*=mix(1.,.72+.36*s,mix(.8,.45,smoothstep(.55,.7,t)));
  if(uKind>.5&&uKind<1.5){
   float streak=smoothstep(.45,.7,bNoise(vec2(uv.x*46.,t*9.)))*smoothstep(.2,.6,up)*(1.-smoothstep(.5,.6,t));
   vec3 back=mix(vec3(.19,.12,.07),vec3(.035,.025,.02),streak);
   c=mix(vec3(.4,.36,.3),back,smoothstep(-.1,.35,up));
   float crown=smoothstep(.62,.68,t);
   c=mix(c,mix(vec3(.42,.38,.33),mix(vec3(.12,.055,.03),vec3(.16,.15,.14),smoothstep(.55,.85,up)),smoothstep(.0,.3,up)),crown);
   // Cocks wear a black bib; hens stay plain.
   c=mix(c,vec3(.02),step(.45,luck)*smoothstep(-.35,-.65,up)*smoothstep(.5,.58,t));
   c*=.8+.3*s;birdMetal=0.;birdRough=.86;
  }
  if(uKind>1.5){c=mix(vec3(.82),vec3(.34,.37,.42),smoothstep(.3,.6,up)*smoothstep(.2,.3,t)*(1.-smoothstep(.45,.55,t)));birdMetal=0.;birdRough=.8;}
  float white=patches*smoothstep(.52,.56,bNoise(vec2(up*2.2+luck*30.,t*7.+luck*90.)));
  c=mix(c,vec3(.72,.71,.68),white);birdMetal*=1.-white;
 }else if(part<1.5){
  vec4 w=texture2D(uWing,uv);alpha=w.a;birdBump=w.r;birdRelief=.6;
  float hand=smoothstep(.48,.6,uv.x),tips=hand*smoothstep(.25,.7,uv.y);
  c=pale;
  c=mix(c,bar*1.6,.9*w.b*checks*(1.-hand));
  c=mix(c,bar,w.g*bars*(1.-hand)*(uKind>1.5?0.:uKind>.5?.8*step(uv.y,.66):1.));
  c=mix(c,uKind>.5&&uKind<1.5?vec3(.06,.045,.035):uKind>1.5?mix(vec3(.75),vec3(.015),smoothstep(.72,.8,uv.x*.6+uv.y*.45)):bar*2.2,max(tips,hand*.6)*(type==5.?.0:1.));
  c=mix(c,slate*.55,smoothstep(.8,.86,uv.y)*(1.-hand)*(type==5.||uKind>.5?0.:.55));
  c=mix(c,vec3(.72,.71,.68),patches*step(.5,luck)*smoothstep(.5,.56,bNoise(uv*vec2(5.,3.)+luck*40.)+.35*hand));
  c*=.5+.62*w.r;
  // The lining of the wing is silver.
  if(!gl_FrontFacing)c=mix(mix(c,vec3(.72,.74,.77),.8),bar*3.,.6*tips*(uKind>1.5?1.:.5));
 }else if(part<2.5){
  float band=smoothstep(.68,.74,uv.y)*(1.-smoothstep(.93,.97,uv.y));
  float quill=abs(fract(uv.x*7.)-.5);birdBump=.5-quill*.6;birdRelief=.4;
  c=mix(slate*.92,bar*1.4,band*(type==5.||uKind>1.5?0.:1.));
  if(uKind>.5&&uKind<1.5)c=vec3(.075,.055,.04);
  c*=.76+.5*(.5-quill)*1.2;
  alpha=step(length(vec2(quill*1.5,max(0.,uv.y-.93)*13.)),1.02);
 }else if(part<3.5){
  float bare=t;
  c=mix(slate*1.1,leg*(.72+.5*bNoise(uv*vec2(6.,38.))),bare);birdRough=mix(.85,.55,bare);
 }else if(part<4.5){
  float cere=(1.-smoothstep(.32,.44,uv.y))*smoothstep(.12,.4,cos((uv.x-.5)*6.2832))*step(uKind,.5);
  c=uKind>1.5?vec3(.42,.05,.03):uKind>.5?vec3(.06,.05,.045):vec3(.045,.04,.042);
  c=mix(c,vec3(.7,.66,.62),cere);birdRough=mix(.42,.8,cere);
 }else{
  float r=uv.y;
  c=mix(vec3(.006),iris,smoothstep(.44,.5,r));c=mix(c,vec3(.36,.31,.3),smoothstep(.8,.88,r)*step(uKind,.5));
  birdRough=mix(.06,.7,smoothstep(.8,.88,r));
 }
 return vec4(c,alpha);
}`;
const PASS = "vBird=vec4(rig.x,uv,rig.w);vLook=iLook.xyz;";
function patch(material, shape, kind, lit) {
  const { scales, wing } = featherTextures();
  const uniforms = {
    uNeck: { value: new THREE.Vector4(...shape.neck) },
    uShoulder: { value: new THREE.Vector4(...shape.shoulder, shape.tilt) },
    uHip: { value: new THREE.Vector3(...shape.hip) },
    uToe: { value: shape.toe },
    uKind: { value: KIND[kind] },
    uScales: { value: scales },
    uWing: { value: wing },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const start = "vec3 birdP=position,birdN=normal;poseBird(birdP,birdN);";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + POSE + (lit ? "\nvarying vec4 vBird;varying vec3 vLook;" : ""))
      .replace("#include <beginnormal_vertex>", lit ? start + "vec3 objectNormal=birdN;" + PASS : "#include <beginnormal_vertex>")
      .replace("#include <begin_vertex>", (lit ? "" : start) + "vec3 transformed=birdP;");
    if (!lit) return;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + PLUMAGE)
      .replace(
        "#include <map_fragment>",
        `vec4 birdSkin=plumage(normalize(vViewPosition),normalize(vNormal));
 if(birdSkin.a<.5)discard;diffuseColor.rgb*=birdSkin.rgb;`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=birdRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=birdMetal;")
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);
 float det=dot(sx,r1),near=1.-smoothstep(1.5,5.,vViewPosition.z);
 vec2 h=vec2(dFdx(birdBump),dFdy(birdBump))*.0016*birdRelief*near;
 if(abs(det)>1e-12)normal=normalize(abs(det)*normal-sign(det)*(h.x*r1+h.y*r2));}`
      );
  };
  material.customProgramCacheKey = () => (lit ? "bird" : "bird-depth");
  return material;
}

const FIELDS = ["iPlace", "iBody", "iHead", "iGait", "iLook"];
// Room for so many birds of one kind. Fill `birds` with pose arrays by add(),
// after begin(); end() sends them.
export class Flock {
  constructor(scene, kind, detail, room, shadows) {
    const g = (this.geometry = birdGeometry(kind, detail));
    this.room = room;
    this.buffers = FIELDS.map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    });
    const material = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), SHAPES[kind], kind, true);
    material.userData.snow = false; // it would be shaken off at once
    const mesh = (this.mesh = new THREE.Mesh(g, material));
    if (shadows) {
      mesh.castShadow = true;
      mesh.customDepthMaterial = patch(
        new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }),
        SHAPES[kind],
        kind,
        false
      );
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    // Neither the static batcher nor the path tracer can use a posed instance.
    mesh.userData.static = mesh.userData.far = true;
    scene.add(mesh);
    this.begin();
  }
  begin() {
    this.count = 0;
  }
  add(pose) {
    if (this.count >= this.room) return;
    const o = this.count++ * 4;
    for (let f = 0; f < 5; f++) for (let k = 0; k < 4; k++) this.buffers[f].array[o + k] = pose[f * 4 + k];
  }
  end() {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const a of this.buffers) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }
}
// Names for the twenty numbers of a pose.
export const P = {
  x: 0,
  y: 1,
  z: 2,
  yaw: 3,
  pitch: 4,
  roll: 5,
  open: 6,
  flap: 7,
  bob: 8,
  neck: 9,
  head: 10,
  look: 11,
  step: 12,
  stride: 13,
  tuck: 14,
  fan: 15,
  plumage: 16,
  hand: 17,
  size: 18,
  fluff: 19,
};
export function restingPose(plumage = 0, luck = 0.5, size = 1) {
  const p = new Float32Array(20);
  p[P.plumage] = plumage + clamp(luck, 0.001, 0.98);
  p[P.size] = size;
  return p;
}
