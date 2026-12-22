import { carriageway } from "./terrain.js";
import { avenues, local } from "./avenues.js";
import { lanes, zebraDistance } from "./lanes.js";
import { parking } from "./streets.js";

// Lanes of the Place du Trocadéro and its avenues, read off the map in metres.
// Traffic runs anticlockwise round the island and keeps to the right.
const RING = [
  [0, 98.6], [-22, 98.6], [-36, 99.8], [-45.5, 105.5], [-50.6, 119], [-50, 142], [-42.5, 160], [-25, 173.5], [0, 178.4],
  [25, 173.5], [42.5, 160], [50, 142], [50.6, 119], [45.5, 105.5], [36, 99.8], [22, 98.6],
];
const INTO = {
  poincare: [[-211, 45.4], [-100, 94.6], [-72, 106.6], [-58, 114.5]],
  eylau: [[-222, 205.9], [-150, 181.2], [-78, 156.4], [-59, 150.5]],
  mandel: [[2.5, 324], [2.5, 215], [2.6, 197], [11, 184]],
  kleber: [[147, 324], [74, 217], [54, 188], [47, 174.5], [47, 163]],
  wilson: [[244, 137], [205, 123.5], [165, 109], [140, 98.8], [120, 93], [96, 90], [60, 89]],
  iena: [[139, 46], [123, 66], [113, 77.5], [92, 84.6], [60, 87]],
};
const OUT = {
  doumer: [[-34.5, 184], [-44.7, 206], [-117.5, 306], [-129, 322]],
  eylau: [[-57, 147], [-76, 151.4], [-150, 176.8], [-222, 201.5]],
  mandel: [[-8, 184], [-2.6, 197], [-2.6, 215], [-2.6, 324]],
  kleber: [[31, 182], [36.5, 193.5], [44.9, 208.4], [57.9, 227.4], [124.3, 324.3]],
  wilson: [[55, 118], [62, 107], [80, 100.5], [120, 101.5], [150, 108.5], [165, 113.2], [205, 127.4], [244, 141]],
  hugo: [[-40, 88.5], [-66, 90], [-84, 81.4], [-164, 45.4]],
};
// [from, to, where it joins the ring, where it leaves]. No ring: straight on.
const TRIPS = [
  ["wilson", "hugo"],
  ["iena", "hugo"],
  ["wilson", "eylau", 0, 4.6],
  ["wilson", "mandel", 0, 7.4],
  ["poincare", "doumer", 4.4, 6.3],
  ["poincare", "kleber", 4.4, 9],
  ["poincare", "wilson", 4.4, 11.7],
  ["eylau", "wilson", 5.6, 11.7],
  ["eylau", "kleber", 5.6, 9],
  ["mandel", "wilson", 8.6, 11.7],
  ["mandel", "eylau", 8.6, 20.6],
  ["kleber", "wilson", 10.6, 11.7],
  ["kleber", "doumer", 10.6, 22.3],
  ["iena", "doumer", 0, 6.3],
  ["wilson", "kleber", 0, 9],
];
const BUSES = new Set([0, 2, 3, 6, 9]);

// Even one-metre steps along a polyline, corners eased the way a car cuts them.
function trace(points, ease) {
  const line = [];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i],
      l = Math.hypot(bx - ax, bz - az);
    let d = carry;
    for (; d < l; d++) line.push([ax + ((bx - ax) * d) / l, az + ((bz - az) * d) / l]);
    carry = d - l;
  }
  let now = line;
  for (let pass = 0; pass < 3; pass++)
    now = now.map((_, i) => {
      const w = Math.min(ease, i, now.length - 1 - i);
      let x = 0,
        z = 0;
      for (let k = i - w; k <= i + w; k++) {
        x += now[k][0];
        z += now[k][1];
      }
      return [x / (2 * w + 1), z / (2 * w + 1)];
    });
  return now;
}
const ringAt = (k) => {
  const i = Math.floor(k),
    t = k - i,
    a = RING[i % RING.length],
    b = RING[(i + 1) % RING.length];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
export function trips(cruise = 9.2) {
  const round = trace([...RING, RING[0]], 2);
  return TRIPS.map(([from, to, join, leave], n) => {
    const arc = [];
    if (join !== undefined) {
      if (join) arc.push(ringAt(join));
      for (let k = Math.floor(join) + 1; k < leave; k++) arc.push(ringAt(k));
      arc.push(ringAt(leave));
    }
    const at = trace([...INTO[from], ...arc, ...OUT[to]], 5),
      nearest = ([x, z]) => at.reduce((best, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(at[best][0] - x, at[best][1] - z) ? i : best), 0);
    // Slow for bends, and in good time.
    const limit = at.map((p, i) => {
      const a = at[Math.max(0, i - 4)],
        b = at[Math.min(at.length - 1, i + 4)],
        turn = Math.abs(Math.sin(Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]))) / 4;
      return Math.min(cruise, Math.sqrt(2.3 / Math.max(turn, 0.001)));
    });
    for (let i = limit.length - 2; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 3));
    if (!arc.length) return { at, limit, bus: BUSES.has(n), join: -1, meet: -1, leave: -1 };
    // The lanes touch at `join`, some way before they are one at `meet`.
    const meet = nearest(arc[0]),
      touch = at.findIndex((p) => round.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.6));
    return { at, limit, bus: BUSES.has(n), join: Math.min(meet, Math.max(touch, meet - 9)), meet, leave: nearest(arc.at(-1)) };
  });
}

// Beyond the stretch you can ride, where no bays are painted: kerbs with room to
// park along [from, to], `side` +1 on the right of it. Cars face `way` times that.
const KERBS = [
  [[-206, 47], [-76, 104.8], -1, 1],
  [[-84, 81.2], [-160, 47], 1, 1],
  [[-84, 81.2], [-160, 47], -1, 1],
  [[-80, 154.9], [-218, 202.4], 1, 1],
  [[-46.2, 208], [-119, 308], 1, 1],
  [[-46.2, 208], [-119, 308], -1, 1],
  [[0, 298], [0, 212], 1, 1],
  [[0, 212], [0, 298], 1, 1],
  [[42.5, 199], [122, 320], 1, 1],
  [[42.5, 199], [122, 320], -1, 1],
  [[145, 320], [66, 204.5], 1, 1],
  [[145, 320], [66, 204.5], -1, 1],
  [[243, 141], [160, 111], 1, 1],
  [[76, 100.5], [155, 107], 1, 1],
  [[217, 163.5], [243, 184], -1, 1],
  [[62.5, 288], [72.5, 322], 1, 1],
  [[156, 76], [162.5, 52], 1, 1],
  [[172, 54], [240, 55], 1, 1],
  [[-222, 225], [-144, 311], -1, 1],
];
// On a stretch of avenue where the street plan already says who parks where.
const marked = (x, z) =>
  lanes.some(({ a, from, to }) => {
    const [s, t] = local(avenues[a], x, z);
    return s > from - 9 && s < to + 4 && Math.abs(t) < 24;
  });
const BAY = 5.3;
export function bays(rand, sizes) {
  const out = [];
  // One car to a painted bay, a hand's breadth from the kerb, a few left free.
  for (const { x, z, heading } of parking) {
    let pick = sizes();
    for (let i = 0; i < 6 && pick.L > BAY - 0.35; i++) pick = sizes();
    if (pick.L > BAY - 0.2 || zebraDistance(x, z) < pick.L / 2 + 2 || rand() < 0.13) continue;
    const along = (rand() - 0.5) * (BAY - pick.L) * 0.7;
    out.push({ ...pick, x: x + Math.sin(heading) * along, z: z + Math.cos(heading) * along, angle: heading - Math.PI / 2 + (rand() - 0.5) * 0.045 });
  }
  for (const [[ax, az], [bx, bz], side, way] of KERBS) {
    const l = Math.hypot(bx - ax, bz - az),
      dx = (bx - ax) / l,
      dz = (bz - az) / l,
      nx = -dz * side,
      nz = dx * side;
    // Distance from the line to the kerb.
    const kerb = (d) => {
      const x = ax + dx * d,
        z = az + dz * d;
      for (let w = 0; w < 15; w += 0.1) if (!carriageway(x + nx * w, z + nz * w)) return w;
      return 99;
    };
    for (let d = 1; d < l; ) {
      const pick = sizes(),
        half = pick.L / 2,
        c = d + half,
        reach = Math.min(kerb(c - half), kerb(c), kerb(c + half)),
        most = Math.max(kerb(c - half), kerb(c), kerb(c + half));
      const x = ax + dx * c + nx * (reach - pick.W / 2 - 0.16 - 0.22 * rand()),
        z = az + dz * c + nz * (reach - pick.W / 2 - 0.16 - 0.22 * rand());
      d += pick.L + 0.5 + rand() * 0.75;
      const clear = !marked(x, z) && zebraDistance(x, z) > pick.L / 2 + 5;
      if (c + half > l || reach < 2.4 || most > 14 || most - reach > 0.5 || !clear) continue;
      // The odd free bay, delivery bay or driveway.
      if (rand() < 0.1) {
        d += rand() < 0.4 ? 4 : 0;
        continue;
      }
      out.push({ ...pick, x, z, angle: Math.atan2(-dz * way, dx * way) + (rand() - 0.5) * 0.05 });
    }
  }
  return out;
}
