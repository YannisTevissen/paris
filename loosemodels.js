import { Kit } from "./loosekit.js";
import { uvOf } from "./looseprint.js";

// The loose things themselves, built to true size around the same origin as
// their weights in looseforms.js: y up from the ground, front towards +z.
const { sin, cos, PI, abs, min, max, hypot, sign } = Math;
const arc = (n, from, to, at) => Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
const both = (each) => [-1, 1].forEach(each);
// Darker towards the ground, and wherever light struggles to get in.
const foot = (dark = 0.55, reach = 0.25) => (x, y) => dark + (1 - dark) * min(1, max(0, y / reach));
const inside = (k) => () => k;
const printed = (name) => {
  const [u, v, w, h] = uvOf(name);
  return (a, b) => [u + w * a, v + h * b];
};
const flip = (points) => points.map(([x, y, z]) => [-x, y, z]);

const CANE = { c: "#94703f", rough: 0.42, edge: 0 },
  WRAP = { c: "#6b4522", rough: 0.6 },
  STEEL = { c: "#a9aeb0", rough: 0.4, metal: 0.55 },
  IRON = { c: "#1c1e1f", rough: 0.48, metal: 0.25, edge: 0.9 },
  RUBBER = { c: "#17181a", rough: 0.86 },
  BLACK = { c: "#222426", rough: 0.55 },
  PAINT = { tint: 1, rough: 0.36, edge: 0.8 };

function chair(k) {
  const cane = { ...CANE, shade: (x, y) => 0.62 + 0.38 * min(1, y / 0.3) - 0.1 * (sin(y * 41 + x * 9) > 0.93) };
  // One rod makes the back legs and the hoop of the back.
  const rear = [[0.183, 0.006, -0.225], [0.174, 0.24, -0.2], [0.17, 0.45, -0.19], [0.18, 0.64, -0.212], [0.166, 0.79, -0.238], [0.1, 0.868, -0.252]];
  k.tube([...rear, [0, 0.885, -0.256], ...flip(rear).reverse()], 0.0128, cane, { steps: k.fine ? 34 : 14 });
  both((s) => {
    k.tube([[0.196 * s, 0.006, 0.2], [0.186 * s, 0.25, 0.188], [0.18 * s, 0.452, 0.176]], 0.0135, cane, { steps: k.fine ? 6 : 2 });
    // The braces that hold the legs apart, bent like a bow.
    k.tube([[0.19 * s, 0.17, 0.192], [0.186 * s, 0.33, 0.12], [0.183 * s, 0.4, 0], [0.18 * s, 0.33, -0.12], [0.178 * s, 0.17, -0.206]], 0.0085, cane, { steps: k.fine ? 12 : 4 });
    if (!k.fine) return;
    for (const [x, y, z] of [[0.18, 0.43, 0.178], [0.171, 0.43, -0.191], [0.19, 0.17, 0.193], [0.178, 0.17, -0.207], [0.18, 0.62, -0.21]])
      k.tube([[x * s, y - 0.016, z], [x * s, y + 0.016, z]], 0.0162, WRAP, { sides: 7 });
    for (const [x, z] of [[0.196, 0.2], [0.183, -0.225]]) k.tube([[x * s, 0, z], [x * s, 0.022, z]], 0.0152, RUBBER, { sides: 7 });
  });
  for (const [z, h] of [[0.19, 0.4], [-0.2, 0.38]]) k.tube([[-0.186, 0.17, z], [-0.12, h - 0.06, z], [0, h, z], [0.12, h - 0.06, z], [0.186, 0.17, z]], 0.0085, cane, { steps: k.fine ? 12 : 4 });
  // Seat: woven over the frame, dished where people sit.
  const half = (a) => 0.205 / (abs(cos(a)) ** 5 + abs(sin(a)) ** 5) ** 0.2;
  const seat = (u, v) => {
    const a = u * 2 * PI,
      r = half(a) * min(1, v * 1.12),
      roll = max(0, v - 0.86) / 0.14;
    return [cos(a) * r, 0.468 - 0.014 * (1 - v * v) - 0.03 * roll * roll, sin(a) * r * 0.98];
  };
  const n = k.fine ? 28 : 12;
  const weave = { print: "weave", tint: 1, rough: 0.5 };
  woven(k, seat, n, k.fine ? 5 : 3, weave, 0.42);
  k.skin((u, v) => { const a = -u * 2 * PI, r = half(a) * v * 0.98; return [cos(a) * r, 0.442, sin(a) * r]; }, n, 1, { c: "#4a3320", rough: 0.8, shade: inside(0.5) });
  // Back: the same weave, stretched inside the hoop and curved to the spine.
  const back = (u, v) => {
    const y = 0.545 + v * 0.325,
      w = y < 0.72 ? 0.17 : 0.17 * max(0.02, 1 - ((y - 0.72) / 0.172) ** 2.6) ** 0.5,
      x = (u - 0.5) * 2 * w;
    return [x, y, -0.196 - (y - 0.5) * 0.158 - 0.012 * (1 - (x / 0.18) ** 2)];
  };
  k.skin(back, k.fine ? 10 : 4, k.fine ? 8 : 5, { ...weave, part: [0.05, 0.05, 0.9, 0.85] }, { both: true, gap: 0.004 });
  k.tube([[-0.172, 0.545, -0.204], [0, 0.545, -0.216], [0.172, 0.545, -0.204]], 0.009, cane, { steps: k.fine ? 6 : 2 });
}
// A round skin printed flat from above.
function woven(k, at, nu, nv, look, span) {
  const size = span * 1.02;
  k.skin(at, nu, nv, look);
  const g = k.parts.at(-1),
    p = g.attributes.position,
    uv = g.attributes.uv,
    cells = printed(look.print);
  for (let i = 0; i < p.count; i++) uv.setXY(i, ...cells(0.5 + p.getX(i) / size, 0.5 - p.getZ(i) / size));
}

function table(k) {
  const seg = k.fine ? 36 : 14;
  k.turn([[0.284, 0.747], [0, 0.747]], { c: "#ffffff", rough: 0.24 }, {}, seg);
  flat(k, "marble", 0.29);
  // A spun rim, rolled under.
  k.turn([[0.284, 0.747], [0.288, 0.7495], [0.297, 0.749], [0.303, 0.744], [0.305, 0.733], [0.303, 0.721], [0.296, 0.717], [0.286, 0.719]].reverse(), { c: "#b8924e", rough: 0.32, metal: 0.9 }, {}, seg);
  k.turn([[0.286, 0.719], [0.05, 0.722]].reverse(), { c: "#2a2624", rough: 0.8, shade: inside(0.45) }, {}, seg);
  k.turn(
    [[0.052, 0.719], [0.04, 0.708], [0.024, 0.69], [0.021, 0.6], [0.0215, 0.45], [0.028, 0.43], [0.031, 0.42], [0.028, 0.41], [0.0225, 0.395], [0.024, 0.16], [0.034, 0.13], [0.052, 0.112], [0.056, 0.1], [0.05, 0.088], [0.07, 0.07], [0.12, 0.05], [0.175, 0.036], [0.203, 0.024], [0.208, 0.012], [0.205, 0]].reverse(),
    { ...IRON, shade: (x, y) => 0.55 + 0.45 * min(1, y / 0.2) },
    {},
    k.fine ? 24 : 10
  );
  // The foot is hollow, as you see once it is on its side.
  k.turn([[0, 0.045], [0.12, 0.035], [0.19, 0.012], [0.205, 0]], { ...IRON, shade: inside(0.4) }, {}, k.fine ? 24 : 10);
  // Cast leaves on the foot.
  if (k.fine) for (let i = 0; i < 6; i++) { const a = (i * PI) / 3; k.tube([[cos(a) * 0.06, 0.08, sin(a) * 0.06], [cos(a) * 0.12, 0.055, sin(a) * 0.12], [cos(a) * 0.19, 0.034, sin(a) * 0.19]], (t) => 0.004 + 0.007 * sin(t * PI), IRON, { sides: 6, steps: 5 }); }
}
// Replace the last flat disc's plain surface with a print, seen from above.
function flat(k, print, r) {
  const g = k.parts.at(-1),
    { position: p, uv, tone } = g.attributes,
    cells = printed(print);
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, ...cells(0.5 + p.getX(i) / (2 * r), 0.5 - p.getZ(i) / (2 * r)));
    tone.setW(i, 1);
  }
}

function cone(k) {
  const seg = k.fine ? 24 : 10,
    r = (y) => 0.146 - 0.186 * y,
    orange = { c: "#e2470f", rough: 0.5, shade: (x, y) => 0.7 + 0.3 * min(1, (y - 0.03) / 0.12) },
    white = { c: "#e9e7de", rough: 0.34 };
  const band = (a, b, look, out = 0) => k.turn(arc(k.fine ? 3 : 1, a, b, (y) => [r(y) + out, y]), look, {}, seg);
  k.turn([[0.176, 0.036], [0.165, 0.045], [0.152, 0.054], [r(0.07), 0.07]], orange, {}, seg);
  band(0.07, 0.27, orange);
  band(0.27, 0.41, white, 0.0012);
  band(0.41, 0.5, orange);
  band(0.5, 0.6, white, 0.0012);
  band(0.6, 0.71, orange);
  k.turn([[r(0.71), 0.71], [r(0.71) + 0.002, 0.72], [0.0085, 0.725], [0.007, 0.715], [0.006, 0.66]], { ...orange, shade: inside(0.7) }, {}, seg);
  // The base: a heavy rubber plate, corners cut, standing on its rim.
  const w = 0.19,
    c = 0.045,
    outline = [[-w + c, -w], [w - c, -w], [w, -w + c], [w, w - c], [w - c, w], [-w + c, w], [-w, w - c], [-w, -w + c]];
  k.plate(outline, 0.026, { ...RUBBER, edge: 1, shade: (x, y) => (y < 0.012 ? 0.5 : 1) }, { at: [0, 0.021, 0], turn: [PI / 2, 0, 0] }, 0.006);
  if (k.fine) for (let i = 0; i < 4; i++) { const a = (i * PI) / 2 + PI / 4; k.slab(0.05, 0.012, 0.022, 0.005, RUBBER, { at: [cos(a) * 0.185, 0.04, sin(a) * 0.185], turn: [0, -a, 0] }); }
}

function crate(k) {
  const [w, h, d] = [0.29, 0.29, 0.195],
    walls = { print: "crateLong", tint: 1, rough: 0.5, shade: (x, y) => 0.55 + 0.45 * min(1, y / 0.16) };
  const wall = (print, at, inner) => k.skin(at, 1, k.fine ? 3 : 1, { ...walls, print, shade: (x, y) => (inner ? 0.42 + 0.4 * (y / h) : 0.6 + 0.4 * min(1, y / 0.12)) });
  // Sides lean out a little so empties nest.
  const out = (v) => 0.93 + 0.055 * v;
  both((s) => {
    const x = (u) => s * (u - 0.5) * 2 * w;
    wall("crateLong", (u, v) => [x(u) * out(v), 0.012 + v * 0.268, s * d * out(v)]);
    wall("crateLong", (u, v) => [-x(u) * out(v) * 0.98, 0.012 + v * 0.268, s * (d - 0.007) * out(v)], true);
    const z = (u) => -s * (u - 0.5) * 2 * d;
    wall("crateShort", (u, v) => [s * w * out(v), 0.012 + v * 0.268, z(u) * out(v)]);
    wall("crateShort", (u, v) => [s * (w - 0.007) * out(v), 0.012 + v * 0.268, -z(u) * out(v) * 0.98], true);
  });
  k.skin((u, v) => [(u - 0.5) * 2 * w * 0.93, 0.02, -(v - 0.5) * 2 * d * 0.93], 1, 1, { ...walls, print: "crateFloor", shade: inside(0.55) });
  k.skin((u, v) => [(u - 0.5) * 2 * w * 0.93, 0.012, (v - 0.5) * 2 * d * 0.93], 1, 1, { ...walls, print: "crateFloor", shade: inside(0.3) });
  const rim = (y, r, size, look) => {
    const c = 0.03,
      a = w * size,
      b = d * size;
    const loop = [[a - c, b], [a - 0.009, b - 0.009], [a, b - c], [a, c - b], [a - 0.009, 0.009 - b], [a - c, -b], [c - a, -b], [0.009 - a, 0.009 - b], [-a, c - b], [-a, b - c], [0.009 - a, b - 0.009], [c - a, b]];
    k.tube([...loop, loop[0]].map(([x, z]) => [x, y, z]), r, look, { straight: true, sides: 4, flat: 1.3 });
  };
  const plastic = { ...PAINT, rough: 0.48 };
  rim(0.281, 0.009, 0.985, plastic);
  rim(0.012, 0.01, 0.93, { ...plastic, shade: inside(0.6) });
  if (!k.fine) return;
  rim(0.234, 0.0055, 0.985, plastic);
  both((s) => both((t) => k.tube([[s * w * 0.925, 0.012, t * d * 0.925], [s * w * 0.982, 0.28, t * d * 0.98]], 0.0095, { ...plastic, shade: foot(0.6, 0.12) }, { sides: 6 })));
  both((s) => [-0.17, 0.17].forEach((x) => k.slab(0.012, 0.25, 0.008, 0.003, { ...plastic, shade: foot(0.6, 0.12) }, { at: [x, 0.145, s * (d * 0.965 + 0.002)] })));
}

// Boxes are made one metre each way and stretched to size.
function carton(k) {
  const n = k.fine ? 6 : 2,
    t = 0.5;
  // Flat faces swell a little between crisp corners.
  const swell = (u, v) => 0.012 * sin(u * PI) * sin(v * PI);
  const face = (print, at, shade, turned) =>
    k.skin((u, v) => at((u - 0.5) * 2 * t, (v - 0.5) * 2 * t, t + swell(u, v)), n, n, { print, rough: 0.88, shade, part: turned ?? [0, 0, 1, 1] });
  const wall = (x, y) => 0.7 + 0.3 * min(1, y / 0.3);
  face("cardSide", (a, b, c) => [a, b + t, c], wall);
  face("cardSide", (a, b, c) => [-a, b + t, -c], wall);
  face("cardPlain", (a, b, c) => [c, b + t, -a], wall);
  face("cardPlain", (a, b, c) => [-c, b + t, a], wall);
  face("cardTop", (a, b, c) => [a, c + t, -b], inside(1));
  face("cardPlain", (a, b, c) => [a, -c + t, b], inside(0.4));
  // A worn edge all round, where the liner has split to pale fibre.
  const r = 0.008,
    pale = { c: "#c9a677", rough: 0.95, edge: 0 };
  if (k.fine) {
    both((s) => both((u) => k.tube([[s * t, 0, u * t], [s * t, 1, u * t]], r, pale, { sides: 4 })));
    for (const y of [0, 1]) k.tube([[-t, y, -t], [t, y, -t], [t, y, t], [-t, y, t], [-t, y, -t]], r, pale, { straight: true, sides: 4 });
  }
}

function barrier(k) {
  const zinc = { c: "#b4b8b9", rough: 0.42, metal: 0.4, shade: (x, y) => 0.6 + 0.4 * min(1, y / 0.35) },
    rust = { c: "#7a4a2c", rough: 0.85, metal: 0.2 };
  const [x, a, b, c] = [1.09, 0.2, 1.065, 0.085];
  const corner = (sx, y, dy) => arc(3, 0, PI / 2, (t) => [sx * (x - c + c * (dy > 0 ? sin(t) : cos(t))), y + dy * c * (dy > 0 ? 1 - cos(t) : 1 - sin(t)), 0]);
  const loop = [...corner(1, a, 1), ...corner(1, b, -1), ...corner(-1, b, -1).reverse(), ...corner(-1, a, 1).reverse()];
  k.tube([...loop, loop[0]], 0.0172, zinc, { straight: true, sides: k.fine ? 8 : 5 });
  const bars = 19;
  for (let i = 1; i < bars; i++) {
    const at = -x + (2 * x * i) / bars;
    k.tube([[at, a, 0], [at, b, 0]], 0.0072, zinc, { sides: k.fine ? 6 : 3 });
    if (k.fine && i % 3 === 0) k.tube([[at, a + 0.012, 0], [at, a + 0.034, 0]], 0.0086, rust, { sides: 5 });
  }
  // Feet: one bent tube each, crossing under the frame.
  both((s) => {
    const f = 0.82 * s;
    k.tube([[f, 0.014, -0.29], [f, 0.018, -0.24], [f, 0.12, -0.075], [f, 0.215, -0.02], [f, 0.215, 0.02], [f, 0.12, 0.075], [f, 0.018, 0.24], [f, 0.014, 0.29]], 0.0145, { ...zinc, shade: foot(0.5, 0.2) }, { steps: k.fine ? 18 : 7 });
    if (k.fine) k.tube([[f, 0.2, 0], [f, 0.232, 0]], 0.021, rust, { sides: 7 });
  });
  // Hook on one side, eyes on the other.
  for (const y of [0.42, 0.86]) {
    k.tube([[x, y, 0], [x + 0.045, y, 0], [x + 0.05, y - 0.05, 0]], 0.0065, zinc, { straight: true, sides: 5 });
    k.tube([[-x, y, 0], [-x - 0.03, y, 0.016], [-x - 0.044, y, 0], [-x - 0.03, y, -0.016], [-x, y, 0]], 0.0055, zinc, { straight: true, sides: 4 });
  }
  if (k.fine) k.slab(0.24, 0.11, 0.004, 0.0015, { print: "notice", tint: 1, rough: 0.4, edge: 0 }, { at: [0.36, 0.92, 0.012] });
}

function scooter(k) {
  const frame = { ...BLACK, metal: 0.3, rough: 0.42, edge: 0.9 },
    deck = [[-0.072, -0.34], [0.072, -0.34], [0.08, -0.3], [0.08, 0.24], [0.052, 0.34], [-0.052, 0.34], [-0.08, 0.24], [-0.08, -0.3]];
  k.plate(deck, 0.034, { ...PAINT, shade: inside(0.85) }, { at: [0, 0.122, 0], turn: [PI / 2, 0, 0] }, 0.012);
  k.slab(0.128, 0.004, 0.52, 0.0015, { print: "grip", tint: 1, rough: 0.94, edge: 0 }, { at: [0, 0.153, -0.03] });
  // Neck, folding joint and stem.
  k.tube([[0, 0.125, 0.28], [0, 0.155, 0.37], [0, 0.235, 0.435], [0, 0.29, 0.452]], (t) => 0.034 - 0.006 * t, PAINT, { steps: k.fine ? 10 : 4 });
  k.tube([[0, 0.25, 0.452], [0, 1.1, 0.366]], 0.0215, frame);
  k.tube([[0, 0.29, 0.448], [0, 0.36, 0.441]], 0.029, { ...STEEL, rough: 0.5 });
  both((s) => {
    k.tube([[0.026 * s, 0.33, 0.45], [0.038 * s, 0.22, 0.482], [0.038 * s, 0.112, 0.5]], 0.0115, frame, { steps: k.fine ? 6 : 2 });
    k.tube([[0, 1.112, 0.366], [0.09 * s, 1.128, 0.36], [0.225 * s, 1.122, 0.338]], 0.0125, frame, { steps: k.fine ? 6 : 2 });
    k.tube([[0.135 * s, 1.126, 0.353], [0.238 * s, 1.121, 0.336]], 0.0172, RUBBER, { sides: 8 });
    k.tube([[0.03 * s, 0.118, -0.29], [0.036 * s, 0.115, -0.46]], 0.0125, frame);
    if (!k.fine) return;
    k.tube([[0.115 * s, 1.118, 0.368], [0.15 * s, 1.11, 0.392], [0.215 * s, 1.106, 0.382]], 0.0045, STEEL, { sides: 5, steps: 6 });
    k.tube([[0.1 * s, 1.12, 0.37], [0.07 * s, 1.04, 0.43], [0.02 * s, 0.86, 0.425], [0.024 * s, 0.5, 0.45]], 0.0035, RUBBER, { sides: 4, steps: 12 });
  });
  k.slab(0.066, 0.034, 0.05, 0.012, frame, { at: [0, 1.135, 0.372], turn: [0.4, 0, 0] }, 2);
  k.ball(0.021, { c: "#dfe6e6", rough: 0.12 }, { at: [0, 1.05, 0.393], scale: [1, 1, 0.6] }, 10, 7);
  // Mudguards hug the wheels; the rear one is the brake.
  const guard = (z, from, to) => k.skin((u, v) => { const a = from + (to - from) * v, r = 0.131 - 0.012 * (2 * u - 1) ** 2; return [(0.5 - u) * 0.062, 0.115 + sin(a) * r, z + cos(a) * r]; }, k.fine ? 4 : 2, k.fine ? 8 : 4, { ...frame, edge: 0 }, { both: true, gap: 0.0015 });
  guard(0.5, 0.35, 2.7);
  guard(-0.46, 0.5, 3.1);
  k.slab(0.045, 0.024, 0.01, 0.004, { c: "#8e1410", rough: 0.25 }, { at: [0, 0.17, -0.585], turn: [-0.5, 0, 0] });
  k.tube([[0.06, 0.112, -0.05], [0.115, 0.06, -0.058], [0.15, 0.028, -0.062]], 0.008, STEEL, { steps: 4 });
  if (k.fine) k.slab(0.1, 0.036, 0.003, 0.001, { print: "plate", rough: 0.35, edge: 0 }, { at: [0, 0.72, 0.427], turn: [-0.1, 0, 0] });
}
function smallWheel(k) {
  wheel(k, 0.115, 0.024, 0.066, { ...STEEL, c: "#c4c7c6" }, 0);
}
function wheel(k, R, r, rim, look, spokes) {
  const seg = k.fine ? 30 : spokes ? 18 : 12,
    side = { turn: [0, 0, PI / 2] };
  // Tyre: a flattened tread between rounded walls, dust on its shoulders.
  const tread = arc(k.fine ? 8 : 4, -1.35, 1.35, (a) => [R - r + cos(a) * r, sin(a) * r * 0.98]);
  k.turn(tread, { ...RUBBER, shade: (x, y, z) => (hypot(y, z) > R - 0.004 ? 1.7 : 1) }, side, seg);
  const w = R - r + cos(1.35) * r;
  k.turn([[w - 0.012, -0.012], [w + 0.002, -r * 0.86], [w + 0.003, r * 0.86], [w - 0.012, 0.012]], look, side, seg);
  if (!spokes) {
    // Cast wheel: a dished disc and its hub.
    both((s) => k.turn([[0, 0.02], [0.022, 0.02], [0.03, 0.011], [w, 0.007]].map(([a, b]) => [a, b * s])[s > 0 ? "reverse" : "slice"](), look, side, seg));
    if (k.fine) for (let i = 0; i < 5; i++) { const a = (i * 2 * PI) / 5; both((s) => k.tube([[s * 0.013, cos(a) * 0.028, sin(a) * 0.028], [s * 0.011, cos(a) * w, sin(a) * w]], 0.0055, look, { sides: 5 })); }
    return;
  }
  k.turn([[0.012, -0.05], [0.02, -0.034], [0.026, -0.03], [0.018, -0.024], [0.018, 0.024], [0.026, 0.03], [0.02, 0.034], [0.012, 0.05]], look, side, k.fine ? 12 : 6);
  for (let i = 0; i < spokes; i++) {
    const a = (i * 2 * PI) / spokes,
      lead = (i % 4 < 2 ? 1 : -1) * 0.32,
      s = i % 2 ? 1 : -1;
    k.tube([[s * 0.028, cos(a + lead) * 0.024, sin(a + lead) * 0.024], [0, cos(a) * w, sin(a) * w]], 0.0013, { ...STEEL, c: "#c9cccb" }, { sides: 3 });
  }
}

function bike(k) {
  const paint = { ...PAINT, rough: 0.34 },
    [hub, crank] = [0.345, 0.3];
  // A heavy step-through frame in fat tubes.
  k.tube([[0, 0.9, 0.395], [0, 0.72, 0.36], [0, 0.44, 0.2], [0, crank, 0.03], [0, crank, -0.09]], (t) => 0.036 - 0.006 * t, paint, { steps: k.fine ? 18 : 6 });
  k.tube([[0, 0.28, -0.05], [0, 0.72, -0.18]], 0.026, paint);
  k.tube([[0, 0.7, -0.174], [0, 0.9, -0.233]], 0.0145, STEEL);
  k.tube([[0, 0.74, 0.37], [0, 0.95, 0.418]], 0.0255, paint);
  k.tube([[0, 0.93, 0.405], [0, 1.03, 0.385]], 0.014, STEEL);
  both((s) => {
    // Fork, stays, mudguard wires.
    k.tube([[0, 0.745, 0.375], [0.038 * s, 0.69, 0.4], [0.052 * s, 0.5, 0.47], [0.056 * s, hub, 0.55]], (t) => 0.015 - 0.004 * t, paint, { steps: k.fine ? 8 : 3 });
    k.tube([[0.03 * s, 0.3, -0.09], [0.052 * s, 0.32, -0.32], [0.058 * s, hub, -0.55]], 0.0115, paint, { steps: k.fine ? 6 : 2 });
    k.tube([[0.02 * s, 0.66, -0.17], [0.056 * s, hub, -0.55]], 0.009, paint);
    k.tube([[0, 1.03, 0.385], [0.1 * s, 1.05, 0.4], [0.22 * s, 1.062, 0.36], [0.31 * s, 1.05, 0.27]], 0.0115, STEEL, { steps: k.fine ? 10 : 4 });
    k.tube([[0.225 * s, 1.062, 0.357], [0.315 * s, 1.049, 0.264]], 0.0168, RUBBER, { sides: 8 });
    // Cranks and pedals, one up, one down.
    k.tube([[0.055 * s, crank, 0], [0.075 * s, crank + 0.11 * s, 0.12 * s]], 0.0085, { ...STEEL, rough: 0.35 });
    k.slab(0.09, 0.022, 0.062, 0.006, BLACK, { at: [0.125 * s, crank + 0.11 * s, 0.12 * s], turn: [0.2, 0, 0] });
    // Basket walls and rims.
    const [w, d, y, h] = [0.155, 0.115, 0.79, 0.2];
    k.skin((u, v) => [s * (w - 0.02 + 0.02 * v), y + v * h, 0.6 - s * (u - 0.5) * 2 * (d - 0.015 + 0.015 * v)], 1, 1, { print: "wire", ...STEEL, c: "#5b6062" }, { both: true });
    k.skin((u, v) => [s * (u - 0.5) * 2 * (w - 0.02 + 0.02 * v), y + v * h, 0.6 + s * (d - 0.015 + 0.015 * v)], 1, 1, { print: "wire", ...STEEL, c: "#5b6062" }, { both: true });
    if (!k.fine) return;
    k.tube([[0.18 * s, 1.056, 0.39], [0.21 * s, 1.03, 0.4], [0.285 * s, 1.015, 0.31]], 0.0045, STEEL, { sides: 5, steps: 6 });
    k.tube([[0.17 * s, 1.056, 0.4], [0.09 * s, 0.95, 0.48], [0.02 * s, 0.8, 0.42], [0.04 * s, 0.6, 0.42]], 0.0035, RUBBER, { sides: 4, steps: 12 });
    for (const z of [0.55, -0.55]) k.tube([[0.036 * s, hub, z], [0.032 * s, 0.6, z - 0.26 * sign(z) * -1]], 0.0025, STEEL, { sides: 3 });
  });
  k.skin((u, v) => [(u - 0.5) * 0.27, 0.79, 0.6 + (v - 0.5) * 0.2], 1, 1, { print: "wire", ...STEEL, c: "#5b6062" }, { both: true });
  const loop = [[-0.155, 0.99, 0.485], [0.155, 0.99, 0.485], [0.155, 0.99, 0.715], [-0.155, 0.99, 0.715]];
  k.tube([...loop, loop[0]], 0.0065, STEEL, { straight: true, sides: 5 });
  k.tube([[0, 0.83, 0.42], [0, 0.785, 0.5], [0, 0.785, 0.7]], 0.009, STEEL, { straight: true });
  // Saddle: broad behind, narrow in front, sat on for years.
  k.skin((u, v) => {
      const a = u * 2 * PI,
        z = -0.37 + 0.27 * v,
        w = 0.068 * (1 - min(1, v * 1.5) ** 2) + 0.024,
        e = v < 0.04 || v > 0.96 ? 0.3 : 1;
      return [cos(a) * w * e, 0.93 + sin(a) * e * (sin(a) < 0 ? 0.034 : 0.026) * (1.15 - 0.4 * v) + 0.012 * (2 * v - 1) ** 2, z];
    }, k.fine ? 14 : 6, k.fine ? 10 : 4, { c: "#1d1b1a", rough: 0.5 });
  // Guards over both wheels, chain case, lamp and reflector.
  const guard = (z, from, to) => k.skin((u, v) => { const a = from + (to - from) * v, r = 0.367 - 0.014 * (2 * u - 1) ** 2; return [(0.5 - u) * 0.066, hub + sin(a) * r, z + cos(a) * r]; }, k.fine ? 4 : 2, k.fine ? 14 : 6, { ...paint, edge: 0 }, { both: true, gap: 0.0015 });
  guard(0.55, 0.55, 2.5);
  guard(-0.55, 0.35, 3.25);
  k.plate([[-0.56, -0.045], [0.02, -0.095], [0.085, -0.04], [0.085, 0.04], [0.02, 0.095], [-0.56, 0.045]], 0.012, { ...BLACK, rough: 0.4 }, { at: [0.068, 0.315, 0], turn: [0, -PI / 2, 0] });
  k.tube([[0, 0.78, 0.44], [0, 0.78, 0.49]], (t) => 0.021 + 0.008 * t, BLACK);
  k.ball(0.026, { c: "#e6ebe8", rough: 0.12 }, { at: [0, 0.78, 0.488], scale: [1, 1, 0.5] }, 10, 7);
  k.slab(0.05, 0.03, 0.014, 0.005, { c: "#8e1410", rough: 0.22 }, { at: [0, 0.6, -0.832], turn: [-0.35, 0, 0] });
  k.tube([[0.05, 0.3, -0.12], [0.12, 0.14, -0.13], [0.17, 0.032, -0.12]], 0.009, STEEL, { steps: 4 });
  both((s) => k.skin((u, v) => [s * 0.0335, 0.36 + v * 0.05 + (u - 0.5) * 0.12, 0.14 + s * -(u - 0.5) * -0.11 * s], 1, 1, { print: "plate", rough: 0.35 }, { gap: 0.004 }));
}
function bigWheel(k) {
  wheel(k, 0.345, 0.024, 0.3, { ...STEEL, c: "#bfc3c2" }, k.fine ? 28 : 8);
}

// Two-wheeled refuse bin; its lid is a part of its own.
function bin(k) {
  const shell = { ...PAINT, rough: 0.5, edge: 0.3, shade: (x, y) => 0.62 + 0.38 * min(1, y / 0.35) };
  // Square with soft corners, narrower at the foot.
  const ring = (y, size, dz = 0) => (u) => { const a = u * 2 * PI, q = 7, r = 1 / (abs(cos(a)) ** q + abs(sin(a)) ** q) ** (1 / q); return [cos(a) * r * 0.225 * size, y, sin(a) * r * 0.25 * size + dz]; };
  const wall = (rows, look) => k.skin((u, v) => { const t = v * (rows.length - 1), i = min(rows.length - 2, Math.floor(t)), f = t - i, a = ring(...rows[i])(1 - u), b = ring(...rows[i + 1])(1 - u); return a.map((p, n) => p + (b[n] - p) * f); }, k.fine ? 32 : 16, rows.length - 1, look);
  wall([[0.045, 0.76], [0.06, 0.79], [0.3, 0.86], [0.56, 0.92], [0.84, 0.985], [0.86, 0.985]], shell);
  wall([[0.86, 0.985], [0.862, 1.05], [0.885, 1.06], [0.905, 1.05], [0.908, 0.99]], { ...shell, edge: 1.1, shade: inside(1) });
  wall([[0.908, 0.99], [0.905, 0.95], [0.6, 0.88], [0.36, 0.82]], { ...shell, shade: (x, y) => 0.1 + 0.5 * max(0, (y - 0.4) / 0.5) });
  k.skin((u, v) => ring(0.4, 0.84 * v)(u), 12, 1, { c: "#16181a", rough: 0.9, shade: inside(0.4) });
  k.skin((u, v) => ring(0.045, 0.76 * v)(1 - u), k.fine ? 32 : 16, 1, { ...shell, shade: inside(0.55) });
  // Ribs down the front, a plate for the city's notice, grip and axle behind.
  for (const x of k.fine ? [-0.12, 0, 0.12] : []) k.tube([[x, 0.07, 0.206], [x, 0.3, 0.219], [x, 0.56, 0.234], [x, 0.82, 0.249]], 0.0095, { ...shell, edge: 0 }, { sides: 6 });
  k.slab(0.2, 0.14, 0.006, 0.002, { print: "notice", tint: 1, rough: 0.4, edge: 0 }, { at: [0, 0.62, 0.2475], turn: [-0.058, 0, 0] });
  both((s) => {
    k.slab(0.03, 0.05, 0.085, 0.01, shell, { at: [0.17 * s, 0.885, -0.29] });
    k.slab(0.036, 0.1, 0.09, 0.012, shell, { at: [0.178 * s, 0.115, -0.185] });
    k.turn([[0.03, -0.02], [0.084, -0.02], [0.097, -0.012], [0.1, 0], [0.097, 0.012], [0.084, 0.02], [0.03, 0.02]], RUBBER, { at: [0.215 * s, 0.1, -0.2], turn: [0, 0, PI / 2] }, k.fine ? 20 : 10);
    k.turn([[0, 0.024], [0.04, 0.022], [0.07, 0.012], [0.082, 0.014]].reverse(), { ...BLACK, c: "#3a3d3e" }, { at: [0.215 * s, 0.1, -0.2], turn: [0, 0, (-PI / 2) * s] }, k.fine ? 16 : 8);
    k.slab(0.05, 0.05, 0.05, 0.012, { ...shell, shade: inside(0.5) }, { at: [0.135 * s, 0.026, 0.155] });
  });
  k.tube([[-0.2, 0.1, -0.2], [0.2, 0.1, -0.2]], 0.011, STEEL);
  k.tube([[-0.175, 0.905, -0.325], [0.175, 0.905, -0.325]], 0.0145, shell);
}
// Origin on the hinge, so it can swing.
function lid(k) {
  const shell = { ...PAINT, rough: 0.46, edge: 0.4 },
    n = k.fine ? 12 : 6;
  const top = (u, v) => {
    const x = (u - 0.5) * 2,
      z = v * 2 - 1,
      q = 9,
      r = 1 / max(1, (abs(x) ** q + abs(z) ** q) ** (1 / q));
    const edge = max(abs(x), abs(z));
    return [x * r * 0.247, 0.022 + 0.034 * (1 - edge ** 4) + 0.006 * (z < 0.2 && abs(x) < 0.55 ? 1 : 0) - 0.034 * max(0, edge - 0.93) * 12, 0.28 - z * r * 0.285];
  };
  k.skin(top, n, n, shell);
  k.skin((u, v) => { const [x, y, z] = top(1 - u, v); return [x * 0.985, y - 0.008, 0.28 + (z - 0.28) * 0.985]; }, n, n, { ...shell, shade: inside(0.4) });
  both((s) => k.tube([[0.15 * s, 0, -0.022], [0.15 * s, 0.024, 0.02]], 0.012, shell));
  k.slab(0.16, 0.016, 0.04, 0.006, shell, { at: [0, 0.012, 0.57] });
}

function menu(k) {
  const wood = { c: "#6d4526", rough: 0.55, edge: 1, shade: foot(0.55, 0.2) };
  both((s) => {
    const lean = 0.225,
      face = (x, y, out = 0) => [x * s, y * cos(lean) + 0.012, s * ((1 - y) * sin(lean) + out)];
    const beam = (a, b, r) => k.tube([face(...a, 0.011), face(...b, 0.011)], r, wood, { sides: k.fine ? 6 : 4 });
    both((t) => beam([0.282 * t, 0], [0.282 * t, 0.99], 0.0185));
    beam([-0.282, 0.93], [0.282, 0.93], 0.0215);
    beam([-0.282, 0.165], [0.282, 0.165], 0.0185);
    const board = (u, v) => face((u - 0.5) * 0.55, 0.17 + 0.755 * v, 0.014);
    k.skin(board, 1, 2, { print: s > 0 ? "chalkA" : "chalkB", rough: 0.92 });
    k.skin((u, v) => { const p = board(1 - u, v); return [p[0], p[1], p[2] - 0.014 * s]; }, 1, 1, { c: "#2a1c12", rough: 0.9, shade: inside(0.4) });
    k.tube([[0.2 * s, 0.965, -0.02], [0.2 * s, 0.965, 0.02]], 0.02, STEEL, { sides: 8 });
  });
  // A curved head, and the chain that stops it doing the splits.
  k.tube(arc(k.fine ? 10 : 5, -1, 1, (t) => [0.285 * t, 0.985 + 0.05 * cos((t * PI) / 2), 0]), 0.02, { ...wood, shade: inside(1) }, { straight: true });
  if (k.fine) k.tube([[0.27, 0.42, 0.13], [0.27, 0.36, 0], [0.27, 0.42, -0.13]], 0.0035, STEEL, { sides: 4, steps: 8 });
}

function olive(k) {
  const clay = { tint: 1, rough: 0.82, edge: 0.6, shade: (x, y) => 0.66 + 0.34 * min(1, y / 0.16) },
    seg = k.fine ? 28 : 12;
  k.turn([[0, 0.004], [0.14, 0], [0.15, 0.006], [0.156, 0.03], [0.176, 0.13], [0.194, 0.24], [0.2, 0.3], [0.202, 0.318], [0.219, 0.326], [0.225, 0.338], [0.226, 0.386], [0.222, 0.4], [0.212, 0.405], [0.201, 0.4], [0.196, 0.385], [0.19, 0.34]], clay, {}, seg);
  if (k.fine) k.turn([[0.185, 0.2], [0.191, 0.204], [0.194, 0.212], [0.191, 0.22]], clay, {}, seg);
  k.skin((u, v) => { const a = u * 2 * PI, r = 0.196 * v; return [cos(a) * r, 0.366 + 0.022 * (1 - v) + 0.006 * sin(a * 3 + v * 5), sin(a) * r]; }, k.fine ? 18 : 8, 2, { c: "#4a3526", rough: 0.95, shade: (x, y, z) => 0.95 - 0.5 * (hypot(x, z) / 0.2) ** 3 });
  // Two old stems that wind round each other.
  const bark = { print: "bark", rough: 0.9, shade: (x, y) => 0.6 + 0.4 * min(1, (y - 0.36) / 0.2) };
  const stem = (a, r) => arc(5, 0, 1, (t) => [cos(a + t * 3.4) * (0.022 + 0.03 * t * t), 0.36 + t * 0.78, sin(a + t * 3.4) * (0.022 + 0.05 * t * t)]);
  k.tube(stem(0), (t) => 0.024 - 0.011 * t, bark, { sides: k.fine ? 8 : 5, steps: k.fine ? 12 : 5 });
  k.tube(stem(2.7), (t) => 0.018 - 0.009 * t, bark, { sides: k.fine ? 7 : 4, steps: k.fine ? 12 : 5 });
  // A clipped head of leaf sprays, thicker outside than in.
  const n = k.fine ? 78 : 38,
    size = k.fine ? 0.155 : 0.225;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n,
      a = i * 2.39996,
      f = hypot(y, 0) > 1 ? 0 : (1 - y * y) ** 0.5,
      out = [cos(a) * f, y, sin(a) * f],
      lump = 0.03 * sin(a * 2 + y * 3) + 0.024 * sin(a * 5 - y * 7),
      // Now and then a shoot the shears have missed.
      r = 0.245 + lump + 0.03 * sin(i * 7.3) + (i % 13 === 4 ? 0.07 : 0);
    sprig(k, [out[0] * r, 1.36 + out[1] * r * 0.98, out[2] * r], out, size * (0.85 + 0.3 * abs(sin(i * 3.1))), i * 1.7);
  }
}
// One bent card of leaves, lit as if it were part of a round bush.
function sprig(k, at, out, size, spin) {
  const up = abs(out[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0],
    s = unit(cross(up, out)),
    t = cross(out, s),
    c = cos(spin),
    d = sin(spin);
  const place = (u, v) => {
    const a = (u - 0.5) * 2 * size,
      b = (v - 0.5) * 2 * size,
      p = a * c - b * d,
      q = a * d + b * c,
      drop = -0.55 * ((a * a + b * b) / size) + 0.35 * b;
    return at.map((o, i) => o + s[i] * p + t[i] * q + out[i] * drop);
  };
  const shade = (x, y, z) => 0.42 + 0.75 * min(1, max(0, hypot(x, y - 1.36, z) / 0.32 - 0.25)) * (0.8 + 0.2 * out[1]);
  k.skin(place, k.fine ? 2 : 1, k.fine ? 2 : 1, { print: "olive", rough: 0.62, shade }, { both: true });
  for (const g of k.parts.slice(-2)) for (let i = 0; i < g.attributes.normal.count; i++) {
    const p = g.attributes.position,
      m = unit([p.getX(i) + out[0] * 0.2, p.getY(i) - 1.3 + out[1] * 0.2, p.getZ(i) + out[2] * 0.2]);
    g.attributes.normal.setXYZ(i, ...m);
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); };

const football = (k) => k.ball(0.11, { print: "football", rough: 0.42 }, { at: [0, 0.11, 0] }, k.fine ? 24 : 12, k.fine ? 16 : 8);
const beachball = (k) => {
  k.ball(0.2, { print: "beachball", rough: 0.24 }, { at: [0, 0.2, 0], turn: [0.5, 0, 0.3] }, k.fine ? 28 : 14, k.fine ? 18 : 9);
  k.tube([[0.06, 0.375, 0.086], [0.063, 0.392, 0.092]], 0.008, { c: "#e8e4da", rough: 0.4 });
};

function papers(k) {
  // Bundles never sit square on each other.
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = 0.09 * sin(i * 2.3 + 0.6),
      at = [0.008 * sin(i * 4.1), 0.021 + i * 0.0415, 0.007 * cos(i * 3.3)],
      h = 0.021,
      [w, d] = [0.187, 0.137];
    const turned = ([x, y, z]) => [x * cos(a) + z * sin(a) + at[0], y + at[1], z * cos(a) - x * sin(a) + at[2]];
    const sag = (x) => -0.004 * (x / w) ** 4;
    if (i === n - 1) k.skin((u, v) => { const x = (u - 0.5) * 2 * w; return turned([x, h + sag(x), (0.5 - v) * 2 * d]); }, k.fine ? 6 : 2, 2, { print: "page", part: [0, 0.5, 1, 1], rough: 0.9 });
    if (!i) k.skin((u, v) => { const x = (0.5 - u) * 2 * w; return turned([x, 0.001 - h, (0.5 - v) * 2 * d]); }, 1, 1, { print: "inside", rough: 0.9 });
    both((s) => {
      k.skin((u, v) => { const x = s * (u - 0.5) * 2 * w; return turned([x * (1 + 0.012 * sin(v * PI)), (v - 0.5) * 2 * h + sag(x) * v, s * d * (1 + 0.02 * sin(v * PI))]); }, k.fine ? 6 : 2, k.fine ? 2 : 1, { print: "pile", rough: 0.92, shade: (x, y) => 0.66 + 0.34 * min(1, y / 0.08) });
      k.skin((u, v) => turned([s * w * (1 + 0.012 * sin(v * PI)), (v - 0.5) * 2 * h - 0.004 * v, -s * (u - 0.5) * 2 * d]), 2, k.fine ? 2 : 1, { print: "pile", rough: 0.92, shade: (x, y) => 0.66 + 0.34 * min(1, y / 0.08) });
    });
  }
  const string = { c: "#d8c9a4", rough: 0.9 };
  k.tube([[-0.2, 0.006, 0.02], [-0.198, 0.17, 0.02], [0, 0.17, 0.018], [0.198, 0.17, 0.016], [0.2, 0.006, 0.016]], 0.0022, string, { straight: true, sides: 4 });
  k.tube([[0.03, 0.006, -0.148], [0.03, 0.17, -0.147], [0.03, 0.17, 0.147], [0.03, 0.006, 0.148]], 0.0022, string, { straight: true, sides: 4 });
}
// A loose double page, a quarter of it curled.
function sheet(k) {
  const at = (u, v) => [(u - 0.5) * 0.36, 0.006 + 0.035 * ((u - 0.5) * 2) ** 2 * (0.4 + v) + 0.012 * sin(v * 5), (0.5 - v) * 0.27];
  k.skin(at, k.fine ? 6 : 2, k.fine ? 4 : 1, { print: "page", rough: 0.9 });
  k.skin((u, v) => { const p = at(1 - u, v); return [p[0], p[1] - 0.001, p[2]]; }, k.fine ? 6 : 2, k.fine ? 4 : 1, { print: "inside", rough: 0.9 });
}

function bottle(k) {
  const glass = { c: "#16291a", rough: 0.07, shade: (x, y) => 0.8 + 0.5 * min(1, y / 0.2) },
    seg = k.fine ? 18 : 8;
  k.turn([[0, 0.006], [0.028, 0.002], [0.035, 0.004], [0.037, 0.012], [0.0372, 0.185], [0.034, 0.203], [0.024, 0.222], [0.0165, 0.238], [0.0145, 0.262], [0.0142, 0.283]], glass, {}, seg);
  k.turn([[0.0142, 0.255], [0.0152, 0.256], [0.0155, 0.284], [0.0158, 0.298], [0.013, 0.3], [0.004, 0.299]], { tint: 1, rough: 0.35, metal: 0.5 }, {}, seg);
  k.skin((u, v) => { const a = (0.5 - u) * 4.6; return [sin(-a) * 0.0388, 0.055 + v * 0.085, cos(a) * 0.0388]; }, k.fine ? 14 : 6, 1, { print: "label", tint: 1, rough: 0.8 });
}
function can(k) {
  const metal = { ...STEEL, c: "#c9cccd", rough: 0.28 },
    seg = k.fine ? 18 : 8;
  k.turn([[0, 0.006], [0.02, 0.006], [0.024, 0.001], [0.026, 0.003], [0.0325, 0.012]], metal, {}, seg);
  k.skin((u, v) => { const a = u * 2 * PI; return [sin(a) * 0.033, 0.012 + v * 0.09, cos(a) * 0.033]; }, seg, 1, { print: "tin", tint: 1, rough: 0.3, metal: 0.35 });
  k.turn([[0.033, 0.102], [0.0275, 0.112], [0.0285, 0.115], [0.0265, 0.115], [0.0255, 0.111], [0, 0.111]], metal, {}, seg);
  if (k.fine) k.slab(0.012, 0.0015, 0.022, 0.0006, metal, { at: [0, 0.113, 0.006] });
}

function parasol(k) {
  const cloth = { print: "canopy", tint: 1, rough: 0.86 },
    ribs = 8,
    [R, top, hem] = [1.22, 2.48, 2.12];
  // Cloth sags between the ribs, then drops as a scalloped valance.
  const gore = (i) => (u, v) => {
    const a = ((i + u) / ribs) * 2 * PI,
      t = min(1, v / 0.86),
      belly = sin(u * PI),
      r = t * R * (cos(PI / ribs) / cos((u - 0.5) * (2 * PI / ribs))) ** 0.6,
      y = top - (top - hem) * t ** 1.12 - 0.045 * belly * t * (1.3 - t),
      drop = max(0, (v - 0.86) / 0.14);
    return [cos(a) * (r + 0.012 * drop), y - drop * (0.13 + 0.035 * belly), sin(a) * (r + 0.012 * drop)];
  };
  for (let i = 0; i < ribs; i++) {
    const at = gore(i);
    const print = { ...cloth, part: [0, 1, 1, 0] };
    k.skin((u, v) => at(1 - u, v), k.fine ? 5 : 2, k.fine ? 8 : 4, print);
    // Light comes through from above, so the underside glows rather than goes dark.
    k.skin((u, v) => { const p = at(u, v); return [p[0], p[1] - 0.006, p[2]]; }, k.fine ? 5 : 2, k.fine ? 8 : 4, { ...print, shade: inside(1.35) });
    if (!k.fine) continue;
    const a = (i / ribs) * 2 * PI,
      out = (r, y) => [cos(a) * r, y, sin(a) * r];
    k.tube([out(0.03, top - 0.03), out(0.6, top - 0.2), out(R, hem - 0.012)], 0.0065, STEEL, { sides: 4, steps: 4 });
    k.tube([out(0.03, 1.9), out(0.6, 2.27)], 0.0055, STEEL, { sides: 4 });
  }
  const pole = { c: "#8a5c33", rough: 0.4, shade: foot(0.6, 0.3) };
  k.tube([[0, 0.05, 0], [0, 2.5, 0]], 0.0225, pole, { sides: k.fine ? 12 : 6 });
  k.turn([[0.024, 2.49], [0.036, 2.5], [0.03, 2.53], [0.012, 2.565], [0, 2.57]], { c: "#c69a4e", rough: 0.3, metal: 0.8 });
  k.tube([[0, 1.87, 0], [0, 1.95, 0]], 0.036, BLACK);
  k.tube([[0, 0.05, 0], [0, 0.34, 0]], 0.031, IRON, { sides: 10 });
  // Concrete foot, chipped at the corners.
  k.slab(0.5, 0.07, 0.5, 0.02, { c: "#8d8a83", rough: 0.92, edge: 0.4, shade: foot(0.55, 0.06) }, { at: [0, 0.035, 0] }, 2);
  if (k.fine) k.tube([[0.03, 0.22, 0], [0.065, 0.22, 0]], 0.008, BLACK, { sides: 6 });
}

function weight(k) {
  k.turn([[0, 0], [0.058, 0.001], [0.065, 0.01], [0.062, 0.05], [0.052, 0.085], [0.03, 0.098], [0.012, 0.1]], { tint: 1, rough: 0.35, metal: 0.4, edge: 0.4 });
  k.tube(arc(8, 0, 2 * PI, (a) => [cos(a) * 0.017, 0.114 + sin(a) * 0.017, 0]), 0.0032, STEEL, { straight: true, sides: 5 });
}
// Origin at the knot. Slightly pear-shaped, as rubber is.
function balloon(k) {
  const r = (t) => 0.152 * sin(PI * t ** 1.22) ** 0.74;
  k.turn([[0, 0.0], [0.012, -0.012], [0.004, 0.004], ...arc(k.fine ? 14 : 7, 0.03, 1, (t) => [r(t), 0.008 + 0.37 * (0.5 - 0.5 * cos(t * PI)) * 1])], { tint: 1, rough: 0.16, shade: (x, y) => 0.85 + 0.3 * (y / 0.37) }, {}, k.fine ? 22 : 12);
}
// One metre of string, hanging slightly.
const string = (k) => k.tube(arc(6, 0, 1, (t) => [0.05 * sin(t * PI), t, 0.015 * sin(t * 2 * PI)]), 0.0021, { c: "#ded9cc", rough: 0.8 }, { straight: true, sides: 3 });

// The souvenir everyone sells: legs in open lattice, three floors, a mast.
function tower(k) {
  const metal = { tint: 1, rough: 0.34, metal: 0.75, edge: 0.6 },
    half = (y) => 0.036 * max(0.03, 1 - y / 0.186) ** 1.75 + 0.0022;
  const leg = (y) => 0.0115 * (1 - y / 0.075) + 0.004;
  k.slab(0.08, 0.005, 0.08, 0.0018, metal, { at: [0, 0.0025, 0] });
  both((s) => both((t) => {
    const n = k.fine ? 4 : 2;
    for (const face of [0, 1]) for (const e of [0, 1]) {
      const at = (u, v) => { const y = 0.004 + v * 0.054, o = half(y), w = leg(y), a = o - w * u, b = o - w * e; return face ? [s * b, y, t * a] : [s * a, y, t * b]; };
      k.skin(at, 1, n, { ...metal, print: "lattice", shade: inside(e ? 0.5 : 1) }, { both: true });
    }
  }));
  // Arches between the legs, then the shaft.
  for (let i = 0; i < 4; i++) {
    const c = cos((i * PI) / 2), s = sin((i * PI) / 2);
    const spin = ([x, y, z]) => [x * c + z * s, y, z * c - x * s];
    k.tube(arc(k.fine ? 8 : 4, 0, PI, (a) => spin([cos(a) * 0.019, 0.014 + sin(a) * 0.024, 0.0285])), 0.0011, metal, { straight: true, sides: 4 });
    k.skin((u, v) => { const y = 0.064 + v * 0.102, o = half(y); return spin([(u - 0.5) * 2 * o, y, o]); }, 1, k.fine ? 6 : 3, { ...metal, print: "lattice" });
  }
  for (const [y, w, h] of [[0.0605, 0.05, 0.006], [0.0985, 0.026, 0.0045], [0.1665, 0.0112, 0.0042]]) k.slab(w, h, w, 0.0012, metal, { at: [0, y, 0] });
  k.turn([[0.004, 0.168], [0.0042, 0.173], [0.0022, 0.178], [0.0012, 0.181], [0.0009, 0.204], [0, 0.205]], metal, {}, 6);
}

// Spilt soil: a low heap with a ragged edge and a few clods.
function soil(k) {
  const at = (u, v) => { const x = (u - 0.5) * 2, z = (0.5 - v) * 2, r = hypot(x, z); return [x * 0.42, 0.004 + 0.045 * max(0, 1 - r * 1.5) + 0.008 * max(0, 1 - r) * sin(x * 21 + z * 9), z * 0.36]; };
  k.skin(at, k.fine ? 12 : 4, k.fine ? 12 : 4, { print: "soil", rough: 0.97 });
  if (k.fine) for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.1 + 0.026 * i; k.ball(0.008 + 0.009 * abs(sin(i * 5.1)), { c: "#4a3526", rough: 0.97 }, { at: [cos(a) * r, 0.007, sin(a) * r], scale: [1.2, 0.8, 1] }, 5, 4); }
}
// The seller's mat and its postcards. It stays where it is.
function mat(k) {
  k.skin((u, v) => [(u - 0.5) * 1.5, 0.008 + 0.006 * sin(u * 9 + v * 4) * (abs(u - 0.5) > 0.42 || abs(v - 0.5) > 0.42 ? 1 : 0.15), (0.5 - v) * 1.05], k.fine ? 12 : 3, k.fine ? 8 : 3, { print: "mat", rough: 0.95 });
  for (let i = 0; i < 4; i++) k.skin((u, v) => { const a = 0.1 * sin(i * 3); const x = (u - 0.5) * 0.15, z = (0.5 - v) * 0.105; return [-0.54 + 0.17 * i + x * cos(a) + z * sin(a), 0.017 + 0.001 * i, 0.38 + z * cos(a) - x * sin(a)]; }, 1, 1, { print: "cards", part: [i / 4, 0.25 * (i % 4), (i + 1) / 4, 0.25 * (i % 4) + 0.25], rough: 0.35 });
}

export const MODELS = { chair, table, cone, crate, carton, barrier, scooter, smallWheel, bike, bigWheel, bin, lid, menu, olive, football, beachball, papers, sheet, bottle, can, parasol, weight, balloon, string, tower, soil, mat };
export function sculpt(name, fine) {
  const kit = new Kit(fine);
  MODELS[name](kit);
  return kit.build();
}
