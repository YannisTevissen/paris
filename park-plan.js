import { map } from "./geodata.js";
import { courtGlows, courtLamps } from "./court-plan.js";
// The gardens on paper: where the paths, lawns, beds, stream and mounds are.
// Everything else (terrain, turf, planting, people) reads this one drawing.
// Metres, world axes. No three.js here, so terrain.js can use it.
export const AREA = { x0: -224, x1: 224, z0: -232, z1: -46 };
const CELL = 0.5,
  W = (AREA.x1 - AREA.x0) / CELL + 1,
  H = (AREA.z1 - AREA.z0) / CELL + 1;
export const LIFT = 0.045; // Turf stands a little proud of the gravel.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Points along a Catmull-Rom curve, about a metre apart.
export function curve(keys, step = 1) {
  const out = [],
    at = (i) => keys[clamp(i, 0, keys.length - 1)];
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)],
      n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1].map((q) => 0.5 * (2 * b[q] + t * (c[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + t * (3 * (b[q] - c[q]) + d[q] - a[q])))))
      );
    }
  }
  out.push([...at(keys.length - 1)]);
  return out;
}

// Half width in metres, then the points the path runs through.
const ways = [
  // Formal garden
  [3.4, [[-60, -50], [-60, -108], [-60, -166], [-60, -219]]],
  [3.4, [[56.5, -50], [56.5, -108], [56.5, -166], [56.5, -219]]],
  [2.6, [[-184, -219], [-120, -219.6], [-60, -219.6], [0, -223], [56, -219.6], [120, -219.6], [188, -219]]],
  [1.8, [[-60, -82], [0, -82], [56, -82]]],
  [1.7, [[-44, -50], [-44, -94], [-36, -101]]],
  [2.3, [[-30, -110], [-45, -108], [-60, -108]]],
  [2.3, [[30, -112], [44, -113], [57, -112]]],
  [1.7, [[-18, -167], [-60, -166.5]]],
  [1.7, [[18, -171.5], [57, -171.5]]],
  // West garden
  [1.7, [[-60, -66], [-78, -73], [-100, -77], [-120, -72], [-150, -69], [-180, -74], [-206, -84], [-212, -100], [-206, -117]]],
  [1.6, [[-60, -122.5], [-74, -122.5], [-92, -120], [-108, -113], [-122, -106], [-138, -109], [-152, -105], [-168, -107], [-190, -107], [-206, -117], [-209, -140], [-201, -165], [-199, -190], [-190, -210], [-184, -219]]],
  [1.5, [[-60, -142.5], [-76, -143], [-90, -143.6], [-106, -151], [-118, -154], [-130, -147], [-143, -141], [-156, -142], [-168, -140], [-186, -138], [-208, -142]]],
  [1.4, [[-106, -151], [-98.5, -160], [-98.5, -170], [-104, -180], [-108, -188], [-117, -199], [-118.5, -210], [-114, -219.6]]],
  // East garden
  [1.7, [[56.5, -70], [70, -73], [88, -73], [98, -74.6], [108, -83], [113, -92], [123, -93.4], [131.5, -93.8], [138, -90.5], [146, -84.5], [160, -83.5], [180, -78], [201, -75], [207, -92], [208, -108], [203, -125], [194, -134]]],
  [1.5, [[56.5, -112.5], [74, -112.7], [82, -113], [91, -113], [101, -119], [105, -129], [101, -139], [93, -148], [91, -160], [86, -170], [74, -172], [56.5, -171.5]]],
  [1.5, [[105, -129], [114, -133.5], [125, -137], [140, -140], [152, -139], [172, -142], [186, -137], [194, -134], [198, -150], [198, -176], [196, -190], [193, -206], [188, -219]]],
  [1.4, [[152, -139], [145, -152], [134, -164], [132, -178], [142, -192], [146, -208], [153, -219.6]]],
];
const paths = ways.map(([half, keys]) => ({ half, points: curve(keys, 2) }));

// Level gravel floors: centre, radius, and how far the ground takes to rejoin the slope.
export const PADS = {
  carousel: { x: 56.5, z: -206, r: 10.2, fall: 7 },
  bandstand: { x: -60, z: -207, r: 8.6, fall: 7 },
  play: { x: -108, z: -188, r: 9.6, fall: 9 },
  kiosk: { x: 37.5, z: -100.5, r: 6.4, fall: 4 },
  urn: { x: -37.5, z: -100.5, r: 5.6, fall: 4 },
  belvedere: { x: 132, z: -91, r: 4.2, fall: 7 },
};
// The way to walk each path: round whatever stands in the middle of a floor,
// on the side that is open.
const middles = [[PADS.carousel, 7.6, 1], [PADS.bandstand, 6.9, -1], [PADS.urn, 1.9, -1]];
function skirt(points) {
  return points.map(([x, z], i) => {
    const m = middles.find(([p, r]) => Math.hypot(x - p.x, z - p.z) < r);
    if (!m) return [x, z];
    const [p, r, side] = m,
      [ax, az] = points[Math.max(0, i - 1)],
      [bx, bz] = points[Math.min(points.length - 1, i + 1)],
      l = Math.hypot(bx - ax, bz - az),
      along = ((x - p.x) * (bx - ax) + (z - p.z) * (bz - az)) / l,
      off = Math.sqrt(Math.max(0, r * r - along * along)) * side;
    return [p.x + ((bx - ax) * along - (bz - az) * off) / l, p.z + ((bz - az) * along + (bx - ax) * off) / l];
  });
}
export const strolls = paths.map(({ half, points }) => ({ half, points: skirt(points) }));
// Rounded gravel rectangles: x, z, half width, half depth, corner radius.
const floors = [
  [0, -58, 52, 11.5, 2],
  [0, -84, 14, 18, 3],
  [0, -158, 19.6, 69, 4],
  [0, -111, 34, 12.5, 3],
];

// Flower beds. Ovals: x, z, radii. Ribbons run along z between two box hedges.
export const BEDS = [];
for (const s of [-1, 1]) {
  BEDS.push({ x: s * 29, z: -75, a: 6.2, b: 2.1, mix: 0 }, { x: s * 28, z: -90.5, a: 5.6, b: 2.3, mix: 1 });
  for (const [z, half] of [[-146, 18], [-196, 18]]) BEDS.push({ x: s * 21.7, z, a: 0.72, b: half, ribbon: true, mix: z < -170 ? 2 : 3 });
  for (const z of [-146, -196]) BEDS.push({ x: s * 34, z: z + (s > 0 ? 7 : -5), a: 2.7, b: 2.7, mix: s > 0 ? 1 : 0 });
}
BEDS.push({ x: 72.5, z: -205, a: 2.2, b: 4.2, mix: 0 }, { x: -75, z: -207, a: 2, b: 4, mix: 2 });
const bedDistance = ({ x, z, a, b, ribbon }, u, v) => {
  const dx = Math.abs(u - x),
    dz = Math.abs(v - z);
  if (ribbon) return Math.hypot(Math.max(0, dx), Math.max(0, dz - b + a)) - a;
  const k = Math.hypot(dx / a, dz / b);
  return ((k - 1) * k) / (Math.hypot(dx / (a * a), dz / (b * b)) || 1 / Math.min(a, b));
};

// The stream: from a spring in the rock garden, under the bridge, to the pond.
export const STREAM = curve([[121, -99], [116, -108], [113.5, -121], [114.5, -134], [119.5, -146], [120.5, -157], [114, -167], [108.5, -177], [105.5, -187]], 1);
export const POND = { x: 104.5, z: -194, r: 6.4 };
export const BRIDGE = { x: 114.3, z: -133.6, yaw: 0.36 };
const alongStream = (x, z) => {
  let best = 1e9,
    at = 0;
  for (let i = 1; i < STREAM.length; i++) {
    const [ax, az] = STREAM[i - 1],
      [bx, bz] = STREAM[i],
      dx = bx - ax,
      dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1),
      d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      at = i - 1 + t;
    }
  }
  return [best, at / (STREAM.length - 1)];
};

// Soft hills: x, z, radius, height. Long ones have a second radius and a heading.
const HILLS = [
  [-92, -98, 11, 1.1], [-112, -94, 9, 0.8], [-150, -88, 13, 1.2], [-188, -94, 11, 1], [-168, -124, 10, 0.9], [-118, -132, 12, 1.3],
  [-82, -160, 8, 0.8], [-152, -186, 15, 1.6], [-176, -200, 11, 1.1], [-140, -205, 9, 0.7], [-186, -160, 10, 1], [-84, -86, 7, 0.6],
  [90, -90, 9, 0.9], [150, -112, 13, 1.4], [176, -108, 10, 0.9], [158, -160, 11, 1.1], [172, -186, 13, 1.2], [118, -206, 9, 0.6],
  [78, -132, 7, 0.6], [186, -92, 8, 0.7], [142, -122, 8, 0.7], [121, -96, 8, 2.1],
];
// Grass ramps: x, z, heading, height. They rise over seven metres and drop over three.
export const KICKERS = [
  [-109, -96, Math.PI, 0.85], [-73, -100, Math.PI, 0.7], [-176, -122, 2.9, 0.95], [-150, -196, 2.6, 0.9],
  [150, -100, Math.PI, 0.95], [168, -120, 3.4, 0.8], [96, -96, Math.PI, 0.7], [164, -198, 3.0, 0.95], [33, -150, Math.PI, 0.6], [-33, -188, 0, 0.6],
];

// Shortcuts people have worn into the lawns.
const DESIRE = [
  [[-62, -84], [-72, -80], [-84, -75]], [[-46, -84], [-52, -76], [-59, -66]], [[-108, -114], [-104, -132], [-106, -150]],
  [[-64, -205], [-82, -196], [-99, -188]], [[60, -84], [76, -92], [86, -112]], [[92, -160], [104, -152], [118, -139]],
  [[64, -200], [78, -186], [88, -170]], [[23, -124], [33, -138], [45, -140], [55, -146]], [[-23, -170], [-38, -178], [-56, -190]],
  [[146, -208], [160, -200], [192, -204]], [[-143, -141], [-150, -124], [-152, -106]],
];

// ---- The drawing, sampled every half metre -------------------------------
const turf = new Float32Array(W * H).fill(9),
  wear = new Float32Array(W * H),
  length = new Float32Array(W * H).fill(1);
// Visit the samples inside a box.
function each(x0, x1, z0, z1, draw) {
  const i0 = Math.max(0, Math.ceil((x0 - AREA.x0) / CELL)),
    i1 = Math.min(W - 1, Math.floor((x1 - AREA.x0) / CELL)),
    j0 = Math.max(0, Math.ceil((z0 - AREA.z0) / CELL)),
    j1 = Math.min(H - 1, Math.floor((z1 - AREA.z0) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) draw(j * W + i, AREA.x0 + i * CELL, AREA.z0 + j * CELL);
}
// Join shapes with a fillet, as a gardener trims the corner between two paths.
function carve(k, d, round = 2.4) {
  const a = turf[k],
    h = Math.max(round - Math.abs(a - d), 0) / round;
  turf[k] = Math.min(a, d) - (h * h * round) / 4;
}
function nearest(points, x, z) {
  let d = 1e9;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      dx = points[i][0] - ax,
      dz = points[i][1] - az,
      t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    d = Math.min(d, (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2);
  }
  return Math.sqrt(d);
}
// Short runs keep the search small.
function stroke(points, reach, draw) {
  const run = 8;
  for (let i = 0; i < points.length - 1; i += run) {
    const part = points.slice(i, i + run + 1),
      xs = part.map((p) => p[0]),
      zs = part.map((p) => p[1]);
    each(Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach, (k, x, z) => draw(k, nearest(part, x, z), x, z));
  }
}
const wobble = (x, z) => Math.sin(x * 0.83 + 1.7 * Math.sin(z * 0.41)) * 0.5 + Math.sin(z * 1.31 + x * 0.57) * 0.5;
for (const [half, keys] of ways) {
  // Overlapping runs of one path must not fillet with each other: take the plain minimum first.
  const near = new Map();
  stroke(curve(keys, 1), half + 7, (k, d) => near.set(k, Math.min(near.get(k) ?? 99, d - half)));
  for (const [k, d] of near) carve(k, d);
}
for (const [x, z, a, b, r] of floors)
  each(x - a - 6, x + a + 6, z - b - 6, z + b + 6, (k, u, v) => {
    const dx = Math.abs(u - x) - a + r,
      dz = Math.abs(v - z) - b + r;
    carve(k, Math.hypot(Math.max(0, dx), Math.max(0, dz)) + Math.min(0, Math.max(dx, dz)) - r);
  });
for (const p of Object.values(PADS))
  each(p.x - p.r - 6, p.x + p.r + 6, p.z - p.r - 6, p.z + p.r + 6, (k, u, v) => carve(k, Math.hypot(u - p.x, v - p.z) - p.r, 3.4));
// The last path of all is the outer one: beyond it the lawn runs to the railings.
each(AREA.x0, AREA.x1, -52, AREA.z1, (k, x, z) => (turf[k] = Math.min(turf[k], -52 - z)));
const drawn = turf.slice();
// Beds and water cut the turf without touching the gravel.
const bed = new Float32Array(W * H).fill(9);
for (const b of BEDS)
  each(b.x - b.a - 3, b.x + b.a + 3, b.z - b.b - 3, b.z + b.b + 3, (k, u, v) => {
    const d = bedDistance(b, u, v);
    bed[k] = Math.min(bed[k], d);
    turf[k] = Math.min(turf[k], d);
  });
const brook = new Float32Array(W * H).fill(9);
stroke(STREAM, 6, (k, d, x, z) => (brook[k] = Math.min(brook[k], d - 1 - 0.28 * wobble(x * 1.7, z * 1.7))));
each(POND.x - 14, POND.x + 14, POND.z - 14, POND.z + 14, (k, x, z) => {
  const a = Math.atan2(z - POND.z, x - POND.x);
  brook[k] = Math.min(brook[k], Math.hypot(x - POND.x, z - POND.z) - POND.r * (1 + 0.13 * Math.sin(a * 2 + 1) + 0.07 * Math.sin(a * 5)));
});
for (let k = 0; k < brook.length; k++) if (brook[k] < 4) turf[k] = Math.min(turf[k], brook[k] - 0.35);

for (const keys of DESIRE)
  stroke(curve(keys, 1), 2, (k, d, x, z) => {
    wear[k] = Math.max(wear[k], 0.95 * (1 - ease(0.05, 0.85 + 0.45 * wobble(x, z), d)));
  });
// Feet cut the corners and scuff the edges at the busiest places.
for (const p of Object.values(PADS))
  each(p.x - p.r - 4, p.x + p.r + 4, p.z - p.r - 4, p.z + p.r + 4, (k, x, z) => {
    wear[k] = Math.max(wear[k], 0.7 * (1 - ease(0, 2 + 1.3 * wobble(x * 0.7, z * 0.7), Math.hypot(x - p.x, z - p.z) - p.r)));
  });
// Trees that would stand on a path or inside something are not planted.
const at = (field, x, z) => {
  const u = clamp((x - AREA.x0) / CELL, 0, W - 1.001),
    v = clamp((z - AREA.z0) / CELL, 0, H - 1.001),
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    k = j * W + i;
  return (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + W] * (1 - a) + field[k + W + 1] * a) * b;
};
const inside = (x, z) => z < AREA.z1 && z > AREA.z0 && x > AREA.x0 && x < AREA.x1;
const onStairs = (x, z) => z < -20 && z > -51.5 && Math.abs(x) < 73.5;
export const cleared = (x, z) => onStairs(x, z) || inside(x, z) && z < -52 && (at(turf, x, z) < 0.55 || Math.hypot(x - 121, z + 97) < 8);
for (const [x, z] of map.trees) {
  if (!inside(x, z) || cleared(x, z)) continue;
  each(x - 3, x + 3, z - 3, z + 3, (k, u, v) => {
    const d = Math.hypot(u - x, v - z);
    wear[k] = Math.max(wear[k], 1 - ease(0.35, 1.5 + 0.35 * wobble(u * 2, v * 2), d));
  });
}
// The mower: short and striped in the formal garden, longer in the English
// ones, and left alone round trunks, beside the stream and on the hills.
each(AREA.x0, AREA.x1, AREA.z0, AREA.z1, (k, x, z) => {
  let l = 0.72 + 0.4 * ease(44, 70, Math.abs(x)) + 0.16 * wobble(x * 0.13, z * 0.13);
  if (brook[k] < 5) l += 0.9 * (1 - ease(0.4, 2.6, brook[k]));
  length[k] = l;
});

// Signed distances in metres: positive on turf, beside beds and beside water.
export const turfAt = (x, z) => (inside(x, z) ? at(turf, x, z) : -9);
export const gravelAt = (x, z) => (inside(x, z) ? at(drawn, x, z) : -9);
export const bedAt = (x, z) => (inside(x, z) ? at(bed, x, z) : 9);
export const brookAt = (x, z) => (inside(x, z) ? at(brook, x, z) : 9);
export const wearAt = (x, z) => (inside(x, z) ? at(wear, x, z) : 0);
export const turfLift = (x, z) => (inside(x, z) ? LIFT * ease(-0.05, 0.05, at(turf, x, z)) : 0);
export const planGrid = { W, H, CELL, turf, wear, length };

// Mounds, ramps, level floors and the stream bed, cut into the surveyed slope.
// `raw` returns the survey alone, so a floor can take the level at its centre.
export function sculptGround(x, z, h, raw) {
  if (!inside(x, z) || z > -52) return h;
  const room = ease(0.4, 6, at(drawn, x, z));
  let up = 0;
  for (const [cx, cz, r, k] of HILLS) {
    const d = ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
    if (d < 1) up += k * (1 - d) ** 2;
  }
  up *= room;
  for (const [cx, cz, yaw, k] of KICKERS) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      along = (x - cx) * s + (z - cz) * c,
      side = Math.abs((x - cx) * c - (z - cz) * s);
    if (along < -8 || along > 3.4 || side > 4.6) continue;
    const t = clamp((along + 7.5) / 7.5, 0, 1);
    up += k * (along < 0 ? t * t * (0.55 + 0.45 * t) : 1 - ease(0, 3.2, along)) * (1 - ease(1.7, 4.4, side));
  }
  h += up;
  for (const p of Object.values(PADS)) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + p.fall) {
      p.level ??= raw(p.x, p.z);
      h += (p.level - h) * (1 - ease(p.r + 0.6, p.r + p.fall, d));
    }
  }
  if (x > 88 && x < 136 && z < -94 && z > -210) {
    const [d, t] = alongStream(x, z);
    h -= 0.62 * (1 - ease(0.7, 3.6, d)) * ease(0, 0.03, t);
    const q = Math.hypot(x - POND.x, z - POND.z);
    POND.level ??= raw(POND.x, POND.z) - 0.25;
    if (q < POND.r + 9) h += (POND.level - 0.75 * (1 - ease(POND.r - 3.5, POND.r + 0.8, q)) - h) * (1 - ease(POND.r + 1, POND.r + 9, q));
  }
  return h;
}

// Places beside a path: every so many metres, a step outside its edge, facing it.
// Skipped where a tree, a flower bed or another path is in the way.
export function verge(way, every, start, side, out) {
  const { half, points } = paths[way],
    spots = [];
  let walked = -start;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i],
      l = Math.hypot(bx - ax, bz - az);
    walked += l;
    if (walked < 0) continue;
    const s = side || (spots.length % 2 ? 1 : -1),
      nx = (-(bz - az) / l) * s,
      nz = ((bx - ax) / l) * s,
      x = bx + nx * (half + out),
      z = bz + nz * (half + out),
      edge = turfAt(x, z);
    if (edge < out * 0.55 || edge > out + 0.5 || map.trees.some(([u, v]) => Math.hypot(u - x, v - z) < 1.7)) continue;
    spots.push({ x, z, yaw: Math.atan2(-nx, -nz) });
    walked -= every;
  }
  return spots;
}
export const parkLamps = [
  ...courtLamps,
  ...verge(0, 28, 10, 1, 0.42),
  ...verge(1, 28, 10, -1, 0.42),
  ...[9, 10, 11, 12, 13, 14, 15, 16].flatMap((way) => verge(way, 44, 20, 0, 0.42)),
];
// Where strings of bulbs light the ground at night.
export const parkGlows = [0.6, 2.7, 4.8].map((a) => ({ x: PADS.carousel.x + 6 * Math.sin(a), z: PADS.carousel.z + 6 * Math.cos(a), r: 9, power: 0.85, color: 0xffb866 }));
parkGlows.push(...courtGlows);
parkGlows.push({ x: PADS.kiosk.x - 1, z: PADS.kiosk.z + 1, r: 8, power: 0.8, color: 0xffbe72 }, { x: PADS.bandstand.x, z: PADS.bandstand.z, r: 7, power: 0.7, color: 0xffc68a });
