import { KIND } from "./masonry.js";
import { gardenY, groundHeight, steps } from "./terrain.js";
import { STAIR_BLOCKS, STEP_LIGHTS } from "./court-plan.js";
import { ROOM } from "./glass.js";

// The two great flights down to the gardens, as solid stone. terrain.js says where each
// step is; here it gets a worn nosing and a riser, and the whole flight is closed on both
// sides by a thick cheek wall under a raking coping. Written into the town's kits, so the
// carving is only there close by and costs no draw call of its own.
const STONE = "#d8cbb1",
  STEP = "#c2b59d",
  TRIM = "#e6dac2";
const TOP = -20.6,
  LANDING = -35.35,
  BREAK = -36.5,
  FOOT = -50;
const { abs, max, min, round, hypot, ceil } = Math;
const hash = (n) => {
  const h = Math.sin(n * 12.9898) * 43758.5453;
  return h - Math.floor(h);
};
// The line that touches every nosing.
export const nosing = (z) => (z > TOP ? -1.25 : z > LANDING ? max(-6.9, -1.25 + (z - TOP) * 0.383051) : z > BREAK ? -6.9 : max(gardenY, -6.9 + (z - BREAK) * 0.451852));
export const CHEEK = { rise: 0.42, w: 0.9, x: [35.35, 71.75] };

const tenthsOf = (v) => round(max(-1, min(1, v / 10)) * 32767);
// How far below its coping each corner of the last quad is: the rain streaks start there.
function lee(m, depths) {
  depths.forEach((d, i) => (m.data.bay[(m.count - 4 + i) * 4 + 1] = tenthsOf(d)));
}
// One face of a wall along z whose top follows a line; nx is the side it looks to.
function raked(m, x, nx, z0, z1, top, foot, damp) {
  const n = ceil((z1 - z0) / 1.4),
    at = (i) => z0 + ((z1 - z0) * i) / n;
  for (let i = 0; i < n; i++) {
    const [l, r] = nx > 0 ? [at(i + 1), at(i)] : [at(i), at(i + 1)],
      [tl, tr, fl, fr] = [top(l), top(r), foot(l), foot(r)],
      kl = min(tl, fl + 0.8),
      kr = min(tr, fr + 0.8);
    // The foot stands in its own shade.
    for (const [a, b, c, d, ...ao] of [[fl, fr, kr, kl, 0.55, 0.55, 1, 1], [kl, kr, tr, tl, 1]]) {
      if (c - b < 0.01 && d - a < 0.01) continue;
      m.under(-99, 0, 0.09, -damp).shade(...ao);
      m.put([[x, a, l], [x, b, r], [x, c, r], [x, d, l]], [nx, 0, 0], [[a, l], [b, r], [c, r], [d, l]].map(([y, z]) => [-nx * z, y - gardenY]));
      lee(m, [tl - a, tr - b, tr - c, tl - d]);
    }
  }
  m.open().shade();
}
// Coping stones along such a line, each with softened arrises and its own small settlement.
function coping(m, x, w, z0, z1, top, plain) {
  const e = 0.07,
    t = 0.21,
    section = plain
      ? [[-e, -t], [-e, 0], [w + e, 0], [w + e, -t]]
      : [[0, -t], [-e, -t], [-e, -0.055], [-0.045, -0.018], [0.02, 0], [w / 2, 0.014], [w - 0.02, 0], [w + 0.045, -0.018], [w + e, -0.055], [w + e, -t], [w, -t]],
    n = plain ? 1 : round((z1 - z0) / 1.32);
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n,
      b = z0 + ((z1 - z0) * (i + 1)) / n,
      up = plain ? 0 : 0.012 * (hash(i + x) - 0.5),
      slope = (top(b) - top(a)) / (b - a),
      rings = plain ? [[a, 0], [b, 0]] : [[a, 0.014], [a + 0.014, 0], [b - 0.014, 0], [b, 0.014]];
    m.use(KIND.trim, TRIM, hash(i * 3.7 + z0)).tint(0.94 + 0.12 * hash(i * 7.1 + x));
    for (let k = 0; k < rings.length - 1; k++)
      for (let j = 0; j < section.length - 1; j++) {
        const [px, py] = section[j],
          [qx, qy] = section[j + 1],
          l = hypot(qx - px, qy - py),
          [far, sunk] = rings[k],
          [near, low] = rings[k + 1],
          at = (u, v, z, drop) => [x + u, top(z) + v + up - (v > -t + 0.01 ? drop : 0), z],
          ny = (qx - px) / l,
          s = 1 / hypot((qy - py) / l, ny, ny * slope),
          // Kept inside one period of the shader's own joints: these stones have real ones.
          u = (z) => (i + 0.06 + (0.88 * (z - a)) / (b - a) - m.state.color[3] / 85) * 1.27;
        m.put(
          [at(px, py, near, low), at(qx, qy, near, low), at(qx, qy, far, sunk), at(px, py, far, sunk)],
          [(-(qy - py) / l) * s, ny * s, -ny * slope * s],
          [[u(near), 3 + px + py], [u(near), 3 + qx + qy], [u(far), 3 + qx + qy], [u(far), 3 + px + py]]
        );
      }
  }
}
// A squared block to end a wall on: plinth, die with a sunk panel, and a weathered cap.
export function block(town, x, z, w, d, base, h) {
  for (const [kind, kit] of Object.entries(town.at(x, z)))
    for (const [tx, tz, L, out] of [[1, 0, w, d], [0, 1, d, w], [-1, 0, w, d], [0, -1, d, w]]) {
      const m = kit.stone.at(x - (tx * L) / 2 - (tz * out) / 2, base, z - (tz * L) / 2 + (tx * out) / 2, tx, tz);
      m.use(KIND.trim, TRIM, abs(x * 0.31 + z * 0.17) % 1).under(L / 2, h - 0.17, 0.1, -0.7);
      m.shade(0.55, 0.55, 1, 1).front(0, L, -0.6, h - 0.16, 0);
      m.open().shade();
      if (kind === "far") {
        m.moulding([[0, 0], [0.1, 0.02], [0.1, 0.17], [-min(w, d) / 2, 0.2]], h - 0.17, 0, L, 1, 1);
        continue;
      }
      m.moulding([[0.09, -0.6], [0.09, 0.16], [0.07, 0.2], [0.012, 0.23], [0, 0.23]], 0, 0, L, 1, 1);
      m.moulding([[0, 0], [0.03, 0.005], [0.05, 0.035], [0.1, 0.045], [0.115, 0.07], [0.115, 0.15], [0.1, 0.17], [0.05, 0.185], [-min(w, d) / 2, 0.215]], h - 0.17, 0, L, 1, 1);
    }
}

// Feet have rounded the edge, more where the stairs are busiest.
const LINES = [38.4, 46, 54.5, 62, 69.4];
const wear = (x, i) => LINES.reduce((a, c, k) => a + (0.45 + 0.55 * hash(k + 3)) * Math.exp(-(((abs(x) - c - 1.4 * hash(k * 7 + (i >> 3))) / 1.7) ** 2)), 0) + 0.18 * hash(i * 1.7 + round(x * 3));
// How deep the tread is whose front edge is step i, or 0 where a paved landing lies there.
export const treadRun = (i) => {
  const run = i > 0 && i < steps.length ? steps[i - 1][0] - steps[i][0] : 0;
  return run < 0.6 ? run : 0;
};
// A band of the step between two lines across it. Each corner is [x, y, out, normal up, normal out,
// v, way to the corner behind the tread or below the riser]; the shader keeps its dirt there.
function strip(m, corners, side) {
  m.put(corners.map((c) => c.slice(0, 3)), corners.map(([, , , ny, nz]) => [0, ny, nz]), corners.map((c) => [c[0], c[5]]));
  corners.forEach((c, i) => {
    const at = (m.count - 4 + i) * 4;
    m.data.bay[at] = tenthsOf(side(c[0]));
    m.data.bay[at + 1] = tenthsOf(c[6]);
  });
}
function step(kits, i, x0, x1, z, y, rise) {
  const L = x1 - x0,
    run = treadRun(i),
    seed = hash(i * 1.37 + x0),
    walls = (u) => max(0, min(CHEEK.x[1] - abs(x1 - u), z <= TOP ? abs(x1 - u) - CHEEK.x[0] - CHEEK.w : 9));
  for (const [kind, kit] of Object.entries(kits)) {
    const far = kind === "far",
      m = kit.stone.at(x1, y, z, -1, 0),
      n = far ? 1 : ceil(L / 2.4);
    m.use(KIND.trim, STEP, seed).under(0, 0, 0, -1);
    // The section from the back of the tread, over the worn nosing, to the foot of the riser.
    const section = (k) => {
      const u = (L * k) / n,
        w = 0.013 * wear(x1 - u, i),
        back = [u, 0, -run - 0.02, 1, 0, 2.4 + run, 0],
        foot = (out) => [u, -rise, out, 0, 1, 2.4 - rise, 0];
      if (far) return [back, [u, 0, 0, 1, 0, 2.4, rise], [u, 0, 0, 0, 1, 2.4, rise], foot(0)];
      return [
        ...(run ? [back] : []),
        [u, run ? 0 : 0.004, -0.058, 1, 0.05, 2.46, max(run, rise)],
        [u, -0.001 - w, -0.018 - w, 0.93, 0.37, 2.42, max(run, rise)],
        [u, -0.016 - w, -0.003, 0.37, 0.93, 2.384, rise],
        [u, -0.052, 0, -0.2, 0.98, 2.348, rise],
        [u, -0.062, -0.018, 0, 1, 2.338, rise - 0.06],
        foot(-0.018),
      ];
    };
    for (let k = 1, a = section(0); k <= n; k++) {
      const b = section(k);
      for (let j = 1; j < a.length; j++) if (!far || j !== 2) strip(m, [a[j], b[j], b[j - 1], a[j - 1]], far ? () => 9 : walls);
      a = b;
    }
    m.open();
  }
}

export function flights(town, obstacles) {
  steps.forEach(([z, y], i) => {
    const above = i ? steps[i - 1][1] : 0,
      inner = z <= TOP ? CHEEK.x[0] + CHEEK.w - 0.1 : 0;
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [inner, 72] : [-72, -inner];
      step(town.at((s * (inner + 72)) / 2, z), i, a, b, z, above, above - y);
    }
  });
  for (const s of [-1, 1]) {
    const [inner, outer] = CHEEK.x.map((x) => (s > 0 ? x : -x - CHEEK.w)),
      w = CHEEK.w,
      raised = (z) => nosing(z) + CHEEK.rise,
      garden = (z) => groundHeight(s * 73.1, z) - 0.5;
    // Between the flight and the court, from the terrace down.
    cheek(town, obstacles, inner, w, [[FOOT + 0.4, BREAK], [BREAK, LANDING + 0.1]], raised, (z) => (s > 0 ? [gardenY - 0.3, nosing(z) - 0.9] : [nosing(z) - 0.9, gardenY - 0.3]));
    // Between the flight and the slope of the garden.
    cheek(town, obstacles, outer, w, [[FOOT + 0.4, BREAK], [BREAK, LANDING], [LANDING, TOP]], raised, (z) => (s > 0 ? [nosing(z) - 0.9, garden(z)] : [garden(z), nosing(z) - 0.9]));
    // The esplanade's own edge stays flush, so nothing stops a wheel that wants to jump.
    const ends = [[TOP, -1.2], [-2.4, -1.2], [-0.6, -0.62], [9.8, -0.62], [12, 0.04]],
      runs = ends.slice(1).map(([z], i) => [ends[i][0], z]),
      edge = (z) => {
        const i = max(0, runs.findIndex(([, b]) => z <= b)),
          [[a, h], [b, k]] = [ends[i], ends[i + 1]];
        return h + ((k - h) * (z - a)) / (b - a);
      };
    cheek(town, obstacles, s > 0 ? 71.95 : -72.5, 0.55, runs, edge, (z) => (s > 0 ? [-1.6, garden(z)] : [garden(z), -1.6]));
  }
  for (const { x, z, w, d, base, h } of STAIR_BLOCKS) {
    block(town, x, z, w, d, base, h);
    obstacles.push({ x, z, w: w + 0.2, d: d + 0.2, h: base + h + 0.045, label: "Dé de pierre" });
  }
  for (const l of STEP_LIGHTS) stepLight(town, l);
}
// A strip of opal glass behind a small bronze grille, just above the nosings.
function stepLight(town, { x, z, out }) {
  const [w, a, b] = [0.17, 0.05, 0.14];
  for (const [kind, { stone, glass }] of Object.entries(town.at(x, z))) {
    for (const f of [stone, glass]) f.at(x, nosing(z), z, 0, -out);
    glass.window(-w, w, a, b, 0.022, { seed: 3, kind: ROOM.hall, foyer: 128 });
    if (kind === "far") continue;
    stone.use(KIND.bronze, "#4b3d2b", 0.3).open();
    for (const [p, q] of [[a - 0.02, a], [b, b + 0.02]]) stone.box(-w - 0.02, w + 0.02, p, q, 0, 0.035);
    for (const [p, q] of [[-w - 0.02, -w], [-0.064, -0.05], [0.05, 0.064], [w, w + 0.02]]) stone.box(p, q, a, b, 0, 0.035, "tb");
  }
}
function cheek(town, obstacles, x, w, runs, top, feet) {
  for (const [z0, z1] of runs) {
    for (const [kind, kit] of Object.entries(town.at(x, (z0 + z1) / 2))) {
      const m = kit.stone.at(0, 0, 0, 1, 0),
        under = (z) => top(z) - 0.2;
      m.use(KIND.wall, STONE, abs(x * 0.137) % 1);
      raked(m, x, -1, z0, z1, under, (z) => feet(z)[0], 0.9);
      raked(m, x + w, 1, z0, z1, under, (z) => feet(z)[1], 0.9);
      coping(m, x, w, z0, z1, top, kind === "far");
      if (z1 !== runs.at(-1)[1]) continue;
      // The upper end shows where a narrower wall carries on.
      const [foot, head] = [min(...feet(z1)), top(z1) - 0.2];
      m.use(KIND.wall, STONE, abs(x * 0.137) % 1).put([[x, foot, z1], [x + w, foot, z1], [x + w, head, z1], [x, head, z1]], [0, 0, 1], [[0, foot - gardenY], [w, foot - gardenY], [w, head - gardenY], [0, head - gardenY]]);
    }
    // What the chair meets: one short box for each step beside it.
    const n = ceil((z1 - z0) / 0.33);
    for (let i = 0; i < n; i++) {
      const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
      obstacles.push({ x: x + w / 2, z, w: w + 0.12, d: (z1 - z0) / n + 0.002, h: top(z), inner: true, label: "Muret" });
    }
  }
}
