import * as THREE from "./vendor/three.module.js";
import { smax, smin, ramp, all, spline, outline, sheet, refine, part, fold, shift, thin } from "./carsurf.js";
import { SIGN } from "./carpaint.js";
import { Kit, FINISH, LENS, TINT, printed, OWN_NUMBER, pillow, place, turned, rod, panel } from "./carkit.js";

// Bodies of everyday European cars, in metres, nose towards +x, standing on
// y = 0. A type is a handful of real dimensions and curves; the surfaces,
// shut lines and lamps follow from them at three levels of detail.
const spec = (T) => ({
  crown: 0.055,
  boot: 0,
  lean: 0.3,
  bow: 0.36,
  sill: 0.2,
  arch: 0.045,
  clad: 0,
  crease: 0.76,
  apron: 0,
  ...T,
  belt: spline(T.edge),
  plan: spline(T.plan),
  nose: spline(T.nose),
  tail: spline(T.tail),
  roof: spline(T.roof),
  cabin: spline(T.cabin),
});
export const TYPES = {
  hatch: spec({
    L: 4.06,
    W: 1.79,
    H: 1.45,
    axles: [1.2, -1.39],
    R: 0.315,
    edge: [[-2.05, 0.985], [-1.2, 0.985], [-0.2, 0.945], [0.75, 0.915], [1.25, 0.87], [1.7, 0.8], [2.05, 0.7]],
    plan: [[-2.05, 0.82], [-1.4, 0.88], [0, 0.89], [1.2, 0.882], [1.7, 0.85], [2.05, 0.8]],
    nose: [[0.1, -0.16], [0.26, -0.04], [0.44, 0], [0.58, -0.014], [0.7, -0.07], [0.84, -0.18]],
    tail: [[0.1, -0.17], [0.27, -0.045], [0.46, 0], [0.62, -0.02], [0.8, -0.055], [1.02, -0.115]],
    roof: [[-1.7, 1.35], [-1.1, 1.42], [-0.4, 1.45], [0.25, 1.41]],
    cabin: [[-2, 0.75], [-1, 0.825], [0, 0.842], [1, 0.83]],
    screen: [[1.0, 0.94], [0.2, 1.4]],
    back: [[-1.9, 0.97], [-1.5, 1.36]],
    doors: [0.8, -0.27, -1.2],
    pillars: [[-0.3, 0.05, -0.09]],
    quarter: 0.24,
    hatch: true,
    seats: [0.02, -0.78],
    hip: 0.47,
    mirrorAt: 0.2,
    handles: [[-0.13, 0.775], [-1.02, 0.8]],
    wipers: [[-0.62, 0.0, -0.05], [0.02, 0.58, 0.55]],
    eye: [[0.5, 0.605], [0.86, 0.612], [1.2, 0.66], [1.36, 0.735], [1.1, 0.735], [0.74, 0.7], [0.5, 0.655]],
    projectors: [[0.62, 0.655, 0.03], [0.8, 0.668, 0.034]],
    mouths: [
      [[[-0.5, 0.6], [0.45, 0.6], [0.47, 0.655], [-0.5, 0.66]], 0.05, [[0.63, 0.0045]], 0.01],
      [[[-0.5, 0.235], [0.55, 0.235], [0.46, 0.375], [-0.5, 0.38]], 0.07, [[0.27, 0.004], [0.305, 0.004], [0.34, 0.004]], 0.02],
      [[[0.69, 0.265], [0.78, 0.28], [0.785, 0.44], [0.765, 0.44]], 0.05, [], 0.012],
    ],
    chin: 0.225,
    lip: 0.06,
    tailLamp: [[0.52, 0.79], [0.84, 0.77], [1.16, 0.79], [1.2, 0.86], [1.12, 0.93], [0.82, 0.9], [0.52, 0.87]],
    turnAt: 0.98,
    valance: 0.36,
    plateFront: 0.47,
    plateRear: [0.6, 0.755],
    gate: (x, y, z, F) => all(0.05, Math.max(z - 0.68, F.glass(x, y, z) + 0.03), 0.565 - y, x + 1.52, y > 0.96 ? F.back(x, y, z) - 0.2 : -1),
    skirts: [[1, 0.585], [-1, 0.6]],
    badges: [[0.7, 1, 0.042], [0.87, -1, 0.04]],
  }),
};
// The rest of the street. Fronts and tails differ in more than size: a car is
// known by its lamps from fifty metres.
const saloon = {
  L: 4.68,
  W: 1.83,
  H: 1.44,
  axles: [1.47, -1.36],
  R: 0.325,
  edge: [[-2.34, 0.935], [-1.9, 0.985], [-1.2, 0.975], [-0.2, 0.935], [0.8, 0.91], [1.4, 0.87], [1.95, 0.8], [2.34, 0.7]],
  plan: [[-2.34, 0.835], [-1.6, 0.895], [0, 0.91], [1.4, 0.9], [2, 0.868], [2.34, 0.81]],
  nose: [[0.1, -0.15], [0.26, -0.035], [0.44, 0], [0.58, -0.006], [0.7, -0.045], [0.84, -0.16]],
  tail: [[0.1, -0.17], [0.27, -0.04], [0.46, 0], [0.65, -0.018], [0.85, -0.034], [1.02, -0.06]],
  roof: [[-1.4, 1.35], [-0.8, 1.42], [-0.2, 1.44], [0.4, 1.4]],
  cabin: [[-2, 0.745], [-1, 0.835], [0, 0.858], [1, 0.842]],
  screen: [[1.06, 0.935], [0.2, 1.39]],
  back: [[-1.72, 0.985], [-1.02, 1.37]],
  boot: 2.16,
  doors: [0.8, -0.32, -1.24],
  pillars: [[-0.35, 0.05, -0.09]],
  quarter: 0.16,
  seats: [0.02, -0.86],
  hip: 0.45,
  mirrorAt: 0.22,
  handles: [[-0.17, 0.78], [-1.06, 0.8]],
  wipers: [[-0.62, 0.0, -0.05], [0.02, 0.6, 0.57]],
  eye: [[0.5, 0.61], [0.84, 0.602], [1.2, 0.63], [1.42, 0.7], [1.2, 0.713], [0.8, 0.693], [0.5, 0.672]],
  projectors: [[0.64, 0.655, 0.026], [0.79, 0.66, 0.026], [0.93, 0.666, 0.02]],
  mouths: [
    [[[-0.5, 0.45], [0.4, 0.45], [0.47, 0.56], [0.43, 0.655], [-0.5, 0.665]], 0.05, [[0.485, 0.003], [0.52, 0.003], [0.555, 0.003], [0.59, 0.003], [0.625, 0.003]], 0.025],
    [[[-0.5, 0.225], [0.62, 0.225], [0.55, 0.325], [-0.5, 0.33]], 0.07, [[0.26, 0.004], [0.293, 0.004]], 0.02],
    [[[0.69, 0.25], [0.79, 0.262], [0.795, 0.42], [0.775, 0.42]], 0.05, [], 0.012],
  ],
  chin: 0.215,
  lip: 0.06,
  tailLamp: [[0.4, 0.79], [0.84, 0.76], [1.14, 0.77], [1.22, 0.84], [1.1, 0.885], [0.78, 0.88], [0.4, 0.86]],
  turnAt: 1.0,
  valance: 0.34,
  plateFront: 0.4,
  plateRear: [0.6, 0.755],
  gate: (x, y, z, F) => all(0.05, z - 0.7, 0.575 - y, x + 1.3, 0.05 - F.back(x, y, z)),
  skirts: [[1, 0.58], [-1, 0.6]],
  badges: [[0.6, 1, 0.045], [0.845, -1, 0.036]],
};
const estate = {
  ...saloon,
  H: 1.47,
  edge: [[-2.34, 1.0], [-1.9, 1.0], [-1.2, 0.98], ...saloon.edge.slice(3)],
  roof: [[-2.05, 1.39], [-1.1, 1.45], [-0.4, 1.465], [0.4, 1.41]],
  cabin: [[-2.3, 0.75], [-1, 0.838], [0, 0.858], [1, 0.842]],
  back: [[-2.24, 0.965], [-1.9, 1.38]],
  apron: 0.05,
  tail: [[0.1, -0.17], [0.27, -0.04], [0.46, 0], [0.65, -0.018], [0.85, -0.04], [1.02, -0.09]],
  boot: 0,
  hatch: true,
  rails: true,
  pillars: [[-0.35, 0.05, -0.09], [-1.36, 0.055, -0.22]],
  quarter: 0.15,
  tailLamp: [[0.55, 0.8], [0.84, 0.78], [1.24, 0.79], [1.3, 0.87], [1.16, 0.925], [0.84, 0.91], [0.55, 0.885]],
  turnAt: 1.02,
  gate: (x, y, z, F) => all(0.05, Math.max(z - 0.7, F.glass(x, y, z) + 0.03), 0.575 - y, x + 1.8, y > 0.94 ? F.back(x, y, z) - 0.2 : -1),
};
const suv = {
  L: 4.42,
  W: 1.85,
  H: 1.62,
  axles: [1.35, -1.32],
  R: 0.345,
  arch: 0.055,
  sill: 0.25,
  clad: 0.11,
  edge: [[-2.21, 1.09], [-1.2, 1.08], [-0.2, 1.045], [0.75, 1.02], [1.3, 1.0], [1.8, 0.955], [2.21, 0.88]],
  plan: [[-2.21, 0.845], [-1.4, 0.905], [0, 0.918], [1.3, 0.912], [1.85, 0.88], [2.21, 0.825]],
  nose: [[0.14, -0.14], [0.3, -0.04], [0.5, 0], [0.68, -0.002], [0.84, -0.03], [0.98, -0.12]],
  tail: [[0.14, -0.16], [0.32, -0.04], [0.52, 0], [0.72, -0.018], [0.92, -0.05], [1.12, -0.11]],
  roof: [[-1.85, 1.51], [-1.1, 1.59], [-0.4, 1.62], [0.3, 1.575]],
  cabin: [[-2.1, 0.765], [-1, 0.845], [0, 0.862], [1, 0.848]],
  screen: [[1.03, 1.045], [0.28, 1.56]],
  back: [[-2.1, 1.05], [-1.83, 1.5]],
  apron: 0.05,
  doors: [0.8, -0.27, -1.18],
  pillars: [[-0.3, 0.05, -0.09], [-1.14, 0.02, -0.28]],
  quarter: 0.17,
  hatch: true,
  rails: true,
  seats: [0.02, -0.76],
  hip: 0.62,
  mirrorAt: 0.2,
  handles: [[-0.13, 0.87], [-1.0, 0.895]],
  wipers: [[-0.62, 0.0, -0.05], [0.02, 0.6, 0.57]],
  eye: [[0.5, 0.8], [0.88, 0.785], [1.22, 0.81], [1.36, 0.868], [1.1, 0.888], [0.8, 0.88], [0.5, 0.862]],
  projectors: [[0.64, 0.832, 0.024], [0.79, 0.832, 0.027]],
  mouths: [
    [[[-0.5, 0.53], [0.44, 0.53], [0.52, 0.66], [0.47, 0.8], [-0.5, 0.815]], 0.05, [[0.58, 0.006], [0.635, 0.006], [0.69, 0.006], [0.745, 0.006]], 0.03],
    [[[-0.5, 0.335], [0.58, 0.335], [0.52, 0.425], [-0.5, 0.43]], 0.07, [[0.365, 0.004], [0.395, 0.004]], 0.02],
    [[[0.7, 0.36], [0.79, 0.375], [0.8, 0.6], [0.775, 0.6]], 0.05, [], 0.012],
  ],
  chin: 0.29,
  lip: 0.06,
  tailLamp: [[0.46, 0.93], [0.84, 0.905], [1.12, 0.9], [1.2, 0.965], [1.08, 1.035], [0.84, 1.02], [0.46, 0.995]],
  turnAt: 1.0,
  valance: 0.47,
  plateFront: 0.46,
  plateRear: [0.7, 0.855],
  gate: (x, y, z, F) => all(0.05, Math.max(z - 0.7, F.glass(x, y, z) + 0.03), 0.65 - y, x + 1.66, y > 1.04 ? F.back(x, y, z) - 0.2 : -1),
  skirts: [[1, 0.74], [-1, 0.68]],
  badges: [[0.67, 1, 0.05], [0.98, -1, 0.042]],
};
const van = {
  L: 4.5,
  W: 1.86,
  H: 1.83,
  axles: [1.35, -1.36],
  R: 0.32,
  sill: 0.23,
  lean: 0.12,
  bow: 0.09,
  crown: 0.05,
  edge: [[-2.25, 1.1], [-1, 1.1], [0, 1.08], [0.8, 1.06], [1.3, 1.035], [1.8, 0.96], [2.25, 0.82]],
  plan: [[-2.25, 0.87], [-1.4, 0.912], [0, 0.922], [1.35, 0.912], [1.9, 0.88], [2.25, 0.82]],
  nose: [[0.12, -0.13], [0.3, -0.035], [0.5, 0], [0.68, -0.004], [0.85, -0.045], [1.0, -0.14]],
  tail: [[0.1, -0.1], [0.3, -0.015], [0.5, 0], [0.8, -0.01], [1.1, -0.03]],
  roof: [[-2.1, 1.77], [-1.2, 1.815], [-0.3, 1.83], [0.6, 1.765]],
  cabin: [[-2.2, 0.855], [-1, 0.888], [0, 0.892], [1, 0.872]],
  screen: [[1.5, 1.075], [0.74, 1.72]],
  back: [[-2.2, 1.08], [-2.11, 1.72]],
  doors: [1.02, 0.0, -0.98],
  pillars: [],
  quarter: 0.17,
  blind: true,
  hatch: true,
  seats: [0.24],
  hip: 0.68,
  mirrorAt: 0.42,
  handles: [[0.13, 0.9], [-0.86, 0.9]],
  wipers: [[-0.66, 0.0, -0.05], [0.02, 0.62, 0.6]],
  eye: [[0.52, 0.72], [0.86, 0.7], [1.2, 0.74], [1.34, 0.85], [1.12, 0.91], [0.8, 0.86], [0.54, 0.8]],
  projectors: [[0.68, 0.782, 0.042], [0.86, 0.8, 0.042]],
  mouths: [
    [[[-0.5, 0.66], [0.42, 0.66], [0.46, 0.72], [0.44, 0.765], [-0.5, 0.775]], 0.05, [[0.692, 0.005], [0.735, 0.005]], 0.015],
    [[[-0.5, 0.26], [0.62, 0.26], [0.54, 0.42], [-0.5, 0.43]], 0.07, [[0.3, 0.005], [0.34, 0.005], [0.38, 0.005]], 0.02],
  ],
  chin: 0.25,
  lip: 0.06,
  tailLamp: [[0.79, 0.78], [1.0, 0.78], [1.02, 1.2], [0.8, 1.2]],
  turnAt: 0.93,
  valance: 0.42,
  plateFront: 0.51,
  plateRear: [0.68, 0.83],
  gate: (x, y, z, F) => all(0.05, Math.max(z - 0.745, F.glass(x, y, z) + 0.1), 0.52 - y, x + 1.9, y - 1.72),
  split: true,
  skirts: [[1, 0.66], [-1, 0.5]],
  badges: [[0.82, 1, 0.045], [0.93, -1, 0.04]],
};
Object.assign(TYPES, { saloon: spec(saloon), estate: spec(estate), suv: spec(suv), van: spec(van), taxi: spec({ ...saloon, sign: true }) });

function field(T) {
  const { L, belt, plan, nose, tail, roof, cabin, axles, R } = T;
  const reach = R + T.arch,
    half = T.W / 2;
  // Tumblehome below the crease, a turn-in above it, a swell round each wheel.
  const flank = spline([[0, -0.06], [0.16, -0.022], [0.36, -0.002], [0.58, 0], [0.8, -0.006], [1, -0.02]]);
  const line = ([[ax, ay], [bx, by]]) => {
    const l = Math.hypot(bx - ax, by - ay),
      nx = (by - ay) / l,
      ny = (ax - bx) / l;
    return { nx, ny, c: nx * ax + ny * ay };
  };
  const ws = line(T.screen),
    bl = line([T.back[1], T.back[0]]);
  const side = (x, y, z) => {
    const b = belt(x),
      t = (y - T.sill) / (b - T.sill);
    let w = smin(flank(t), 0.004 - (y - creaseAt(T, b)) * 0.42, 0.012);
    for (const a of axles) w += 0.02 * (1 - ramp(reach - 0.03, reach + 0.13, Math.hypot(x - a, y - R)));
    return z - plan(x) - w;
  };
  const front = (x, y, z) => {
    const u = z / half;
    return x - L / 2 - nose(y) + 0.1 * u * u + 0.2 * u ** 6;
  };
  const rear = (x, y, z) => {
    const u = z / half;
    return -x - L / 2 - tail(y) + 0.05 * u * u + 0.15 * u ** 6;
  };
  const deck = (x, y, z) => y - belt(x) - T.crown * ramp(-0.2, 0.9, x) * (1 - (z / 0.86) ** 2) - (T.boot ? 0.03 * ramp(-T.boot + 0.4, -T.boot, x) * (1 - (z / 0.8) ** 2) : 0);
  const screen = (x, y, z) => ws.nx * x + ws.ny * y - ws.c + 0.085 * z * z + 0.02 * z ** 4;
  const back = (x, y, z) => bl.nx * x + bl.ny * y - bl.c + 0.075 * z * z;
  const glass = (x, y, z) => {
    const h = Math.max(0, y - belt(x));
    return (z - cabin(x) + T.lean * h + T.bow * h * h) * 0.94;
  };
  const top = (x, y, z) => y - roof(x) + 0.13 * z * z;
  const hull = (x, y, z) => {
    let d = smax(side(x, y, z), front(x, y, z), 0.14);
    d = smax(d, rear(x, y, z), 0.12);
    d = smax(d, deck(x, y, z), 0.085);
    return smax(d, T.sill - y, 0.07);
  };
  const house = (x, y, z) => {
    let d = smax(screen(x, y, z), top(x, y, z), 0.2);
    d = smax(d, back(x, y, z), T.hatch ? 0.1 : 0.2);
    d = smax(d, glass(x, y, z), 0.1);
    // Under the beltline it draws in, so it only ever stands on the hull. A
    // tailgate runs on down until it meets the bumper.
    const deep = T.blind ? 0.16 * ramp(1.35, 0.55, x) : T.apron * ramp(T.back[1][0] + 0.45, T.back[1][0], x);
    const under = Math.max(0, belt(x) + 0.01 - deep - y);
    return d + (1.2 * under * under) / (under + 0.06);
  };
  const body = (x, y, z) => smin(hull(x, y, z), house(x, y, z), 0.09);
  return { side, front, rear, deck, screen, back, glass, top, hull, house, body };
}

// How finely each level is meshed, and how close a cut must keep to its curve.
const LEVELS = [
  { dx: 0.085, rows: [2, 6, 3, 3, 5, 9], cap: 9, tol: 0.0022, least: 0.022, thin: { tol: 0.0012, bend: 0.036, reach: 0.4 } },
  { dx: 0.17, rows: [1, 3, 2, 1, 3, 4], cap: 5, tol: 0.008, least: 0.06, thin: { tol: 0.006, bend: 0.1, reach: 0.7 } },
  { dx: 0.4, rows: [1, 2, 1, 1, 1, 2], cap: 2, tol: 0.05, least: 0.24, thin: { tol: 0.036, bend: 0.46, reach: 2.2 } },
];
function stations(T, { dx }) {
  const xs = [],
    h = T.L / 2;
  // Closer together over the bumpers and the foot of each screen.
  for (let x = -h; x < h; ) {
    xs.push(x);
    const near = Math.min(h - Math.abs(x), Math.abs(x - T.screen[0][0]), Math.abs(x - T.back[0][0]));
    x += dx * (0.42 + 0.72 * ramp(0, 0.5, near));
  }
  if (h - xs.at(-1) < dx * 0.3) xs.pop();
  return [...xs, h];
}
// Rows of rays round the shell. They keep to the sill, the crease, the belt and
// the edge of the roof all along the car, or highlights would come out ragged.
function cage(T, F, { rows }) {
  const top = (x) => search((y) => F.body(x, y, 0), 0.3, T.H + 0.4);
  return (x) => {
    const inside = Math.max(-T.L / 2 + 0.12, Math.min(T.L / 2 - 0.12, x)),
      y = top(inside),
      b = T.belt(inside),
      w = T.plan(inside),
      k = ramp(0.06, 0.3, y - b),
      h = Math.max(0, y - b - 0.12),
      r = w - 0.03 + k * (T.cabin(inside) - T.lean * h - T.bow * h * h - w + 0.03);
    const path = [
      [T.sill - 0.05, w * 0.66],
      [T.sill - 0.01, w],
      [creaseAt(T, b), w],
      [b - 0.035, w],
      [b + 0.05 * k, w - 0.03 - 0.03 * k],
      [y - 0.02 - 0.13 * r * r * k, r],
      [y + 0.04, 0],
    ];
    return path.slice(1).flatMap(([y1, z1], i) => {
      const [y0, z0] = path[i];
      return Array.from({ length: rows[i] + (i === 5 ? 1 : 0) }, (_, j) => {
        const u = j / rows[i],
          t = i === 5 ? u ** 1.5 : i === 4 ? (3 * u - u * u) / 2 : u;
        return [y0 + (y1 - y0) * t, z0 + (z1 - z0) * t];
      });
    });
  };
}
// The lower edge of a lamp's outline at `u`, which runs along its first points.
const footOf = (points) => (u) => {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < u && points[i + 1][0] > points[i][0]) i++;
  const [a, b] = [points[i - 1], points[i]];
  return a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]);
};
const creaseAt = (T, belt) => T.sill + T.crease * (belt - T.sill);
export const search = (fn, lo, hi) => {
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (fn(m) < 0) lo = m;
    else hi = m;
  }
  return lo;
};

// The tools of the body shop, for one shape `f` at one level.
export function workshop(f, level) {
  const G = LEVELS[level],
    kit = new Kit(),
    near = level === 0,
    far = level === 2,
    hems = [];
  const slim = (tris) => thin(tris, G.thin);
  // Remember to fold this edge in once its panel is finished.
  const hem = (mark, depth, radius) => near && hems.push({ mark, depth, radius });
  const metal = (tris, put = (t) => kit.paint(t)) => {
    tris = slim(tris);
    put(tris);
    for (const { mark, depth, radius } of hems) put(fold(tris, depth, { mark, radius }));
  };
  // Take a shape out of a sheet: [the piece, what is left].
  const take = (tris, s, at = 0) => part(refine(tris, at ? (x, y, z) => s(x, y, z) - at : s, f, G.tol, G.least), s, at);
  // A shut line: two clean edges folded into a dark gap.
  const shut = (tris, s) => {
    if (far) return [[], tris];
    if (!near) return take(tris, s);
    const [wide, out] = take(tris, s, 0.0021),
      kept = take(wide, s, -0.0021)[0];
    for (const mark of [out.mark, kept.mark]) hem(mark, 0.01, 0);
    return [kept, out];
  };
  const turned = new Map();
  const back = (v) => {
    if (!turned.has(v)) turned.set(v, { ...v, nx: -v.nx, ny: -v.ny, nz: -v.nz });
    return turned.get(v);
  };
  // A hole with walls and a floor. Seen from outside, its walls face inwards.
  const pocket = (piece, depth, finish, floor = finish) => {
    piece = slim(piece);
    kit.trim(fold(piece, depth, { mark: piece.mark, radius: 0 }).map((t) => t.map(back)), finish);
    kit.trim(shift(piece, -depth), floor);
  };
  return { G, kit, near, far, take, shut, pocket, hem, metal, slim };
}

// A taxi is a saloon with a lamp on its roof: it borrows the finished panels.
const saloons = [];
export function buildBody(name, level) {
  const T = TYPES[name];
  if (!T.sign) return assemble(T, level).done();
  const kit = (saloons[level] ?? assemble(TYPES.saloon, level)).copy();
  roofSign(field(T), kit, level === 0);
  return kit.done();
}
function assemble(T, level) {
  const F = field(T),
    f = F.body,
    { L, R, axles } = T,
    h = L / 2,
    reach = R + T.arch;
  const ctx = { T, F, h, reach, ...workshop(f, level) },
    { G, kit, near, far, take, hem, metal, slim } = ctx;

  let shell = sheet(f, { xs: stations(T, G), ring: cage(T, F, G), cap: G.cap, core: h - 0.8 });
  for (const a of axles) {
    const [, rest] = take(shell, (x, y, z) => (z > 0.42 ? Math.hypot(x - a, y - R) - reach : 0.4));
    hem(rest.mark, 0.028, 0.004);
    shell = rest;
    if (T.clad && !far) {
      const [lip, metalwork] = take(shell, (x, y, z) => (z > 0.42 ? Math.hypot(x - a, y - R) - reach - 0.055 : 0.4));
      kit.trim(slim(lip), FINISH.plastic);
      shell = metalwork;
    }
  }
  shell = glazing(ctx, shell);
  shell = face(ctx, shell);
  shell = stern(ctx, shell);
  shell = panels(ctx, shell);
  if (T.clad) {
    const [low, up] = take(shell, (x, y) => y - T.sill - T.clad + 0.0001 * x);
    kit.trim(slim(low), FINISH.plastic);
    shell = up;
  }
  metal(shell);
  underside(ctx);
  if (far) plainWheels(kit, T);
  else cabin(ctx);
  mirrors(ctx);
  plates(ctx);
  if (near) fittings(ctx);
  if (T === TYPES.saloon) saloons[level] = kit;
  return kit;
}

// Glass follows the very fields that shaped the pillars, so its outline runs
// parallel to them all the way round.
function glazing({ T, F, kit, near, far, take, hem, slim }, shell) {
  const side = (x, y, z) =>
    all(0.05, T.belt(x) + 0.016 - y, F.screen(x, y, z) + 0.105, F.back(x, y, z) + T.quarter, F.top(x, y, z) + 0.07, T.blind ? T.doors[1] + 0.075 - x : -1);
  const front = (x, y, z) =>
    all(0.06, F.glass(x, y, z) + 0.05, F.top(x, y, z) + 0.03, 0.03 - F.hull(x, y, z), -F.screen(x, y, z) - 0.05);
  const behind = (x, y, z) =>
    all(0.07, F.glass(x, y, z) + 0.075, F.top(x, y, z) + 0.06, 0.035 - F.hull(x, y, z), -F.back(x, y, z) - 0.05);
  const pillars = T.pillars;
  for (const [s, seal, dark] of [
    [side, 0.011, true],
    [front, 0.034, false],
    [behind, 0.034, true],
  ]) {
    let pane;
    [pane, shell] = take(shell, s);
    if (far) {
      kit.trim(slim(pane), FINISH.glazing);
      continue;
    }
    if (near) {
      kit.trim(fold(slim(pane), 0.02, { mark: pane.mark, radius: 0 }), FINISH.gloss);
      hem(shell.mark, 0.006, 0.0016);
    }
    // The black printed border of bonded glass, or the rubber of a door.
    let border;
    [pane, border] = take(pane, s, -seal);
    kit.trim(shift(slim(border), -0.004), FINISH.gloss);
    if (s === side)
      for (const [at, half, slope] of pillars) {
        let post;
        [post, pane] = take(pane, (x, y) => Math.abs(x - at - slope * (y - 1)) - half);
        kit.trim(shift(slim(post), -0.003), FINISH.gloss);
      }
    if (s === side) {
      const [rear, fore] = take(pane, (x) => x - T.doors[1]);
      kit.glass(shift(slim(rear), -0.005), TINT.privacy);
      kit.glass(shift(slim(fore), -0.005), TINT.window);
    } else kit.glass(shift(slim(pane), -0.005), dark ? TINT.privacy : TINT.window);
  }
  return shell;
}

// Lamps are drawn on the skin unrolled round the corner of the car, as [a, y].
function face({ T, F, kit, near, far, h, take, pocket, hem, slim }, shell) {
  const a = (x, z) => z + h - x,
    ahead = (s) => (x, y, z) => (x > h - 0.9 ? s(x, y, z) : 1);
  const eyeLine = outline(T.eye, 0.012),
    eye = ahead((x, y, z) => eyeLine(a(x, z), y));
  let lamp;
  [lamp, shell] = take(shell, eye);
  // A thin light guide follows the foot of the lamp.
  const foot = footOf(T.eye),
    [inner, edge] = take(lamp, eye, near ? -0.012 : -0.016),
    [guide, brow] = take(edge, (x, y, z) => Math.max(y - foot(a(x, z)) - 0.012, a(x, z) - T.eye[3][0] + 0.07));
  if (near) {
    pocket(lamp, 0.075, FINISH.gloss, FINISH.graphite);
    hem(shell.mark, 0.008, 0.0016);
    kit.lens(shift(slim(guide), -0.014), LENS.day);
    kit.glass(shift(slim(lamp), -0.002), TINT.cover);
    for (const [u, y, r] of T.projectors) {
      const z = u - 0.12 * (u / 0.9) ** 2,
        x = skinX(F, z, y, 1) - 0.032;
      kit.trim(place(turned([[r * 1.24, 0.028], [r * 1.16, 0.004], [r * 1.02, -0.006], [r * 0.96, -0.05]], 12), x, y, z, 0, Math.PI / 2, 0), FINISH.chrome);
      kit.lens(place(turned([[0.0001, 0.012], [r * 0.4, 0.0095], [r * 0.75, 0.001], [r * 0.98, -0.012]], 12), x, y, z, 0, Math.PI / 2, 0), LENS.beam);
    }
  } else {
    kit.lens(slim(guide), LENS.day);
    kit.trim(slim(brow), FINISH.gloss);
    kit.trim(slim(inner), FINISH.bowl);
  }
  // Openings under and between the lamps.
  for (const [points, depth, bars, r = 0.02] of T.mouths) {
    const line = outline(points, r),
      s = ahead((x, y, z) => line(z, y));
    let mouth;
    [mouth, shell] = take(shell, s);
    if (!near) {
      kit.trim(slim(mouth), far ? FINISH.gloss : FINISH.plastic);
      continue;
    }
    hem(shell.mark, 0.012, 0.004);
    pocket(mouth, depth, FINISH.plastic, FINISH.void);
    let rest = mouth;
    for (const [y, t] of bars) {
      let bar;
      [bar, rest] = take(rest, (x, v) => Math.abs(v - y) - t);
      const set = shift(slim(bar), -0.014);
      kit.trim(set, t > 0.008 ? FINISH.satin : FINISH.plastic);
      kit.trim(fold(set, 0.02, { mark: bar.mark, radius: 0 }), FINISH.plastic);
    }
  }
  if (T.chin) {
    const [chin, rest] = take(shell, ahead((x, y, z) => y - T.chin - 0.05 * (z / 0.9) ** 4));
    kit.trim(slim(chin), FINISH.plastic);
    shell = rest;
  }
  return shell;
}

function stern({ T, F, kit, near, far, h, take, hem, slim }, shell) {
  const a = (x, z) => z + h + x,
    behind = (s) => (x, y, z) => (x < 0.95 - h ? s(x, y, z) : 1);
  const line = outline(T.tailLamp, 0.012),
    s = behind((x, y, z) => line(a(x, z), y));
  let lamp;
  [lamp, shell] = take(shell, s);
  hem(shell.mark, 0.008, 0.0016);
  if (far) kit.lens(slim(lamp), LENS.tail);
  else {
    // One dark red lens. A light guide runs along its foot, the brake lamp
    // glows behind the middle and the indicator sits at the outer end.
    const [core, ring] = take(lamp, s, -0.013),
      sole = footOf(T.tailLamp),
      foot = (u) => sole(u) + 0.03,
      [guide, lens] = take(core, behind((x, y, z) => y - foot(a(x, z)))),
      [turn, brake] = take(lens, (x, y, z) => Math.max(T.turnAt - a(x, z), 0.022 - y + foot(a(x, z))));
    const deep = near ? -0.004 : 0;
    kit.trim(slim(ring), FINISH.gloss);
    kit.lens(shift(slim(guide), deep), LENS.tail);
    kit.lens(shift(slim(brake), deep), LENS.brake);
    kit.lens(shift(slim(turn), deep), LENS.frost);
  }
  if (T.valance) {
    let low;
    [low, shell] = take(shell, behind((x, y, z) => y - T.valance - 0.05 * (z / 0.9) ** 4));
    if (near) {
      const reflector = outline([[0.52, T.valance - 0.045], [0.76, T.valance - 0.045], [0.76, T.valance - 0.022], [0.52, T.valance - 0.022]], 0.004);
      let red;
      [red, low] = take(low, (x, y, z) => reflector(z, y));
      kit.lens(slim(red), LENS.brake);
    }
    kit.trim(slim(low), FINISH.plastic);
  }
  if (!far) {
    // The number plate sits in a scoop with its own shadow.
    const [y0, y1] = T.plateRear,
      scoop = outline([[-0.4, y0], [0.29, y0], [0.27, y1], [-0.4, y1]], 0.02);
    const [dish, rest] = take(shell, behind((x, y, z) => scoop(z, y)));
    hem(rest.mark, 0.014, 0.004);
    kit.paint(shift(slim(dish), near ? -0.014 : 0));
    shell = rest;
  }
  return shell;
}

// Doors, bonnet, tailgate, bumpers.
function panels({ T, F, far, h, reach, shut, metal }, shell) {
  if (far) return shell;
  const { axles, R, doors } = T;
  const flank = (x, y, z) => Math.max(F.glass(x, y, z), F.side(x, y, z)) > -0.12;
  const door = (x, y, z) =>
    all(
      0.05,
      T.sill + 0.085 - y,
      F.top(x, y, z) + 0.028,
      F.screen(x, y, z) + 0.066,
      x - doors[0] - 0.04 * (y - 0.6),
      doors[2] - 0.3 * Math.max(0, y - 0.95) - x,
      reach + 0.05 - Math.hypot(x - axles[1], y - R),
      F.back(x, y, z) + 0.09
    ) + (flank(x, y, z) ? 0 : 0.5);
  let leaf, lid, gate;
  [leaf, shell] = shut(shell, door);
  for (const half of shut(leaf, (x, y) => doors[1] - 0.09 * (y - 0.9) - x)) metal(half);
  [lid, shell] = shut(shell, (x, y, z) =>
    all(0.05, z - T.plan(x) + 0.075, F.front(x, y, z) + T.lip, 0.045 - F.screen(x, y, z), -0.07 - F.deck(x, y, z))
  );
  metal(lid);
  [gate, shell] = shut(shell, (x, y, z) => T.gate(x, y, z, F));
  if (T.split && !far) for (const half of shut(gate, (x, y, z) => z - 0.004)) metal(half);
  else metal(gate);
  // Bumper skins end in a line from the lamps to the wheel arches.
  for (const [at, y0] of T.skirts) {
    let skin;
    [skin, shell] = shut(shell, (x, y, z) => (x * at > (h - 0.62) * Math.abs(at) ? y - y0 : 0.4));
    metal(skin);
  }
  return shell;
}

// Far away the wheels are part of the body.
export function plainWheels(kit, { axles, W, R }) {
  const out = W / 2 - 0.115;
  for (const x of axles) {
    kit.trim(place(turned([[R * 0.6, 0.09], [R, 0.08], [R, -0.1]].reverse(), 7), x, R, out), FINISH.tyre);
    kit.trim(place(turned([[0.0001, 0.07], [R * 0.64, 0.092]].reverse(), 7), x, R, out), FINISH.graphite);
  }
}

export function underside({ T, kit, far, reach }) {
  const { L, R, axles } = T,
    n = far ? 1 : 10,
    floor = [];
  const at = (i, z) => {
    const x = -L / 2 + 0.16 + ((L - 0.32) * i) / n;
    return { x, y: T.sill + 0.015, z: z * (T.plan(x) - 0.1), nx: 0, ny: -1, nz: 0 };
  };
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 1)];
    floor.push([a, b, c], [a, c, d]);
  }
  kit.trim(floor, FINISH.void);
  // Wheel wells: a dark barrel closed at the inner end.
  const seg = far ? 5 : 14;
  for (const x of axles) {
    const out = T.plan(x) - 0.02,
      r = reach + 0.012,
      barrel = [],
      disc = [];
    const rim = Array.from({ length: seg + 1 }, (_, i) => {
      const a = -0.35 + ((Math.PI + 0.7) * i) / seg;
      return [Math.cos(a), Math.sin(a)];
    });
    const v = ([c, s], z, inward) => ({ x: x + c * r, y: R + s * r, z, nx: inward ? 0 : -c, ny: inward ? 0 : -s, nz: inward ? 1 : 0 });
    for (let i = 0; i < seg; i++) {
      const [p, q] = [rim[i], rim[i + 1]];
      barrel.push([v(p, out), v(q, out), v(q, out - 0.36)], [v(p, out), v(q, out - 0.36), v(p, out - 0.36)]);
      disc.push([{ x, y: R, z: out - 0.36, nx: 0, ny: 0, nz: 1 }, v(p, out - 0.36, true), v(q, out - 0.36, true)]);
    }
    kit.trim(barrel, FINISH.void);
    kit.trim(disc, FINISH.void);
  }
}

// What the glass shows: trim, seats, a wheel to steer by.
function cabin({ T, F, kit, near }) {
  const { belt } = T,
    [fore] = T.screen[0],
    aft = T.back[0][0] + 0.12,
    n = near ? 10 : 5;
  const wall = [],
    deep = near ? 0.36 : belt(0) - 0.06,
    shelf = [];
  const x = (i) => aft + ((fore - 0.05 - aft) * i) / n;
  for (let i = 0; i < n; i++) {
    const [p, q] = [x(i), x(i + 1)],
      w = (u) => T.cabin(u) - 0.045;
    const v = (u, y, z, inward) => ({ x: u, y, z, nx: 0, ny: inward ? 0 : 1, nz: inward ? -1 : 0 });
    shelf.push([v(p, deep, 0), v(q, deep, 0), v(q, deep, w(q))], [v(p, deep, 0), v(q, deep, w(q)), v(p, deep, w(p))]);
    if (near) {
      const [a, b] = [belt(p) + 0.012, belt(q) + 0.012];
      wall.push([v(p, deep, w(p), true), v(q, deep, w(q), true), v(q, b, w(q), true)], [v(p, deep, w(p), true), v(q, b, w(q), true), v(p, a, w(p), true)]);
    }
  }
  kit.trim(shelf, FINISH.tub);
  kit.trim(wall, FINISH.tub);
  const dash = (hx, hy, hz, px, py) => kit.once(() => kit.trim(place(pillow(hx, hy, hz, { n: 3.4, around: near ? 14 : 8, rings: near ? 6 : 4 }), px, py, 0), FINISH.tub));
  dash(0.34, 0.16, T.cabin(fore) - 0.05, fore - 0.3, belt(fore) - 0.075);
  if (T.hatch && !T.blind) dash(0.28, 0.05, T.cabin(aft) - 0.06, aft + 0.22, belt(aft) - 0.05);
  const fine = near ? { around: 10, rings: 5 } : { around: 6, rings: 4 };
  for (const [i, sx] of T.seats.entries()) {
    const y = T.hip,
      wide = i ? 0.27 : 0.235;
    kit.trim(place(pillow(0.065, 0.3, wide, { n: 3.2, ...fine }), sx - 0.1, y + 0.3, 0.37, 0, 0, 0.2), FINISH.cloth);
    kit.trim(place(pillow(0.042, 0.085, 0.13, { n: 2.8, ...fine }), sx - 0.21, y + 0.68, 0.37, 0, 0, 0.12), FINISH.cloth);
    if (near) kit.trim(place(pillow(0.25, 0.08, wide, { n: 3.2, around: 10, rings: 4 }), sx + 0.12, y, 0.37), FINISH.cloth);
  }
  if (!near) return;
  // Roof lining and the inner faces of the pillars.
  const sx = T.seats[0];
  kit.once(() => {
    kit.trim(place(new THREE.TorusGeometry(0.178, 0.014, 4, 18), sx + 0.47, T.hip + 0.43, -0.37, 0, Math.PI / 2 - 0.42, 0), FINISH.plastic);
    kit.trim(place(pillow(0.02, 0.055, 0.07, { around: 8, rings: 4 }), sx + 0.475, T.hip + 0.425, -0.37, 0, 0, 0.42), FINISH.plastic);
    const y = T.screen[1][1] - 0.13;
    kit.trim(place(pillow(0.018, 0.035, 0.115, { around: 8, rings: 4 }), T.screen[1][0] + 0.06, y, 0), FINISH.plastic);
  });
}

const skinX = (F, z, y, dir) => dir * search((x) => F.body(dir * x, y, z), 0.6, 4);
const skinZ = (F, x, y) => search((z) => F.body(x, y, z), 0.2, 1.6);

// The lit box of a Paris taxi: green lamp for free, a name on both faces.
function roofSign(F, kit, near) {
  const x = -0.12,
    y = search((v) => F.body(x, v, 0), 0.8, 2.2);
  kit.once(() => {
    kit.trim(place(pillow(0.075, 0.062, 0.24, { n: 5, around: near ? 16 : 8, rings: near ? 8 : 4 }), x, y + 0.075, 0), FINISH.white);
    kit.trim(place(pillow(0.1, 0.014, 0.2, { n: 4, around: near ? 14 : 6, rings: 4 }), x, y + 0.008, 0), FINISH.plastic);
    kit.lens(place(pillow(0.04, 0.02, 0.05, { n: 3, around: near ? 12 : 6, rings: 4 }), x, y + 0.148, 0), LENS.free);
    for (const dir of [1, -1]) kit.trim(panel(x + dir * 0.0765, y + 0.075, 0, 0.42, 0.085, dir), printed(SIGN.taxi));
  });
}

// Door mirrors: they make the outline of a car, so every level has them.
function mirrors({ T, kit, near, far }) {
  const x = T.screen[0][0] - T.mirrorAt,
    y = T.belt(x) + 0.075,
    z = T.W / 2 + 0.045;
  const bend = (v) => {
    // Square at the back where the glass sits, tapered to the front.
    if (v[0] < -0.028) v[0] = -0.028;
    const k = 1 - 0.2 * Math.max(0, v[0] / 0.078);
    v[1] *= k;
    v[2] *= k;
    v[0] -= 0.24 * v[2];
  };
  const fine = near ? { around: 16, rings: 10 } : far ? { around: 4, rings: 2 } : { around: 8, rings: 6 };
  kit.paint(place(pillow(0.078, 0.07, 0.118, { n: 2.7, ...fine, bend }), x, y, z));
  if (far) return;
  kit.trim(place(pillow(0.004, 0.056, 0.1, { n: 3, around: near ? 12 : 6, rings: 4 }), x - 0.03, y, z, 0, 0.24, 0), FINISH.mirror);
  if (!near) return;
  kit.trim(place(pillow(0.05, 0.02, 0.09, { around: 8, rings: 4 }), x + 0.01, y - 0.062, z - 0.09, 0.35, 0, 0), FINISH.gloss);
  kit.lens(place(pillow(0.012, 0.006, 0.05, { around: 8, rings: 4 }), x + 0.052, y + 0.004, z + 0.05, 0, 0.5, 0), LENS.turn);
}

function plates({ T, F, kit, near, far }) {
  const proud = near ? 0 : far ? 0.03 : 0.012,
    fy = T.plateFront,
    fx = skinX(F, 0, fy, 1),
    ry = (T.plateRear[0] + T.plateRear[1]) / 2 - 0.008,
    rx = skinX(F, 0, ry, -1),
    slope = (skinX(F, 0, ry + 0.05, -1) - skinX(F, 0, ry - 0.05, -1)) * 10;
  kit.once(() => {
    if (near) kit.trim(place(pillow(0.012, 0.064, 0.27, { n: 9, around: 12, rings: 6 }), fx + 0.002, fy, 0), FINISH.plastic);
    kit.trim(panel(fx + 0.0155 + proud, fy, 0, 0.52, 0.11), printed(OWN_NUMBER));
    kit.trim(panel(rx + 0.007 - proud, ry, 0, 0.52, 0.11, -1, slope), printed(OWN_NUMBER));
  });
}

// Roof rails, handles, wipers, badge, aerial.
function fittings({ T, F, kit }) {
  if (T.rails) {
    const [aft, fore] = [T.back[1][0] + 0.2, T.screen[1][0] - 0.2],
      at = (t, up) => {
        const x = aft + (fore - aft) * t;
        return [x, search((y) => F.body(x, y, 0.56), 0.8, 2.2) + up, 0.56];
      };
    kit.trim(rod([at(0, 0), at(0.05, 0.035), at(0.35, 0.042), at(0.65, 0.042), at(0.95, 0.035), at(1, 0)], 0.013, 6), FINISH.satin);
  }
  for (const [x, y] of T.handles) {
    const z = skinZ(F, x, y);
    kit.trim(place(pillow(0.085, 0.022, 0.006, { around: 10, rings: 4 }), x + 0.005, y, z - 0.002, -0.06), FINISH.void);
    kit.paint(place(pillow(0.1, 0.0125, 0.009, { n: 2.6, around: 12, rings: 4, bend: (v) => (v[2] += 0.016 * (1 - (v[0] / 0.1) ** 2)) }), x, y + 0.004, z + 0.004, -0.05));
  }
  kit.once(() => {
    // Blades lie on the glass, arms arch over it.
    const onGlass = (z, up) => {
      const [[bx, by]] = T.screen,
        y = by + 0.045 + up;
      return [search((x) => F.screen(x, y, z), 0, bx + 1) + 0.012, y + 0.008, z];
    };
    for (const [z0, z1, pivot] of T.wipers) {
      const pts = [0, 0.33, 0.66, 1].map((t) => onGlass(z0 + (z1 - z0) * t, 0.035 + 0.05 * t));
      kit.trim(rod(pts, 0.0055, 4), FINISH.rubber);
      const foot = onGlass(pivot, -0.03),
        tip = pts[1].map((v, i) => (v + pts[2][i]) / 2 + (i === 2 ? 0 : 0.012));
      kit.trim(rod([foot, foot.map((v, i) => v * 0.45 + tip[i] * 0.55 + (i === 2 ? 0 : 0.012)), tip], 0.0075, 4), FINISH.plastic);
    }
    kit.trim(place(pillow(0.012, 0.012, 0.2, { around: 8, rings: 4 }), skinX(F, 0, T.plateRear[1] - 0.012, -1) + 0.004, T.plateRear[1] - 0.012, 0), FINISH.satin);
    // A plain oval stands in for a maker's badge.
    for (const [y, dir, r] of T.badges) {
      const x = skinX(F, 0, y, dir);
      kit.trim(place(pillow(0.006, r * 0.72, r * 1.3, { n: 2, around: 12, rings: 4 }), x + dir * 0.002, y, 0), FINISH.chrome);
      kit.trim(place(pillow(0.006, r * 0.5, r * 1.05, { n: 2, around: 12, rings: 4 }), x + dir * 0.004, y, 0), FINISH.graphite);
    }
    // High brake lamp, rear wiper, aerial.
    const y = T.back[1][1] - 0.035;
    kit.lens(place(pillow(0.008, 0.009, 0.15, { around: 8, rings: 4 }), search((x) => F.body(x, y, 0) * -1, T.back[0][0] - 0.3, 0) - 0.004, y, 0), LENS.brake);
    const ax = T.back[1][0] + 0.2;
    kit.paint(place(pillow(0.075, 0.032, 0.02, { n: 2, around: 10, rings: 6, bend: (v) => (v[0] -= 0.9 * Math.max(0, v[1])) }), ax, T.roof(ax) + 0.012, 0));
  });
}
// Whoever is behind the wheel, seen through tinted glass. Origin at the hip.
export function buildDriver(level) {
  const kit = new Kit(),
    fine = level === 0 ? { around: 12, rings: 8 } : { around: 6, rings: 4 };
  const put = (g, finish, ...at) => kit.trim(place(g, ...at), finish);
  kit.half = false;
  const torso = pillow(0.115, 0.29, 0.2, {
    n: 2.6,
    ...fine,
    // Broad at the shoulders, leaning into the seat.
    bend: (v) => {
      const t = v[1] / 0.29;
      v[2] *= 0.86 + 0.24 * ramp(-0.6, 0.55, t) - 0.45 * ramp(0.62, 1, t);
      v[0] *= 1 - 0.25 * ramp(0.3, 1, t);
    },
  });
  put(torso, FINISH.coat, 0.03, 0.3, 0, 0, 0, 0.16);
  put(pillow(0.052, 0.07, 0.052, { n: 2, around: 8, rings: 4 }), FINISH.skin, 0.0, 0.6, 0);
  const head = pillow(0.098, 0.122, 0.077, { n: 2.2, ...fine, bend: (v) => (v[0] += v[1] < 0 ? 0.014 : 0) });
  put(head, FINISH.skin, 0.02, 0.735, 0);
  put(pillow(0.1, 0.098, 0.086, { n: 2.2, ...fine, bend: (v) => (v[0] -= v[1] < 0.02 ? 0.018 : 0.006) }), FINISH.hair, 0.0, 0.772, 0);
  // Brow, nose and dark glasses: enough of a face behind tinted glass.
  if (level === 0) {
    put(pillow(0.02, 0.03, 0.016, { n: 2, around: 8, rings: 5 }), FINISH.skin, 0.125, 0.715, 0, 0, 0, -0.25);
    put(pillow(0.022, 0.017, 0.064, { n: 3, around: 12, rings: 5 }), FINISH.gloss, 0.1, 0.752, 0);
  }
  for (const s of [-1, 1]) {
    kit.trim(rod([[0.0, 0.47, s * 0.2], [0.14, 0.31, s * 0.235], [0.4, 0.45, s * 0.165]], 0.043, level ? 5 : 8), FINISH.coat);
    put(pillow(0.04, 0.032, 0.03, { n: 2.2, around: 7, rings: 4 }), FINISH.skin, 0.44, 0.47, s * 0.155);
  }
  return kit.done().trim;
}
