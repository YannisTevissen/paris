import { grade } from "./terrain.js";
import { chairContact, contactAt } from "./contacts.js";
import { bumps, wear } from "./underfoot.js";
import { lay, drivenTyre, casterTyre } from "./tyre.js";

// A front-wheel-drive power chair as one rigid body on four independent
// suspension struts: two big powered tyres under the rider's knees, two castors
// half a metre behind them. Each tyre finds its own support: the ground below it, the
// nosing of the step it is climbing and the edge it is rolling off. Kerbs,
// stairs, slopes and landings all come out of those contacts.
// Two hub motors turn the drive tyres and nothing else moves the chair: it
// pulls away, corners, slides and stops with the force those two patches of
// rubber find (tyre.js), and it steers by turning one faster than the other. So
// it turns about the point between the front tyres and the back swings round.
// Metres, seconds, radians. Forces are per kilogram, +z is forward, +x is left.
export const TUNE = {
  cruise: 13,
  boost: 23,
  reverse: 4,
  // Motors, as newtons per kilo at the rims: from standstill, the speed where
  // the pull starts to fade and the speed where back-EMF leaves nothing.
  pull: [6.8, 7, 14.4],
  surge: [10, 11, 26.5],
  brake: 11,
  coast: [2.4, 4.4], // Regeneration with the stick let go: rolling, and coming to rest.
  drag: 0.0034,
  rolling: 0.12,
  grip: 1.66, // Soft rubber on dry stone, at the load it stands with.
  steerLow: 2.3, // Full lock on the move, rad/s, and
  pivot: 1.85, // turning on the spot: a hundred degrees a second.
  ease: 7.5, // How softly a turn at walking pace starts and ends, 1/s.
  // Cornering, front tyres drag the nose further in. At speed the first share of
  // that is spared the player, the motors take back the second, the rest wags.
  spare: 0.88,
  counter: 0.6,
  eager: 1.4, // How much faster than the grip can follow full lock turns the nose.
  slide: 0.36, // Nose angle of a slide on dry stone, radians.
  flat: 0.5, // Share of that angle left once a slide has eaten half the speed.
  // Kerbs and stairs, drive tyre first and castor second: share of the speed a
  // vertical face takes from one wheel, how much of its push a nosing gives
  // back before and after the tread has folded round it, and the grip there.
  loss: [0.32, 0.2],
  soft: [0.26, 0.16],
  bite: [1.5, 2.4],
  strain: 5.5, // Extra pull the motors find while an edge holds the chair, N per kg.
  steady: 12, // How firmly wedged tyres and rider keep the line on steps, 1/s.
  hop: 4,
  lift: 1.5, // What a flip adds to the hop it starts from.
  coyote: 0.13,
  early: 0.17,
  wall: 13.5,
};
const G = 9.81;
const HOLD = 3.8; // Pull of the steepest street the motor brakes will hold, N per kg.
const COM = { y: 0.46, z: 0.07 };
// Inverse radii of gyration, about left-right, vertical and fore-aft axes.
const INV = [1 / 0.21, 1 / 0.15, 1 / 0.17];
export const SAG = 0.034;
const wheel = (x, z, r, reach, load, sag, damp) => ({ x, z, r, reach, sag, load: load * G, k: (load * G) / sag, c: load * damp });
// Loads add up to the weight and balance about its centre: 70 % on the drive
// tyres. `reach` is the climbing radius of tyre plus arm. 0 and 1 are driven.
export const WHEELS = [
  wheel(-0.355, 0.22, 0.175, 0.24, 0.35, SAG, 17),
  wheel(0.355, 0.22, 0.175, 0.24, 0.35, SAG, 17),
  wheel(-0.25, -0.28, 0.11, 0.225, 0.15, 0.038, 24),
  wheel(0.25, -0.28, 0.11, 0.225, 0.15, 0.038, 24),
];
const TRACK = 0.355;
const AXLE = WHEELS[0].z; // The drive axle, ahead of the chair's origin and
const LEVER = AXLE - COM.z; // of its centre of mass.
const RIDER = 0.13; // How far leaning moves the centre of mass, metres.
const ROTOR = 0.026; // One hub motor and its tyre against the mass of the whole.
const CLIMB = 0.205; // Tallest step the wheels take with a run at it, and
const STAND = 0.17; // from a standstill.
// How readily a push at the bumper turns the chair, how hard it rubs along
// a wall and how much it springs back. Tyres and seat take some of the turn.
const SPIN = 3;
const RUB = 0.2;
// Hard points: tray, footplate, arms, backrest and headrest.
const HULL = [];
for (const [z, y] of [[-0.4, 0.2], [-0.1, 0.1], [0.12, 0.085], [0.36, 0.1]]) for (const x of [-0.24, 0, 0.24]) HULL.push([x, y, z, 0]);
HULL.push([-0.14, 0.13, 0.55, 0], [0.14, 0.13, 0.55, 0]);
for (const x of [-0.36, 0.36]) HULL.push([x, 0.3, 0.1, 1], [x, 0.72, 0.05, 1], [x * 0.6, 1.15, -0.24, 1]);
HULL.push([0, 1.5, -0.12, 1], [0, 1.4, 0.12, 1], [0, 0.95, 0.42, 1]);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (x) => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a + (b - a) * t;
const follow = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

// Everything a ride changes, so that placing the chair wipes it all.
const fresh = () => ({
  vx: 0,
  vy: 0,
  vz: 0,
  wx: 0,
  wy: 0,
  wz: 0,
  trick: null,
  yawRate: 0,
  pitch: 0,
  roll: 0,
  heave: 0,
  slip: 0,
  drift: 0,
  drive: 0,
  accel: 0,
  sideForce: 0,
  turned: 0,
  impact: 0,
  scrape: 0,
  boostAge: 0,
  push: 0, // Extra torque while an edge holds the chair back.
  hopped: 0,
  wantHop: 0,
  righting: 0,
  landIn: Infinity,
  hold: 0, // What the drive tyres can carry, N per kg.
  bend: 0, // Turn rate of the path.
  urge: 0, // How wide a slide the rider asks for.
  held: 0, // Seconds the same turn has been held, negative to the right.
  turned0: 0,
  flow: 0, // 1 while the motors are overdriven to carry a bend.
  lean: 0, // Side force as the springs feel it.
  tug: 0, // What the slope pulls along the heading.
  pin: [0, 0], // Where the drive axle stood when a turn on the spot began.
  ease: 0, // The turn asked for at walking pace, eased, and its rate of change.
  surge: 0,
  wag: 0, // Yaw torque of the cornering tyres that the motors take back.
  way: 1, // -1 when the stick steers a chair that backs up.
  rattle: 0, // 1 while the wheels are being knocked about by steps.
  slope: [0, 0],
});
const still = () => ({ travel: 0, load: 0, contact: true, from: undefined, step: undefined, loose: 0, chew: 0, jam: 0, spin: 0, rim: 0, roll: 0, ux: 0, uy: 0, turn: 0, swing: 0, grab: 1, mu: 0, fx: 0, fy: 0, slipLong: 0, slipLat: 0, work: 0, nx: 0, ny: 1, nz: 0 });
export function placeVehicle(s, x, y, z, yaw) {
  Object.assign(s, fresh(), { x, y, z, yaw, aim: yaw, last: [x, y, z, yaw], q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] });
  for (const w of s.wheels) Object.assign(w, still());
  s.pin = [x + Math.sin(yaw) * AXLE, z + Math.cos(yaw) * AXLE];
  axes(s);
  patches(s);
  s.stuck = s.knock = 0;
  return s;
}
export function createVehicle() {
  const s = {
    state: "riding",
    grounded: true,
    contacts: WHEELS.length,
    wheels: WHEELS.map(() => ({ px: 0, py: 0, pz: 0 })),
    airTime: 0,
    boost: false,
    braking: false,
    crashTimer: 0,
    crashId: 0,
    bumpId: 0,
    bumpAge: 1,
    proud: 0, // Tricks landed cleanly.
    bump: 0,
    strikeId: 0,
    strikeAge: 1,
    strike: 0,
    strikeX: 0,
    wedged: 0,
    cause: "",
    down: 0,
    knock: 0,
    stuck: 0,
    ax: new Float64Array(9),
  };
  placeVehicle(s, 0, 0, 26, Math.PI);
  return s;
}

// Columns: left, up, forward.
function axes(s) {
  const [x, y, z, w] = s.q,
    m = s.ax;
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y + w * z);
  m[2] = 2 * (x * z - w * y);
  m[3] = 2 * (x * y - w * z);
  m[4] = 1 - 2 * (x * x + z * z);
  m[5] = 2 * (y * z + w * x);
  m[6] = 2 * (x * z + w * y);
  m[7] = 2 * (y * z - w * x);
  m[8] = 1 - 2 * (x * x + y * y);
  return m;
}
function rotate(s, h) {
  const [x, y, z, w] = s.q,
    { wx, wy, wz } = s,
    k = h * 0.5;
  const q = [
    x + k * (wx * w + wy * z - wz * y),
    y + k * (wy * w + wz * x - wx * z),
    z + k * (wz * w + wx * y - wy * x),
    w - k * (wx * x + wy * y + wz * z),
  ];
  const n = 1 / Math.hypot(...q);
  s.q = q.map((v) => v * n);
}
// Torque per kilogram, through the chair's own inertia.
function twist(s, tx, ty, tz, h) {
  const m = s.ax;
  for (let i = 0; i < 3; i++) {
    const a = 3 * i,
      t = (m[a] * tx + m[a + 1] * ty + m[a + 2] * tz) * INV[i] * h;
    s.wx += m[a] * t;
    s.wy += m[a + 1] * t;
    s.wz += m[a + 2] * t;
  }
}
// Force at an offset from the centre of mass.
function push(s, fx, fy, fz, ox, oy, oz, h) {
  s.vx += fx * h;
  s.vy += fy * h;
  s.vz += fz * h;
  twist(s, oy * fz - oz * fy, oz * fx - ox * fz, ox * fy - oy * fx, h);
}

// Rolling off an edge leaves a moment to hop all the same.
export function jumpVehicle(s) {
  if (s.state !== "riding" || !(s.grounded || (s.airTime < TUNE.coyote && !s.leapt))) return false;
  const m = s.ax;
  // Release the struts along the chair's own axis, mostly upwards.
  s.vx += m[3] * TUNE.hop * 0.35;
  s.vz += m[5] * TUNE.hop * 0.35;
  s.vy = Math.max(s.vy, 0) * 0.6 + TUNE.hop;
  s.hopped = 0.16;
  s.leapt = true;
  s.grounded = false;
  s.airTime = s.wantHop = s.turned = 0;
  s.hopId = (s.hopId || 0) + 1;
  return true;
}
// Seconds until the wheels meet whatever lies along the flight path.
function timeToLand(s, terrain) {
  for (let t = 0.04; t < 2.4; t += 0.04) {
    const y = s.y + s.vy * t - 0.5 * G * t * t;
    if (y < terrain(s.x + s.vx * t, s.z + s.vz * t) + 0.03) return t;
  }
  return 2.4;
}
// A second press in the air: one full turn, timed to finish before landing.
// Too close to the ground for that, it is kept as the next hop.
export function flipVehicle(s, terrain, throttle = 0, steer = 0) {
  if (s.state !== "riding" || s.grounded || s.trick) return false;
  if (timeToLand(s, terrain) < 0.36) {
    s.wantHop = TUNE.early;
    return false;
  }
  s.vy += TUNE.lift;
  const t = timeToLand(s, terrain);
  const spin = Math.abs(steer) > Math.abs(throttle) + 0.2;
  s.trick = {
    axis: spin ? 3 : 0,
    dir: spin ? Math.sign(steer) : throttle < -0.2 ? -1 : 1,
    left: Math.PI * 2,
    rate: clamp((Math.PI * 2 + 1) / (t - 0.15), 5.2, 15),
    // Seconds in the air when it began, for the camera and the clock.
    room: t,
  };
  return true;
}
export function crashVehicle(s, cause = "Impact") {
  if (s.state !== "riding") return;
  s.state = "fallen";
  s.cause = cause;
  s.crashTimer = 0;
  s.crashId++;
  s.boost = s.braking = false;
}

// Street furniture low enough to stand on carries the chair like the ground.
const shelf = [];
function gather(s, obstacles) {
  shelf.length = 0;
  for (const o of obstacles) {
    if (o.soft || o.loose || o.actor || o.vx !== undefined || o.minY > s.y) continue;
    const top = o.h + (o.terrainOffset === undefined ? 0 : grade(s.x, s.z) - o.terrainOffset);
    if (top > s.y + CLIMB || Math.abs(s.x - o.x) > o.w / 2 + 1.1 || Math.abs(s.z - o.z) > o.d / 2 + 1.1) continue;
    shelf.push({ o, top });
  }
}
function support(terrain, x, z) {
  let h = terrain(x, z);
  for (const { o, top } of shelf) if (top > h && contactAt(x, z, 0.001, o)) h = top;
  return h;
}

// Where a chair set down here stands: on the ground, or on the low step that covers it.
export function footing(terrain, obstacles, x, z) {
  gather({ x, y: terrain(x, z), z }, obstacles);
  return support(terrain, x, z);
}

// Highest point of a rolling tyre over the profile below it. Broken edges are
// located by bisection, so a nosing lifts the wheel along a continuous arc.
const hit = { y: 0, nx: 0, ny: 1, nz: 0, wall: 0, edge: 0, flat: 0, top: 0, at: 0 };
const NEAR = 0.055;
function roll(terrain, x, z, ux, uz, R, level, climb) {
  const h = support(terrain, x, z);
  const slope = (dx, dz) => {
    const a = support(terrain, x + dx * NEAR, z + dz * NEAR) - h,
      b = h - support(terrain, x - dx * NEAR, z - dz * NEAR);
    const p = Math.abs(a) < 0.045,
      q = Math.abs(b) < 0.045;
    return p && q ? (a + b) / (2 * NEAR) : p ? a / NEAR : q ? b / NEAR : 0;
  };
  const g = slope(ux, uz),
    side = slope(-uz, ux);
  const n = 1 / Math.hypot(1, g, side);
  hit.y = hit.flat = h;
  hit.nx = (-g * ux + side * uz) * n;
  hit.nz = (-g * uz - side * ux) * n;
  hit.ny = n;
  hit.wall = hit.edge = 0;
  let before = support(terrain, x - ux * R, z - uz * R);
  for (let i = -1; i < 3; i++) {
    let a = (i - 1) * 0.5 * R,
      b = a + 0.5 * R,
      ha = before,
      hb = i === 0 ? h : support(terrain, x + ux * b, z + uz * b);
    before = hb;
    if (Math.abs(hb - ha - g * (b - a)) < 0.035) continue;
    const low = Math.min(ha, hb),
      mid = low + Math.abs(hb - ha) * 0.5,
      rising = hb > ha;
    for (let k = 0; k < 6; k++) {
      const c = (a + b) / 2,
        hc = support(terrain, x + ux * c, z + uz * c);
      if (hc > mid === rising) {
        b = c;
        hb = hc;
      } else {
        a = c;
        ha = hc;
      }
    }
    if (Math.abs(hb - ha) < 0.028) continue;
    const top = Math.max(ha, hb);
    if (top - level > climb) {
      if (rising && b > -0.02) hit.wall = 1;
      continue;
    }
    // Nosings are chipped and worn, each tyre meets its own a little sooner or
    // later: that is what sets a chair going straight up them swaying.
    const d = (rising ? b : a) + 0.03 * wear(x, z, top),
      lift = Math.sqrt(Math.max(0, R * R - d * d)),
      y = top + lift - R;
    if (y > hit.y) {
      hit.y = y;
      hit.nx = (-ux * d) / R;
      hit.nz = (-uz * d) / R;
      hit.ny = lift / R;
      hit.edge = 1;
      hit.top = top;
      hit.at = d;
    }
  }
  // Never lean on an edge so far that the tyre has no way left to point.
  if (hit.ny < STEEPEST) {
    const k = Math.sqrt(1 - STEEPEST * STEEPEST) / (Math.hypot(hit.nx, hit.nz) || 1);
    hit.nx *= k;
    hit.nz *= k;
    hit.ny = STEEPEST;
  }
  return hit;
}
const STEEPEST = 0.2;

function strut(s, i, terrain, com, h, pace) {
  const W = WHEELS[i],
    w = s.wheels[i],
    m = s.ax;
  const ly = W.r - COM.y,
    lz = W.z - COM.z;
  const ox = m[0] * W.x + m[3] * ly + m[6] * lz,
    oy = m[1] * W.x + m[4] * ly + m[7] * lz,
    oz = m[2] * W.x + m[5] * ly + m[8] * lz;
  const x = com[0] + ox,
    y = com[1] + oy,
    z = com[2] + oz;
  const vx = s.vx + s.wy * oz - s.wz * oy,
    vy = s.vy + s.wz * ox - s.wx * oz,
    vz = s.vz + s.wx * oy - s.wy * ox;
  const v = Math.hypot(vx, vz);
  // It meets the ground the way it travels; at a crawl, the way the chair points.
  const go = smooth((v - 0.3) / 1.2),
    ahead = vx * m[6] + vz * m[8] < 0 && v > 0.3 ? -1 : 1;
  let ux = mix(m[6] * ahead, vx / (v || 1), go),
    uz = mix(m[8] * ahead, vz / (v || 1), go);
  const L = Math.hypot(ux, uz) || 1;
  ux /= L;
  uz /= L;
  // Steps are measured from where this tyre last stood, or from where it hangs
  // once it has left the ground for good: a tyre that only skips cannot cheat.
  const hang = y - W.r;
  w.loose = w.contact ? 0 : w.loose + h;
  const level = w.step === undefined || w.loose > 0.08 ? hang : w.contact ? w.step : Math.max(w.step, hang);
  // A wheel climbs by rolling. Pushed sideways it jams against the edge until the
  // strain has worked it round. The tallest steps need a run at them.
  const cos = Math.cos(w.turn),
    sin = Math.sin(w.turn),
    along = Math.abs(ux * (m[6] * cos + m[0] * sin) + uz * (m[8] * cos + m[2] * sin)),
    rolls = mix(0.35 + 0.65 * smooth((along - 0.35) / 0.4), 1, w.jam),
    climb = mix(STAND, CLIMB, smooth((v - 2.2) / 1.8)) * rolls;
  const c = roll(terrain, x, z, ux, uz, W.reach * rolls, level, climb);
  w.jam = c.wall && s.push > 1 ? Math.min(1, w.jam + h / 0.3) : Math.max(0, w.jam - 1.5 * h);
  if (c.wall && v > 0.01) {
    // A face too tall for the tyre stops that corner and turns the chair.
    const into = vx * ux + vz * uz;
    if (into > 0) {
      const lever = oz * ux - ox * uz;
      const j = (into * 1.02) / (1 + lever * lever * INV[1]);
      s.vx -= ux * j;
      s.vz -= uz * j;
      s.wy = clamp(s.wy - lever * j * INV[1], Math.min(s.wy, -MOST_SLEW), Math.max(s.wy, MOST_SLEW));
      if (into > 1.4) struck(s, into, W.x);
      if (into > TUNE.wall) crashVehicle(s, "Wall");
    }
  }
  let ground = c.y;
  // The tyre is inside a wall: hold the last good footing.
  if (c.flat - level > climb + 0.03) {
    ground = w.from ?? hang;
    c.nx = c.nz = c.edge = 0;
    c.ny = 1;
  } else if (!c.edge) w.step = c.flat;
  else if (w.contact && c.at > 0 && c.top - level > 0.025) {
    nosing(s, terrain, W, x + ux * c.at, z + uz * c.at, c.top - level, vx, vz, ox, oy, oz);
    w.step = c.top;
  } else if (c.at <= 0) w.step = c.top;
  ground += pace * bumps(w.ground, x, z);
  // The carcass swallows the first of a hard edge, so a kerb nudges, not throws.
  if (w.from !== undefined) ground = Math.min(ground, w.from + 5.5 * h + Math.max(0, -vy) * h);
  const travel = (ground + W.r - y) / Math.max(0.35, m[4]);
  w.load = 0;
  w.grab = 1;
  w.contact = travel > -W.sag && m[4] > 0.12 && !(s.hopped > 0);
  if (!w.contact) {
    w.travel = Math.max(-0.062, follow(w.travel, clamp(travel, -0.062, 0.12), 26, h));
    w.from = undefined;
    return 0;
  }
  w.from = ground;
  w.travel = clamp(travel, -0.062, 0.125);
  const { nx, ny, nz, edge } = c;
  const closing = -(vx * nx + vy * ny + vz * nz);
  // A bar ties each pair of arms together, so the chair leans less than it dips.
  const bar = 0.04 * W.k * (w.travel - s.wheels[i ^ 1].travel);
  // The dampers let the arms fold and hold them back on the way out, so a
  // landing is one squash.
  let N = W.k * (travel + W.sag) + bar + clamp(closing * W.c * (closing > 0 ? 1 : 2.4), -W.k * 0.09, W.k * 0.09);
  // The bump stop is rubber: firm going in, slow coming back out.
  // Taken where it will be by the end of this step, or a hard landing goes through.
  const deep = travel + Math.max(0, closing - 3) * h;
  if (deep > 0.07) N += W.k * (closing > 0 ? 10 : 1.2) * (deep - 0.07) + Math.max(0, closing) * W.c * 3.2;
  N = Math.min(Math.max(0, N), 120);
  w.load = N;
  // The tread scrabbles at a nosing until it has folded round it, then it bites.
  let soft = 1;
  if (edge) {
    w.chew = Math.min(1, w.chew + (Math.abs(w.slipLong) * h) / 0.35);
    w.grab = mix(TUNE.bite[0], TUNE.bite[1], w.chew) * (1 + 0.2 * wear(x + 7, z, c.top));
    soft = mix(TUNE.soft[0], TUNE.soft[1], w.chew);
  } else w.chew = Math.max(0, w.chew - 5 * h);
  w.nx = nx;
  w.ny = ny;
  w.nz = nz;
  w.ox = ox;
  w.oy = oy;
  w.oz = oz;
  push(s, N * nx * soft, N * ny, N * nz * soft, ox, oy * 0.55, oz, h);
  return N;
}

// A tyre runs into the edge of a step. Part of its speed towards the riser is
// lost there and then, more on a tall step than on one the carcass can swallow,
// and that corner of the chair is held back and thrown up. Which corner comes
// first, and how fast, is all that makes one climb different from the next.
const SWALLOW = 0.035;
const MOST_SLEW = 3; // The most one wheel can throw the nose round, rad/s.
function nosing(s, terrain, W, x, z, rise, vx, vz, ox, oy, oz) {
  // The way the riser faces, from the ground around the spot.
  let rx = 0,
    rz = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4,
      y = support(terrain, x + Math.sin(a) * 0.06, z + Math.cos(a) * 0.06);
    rx -= Math.sin(a) * y;
    rz -= Math.cos(a) * y;
  }
  const n = Math.hypot(rx, rz);
  if (n < 1e-3) return;
  rx /= n;
  rz /= n;
  const into = -(vx * rx + vz * rz);
  if (into <= 0) return;
  const lift = 1 - Math.max(0, rise - SWALLOW) / W.reach,
    steep = 1 - lift * lift,
    // A slow tyre folds round the edge, a fast one is slammed against it.
    j = ((into * into) / (into + 5)) * steep * TUNE.loss[W.r < 0.15 ? 1 : 0],
    was = s.wy;
  push(s, rx * j, (0.4 * j) / (1 + 1.5 * j), rz * j, ox, oy * 0.1, oz, 1);
  s.wy = was + clamp((s.wy - was) * 2.2, -MOST_SLEW, MOST_SLEW);
  s.rattle = Math.min(1, s.rattle + 2.5 * rise);
  // The castors carry less, so theirs is the softer of the two knocks.
  struck(s, into * Math.sqrt(steep) * (W.r < 0.15 ? 0.7 : 1), W.x);
}

// A tyre knocked against a kerb or a step: how hard in m/s, and a new number for
// every knock. Two tyres meeting the same edge together make one, the harder.
// `strikeX` is how far to the left of the middle it was.
function struck(s, speed, x) {
  if (s.strikeAge < 0.02) {
    s.strike = Math.max(s.strike, speed);
    s.strikeX = (s.strikeX + x) / 2;
    return;
  }
  s.strikeAge = 0;
  s.strike = speed;
  s.strikeX = x;
  s.strikeId++;
}
// The same for a wall or an object the chair ran into.
function bumped(s, speed) {
  if (s.bumpAge < 0.12) return;
  s.bumpAge = 0;
  s.bump = speed;
  s.bumpId++;
}

// What the two motors are asked for. A motor pulls until its back-EMF or its
// tyre gives out, and brakes harder than it pulls. `apart` is how much more the
// right one should push to turn the chair: that comes first, speed second.
const asked = [0, 0];
function split(s, pull, apart, [most, fades, none]) {
  const [right, left] = s.wheels;
  const limit = (w, way) => {
    const drives = w.rim * way >= 0,
      motor = drives ? (most / 2) * 1.35 * clamp((none - Math.abs(w.rim)) / (none - fades), 0, 1) : TUNE.brake * 0.7;
    return w.load ? way * Math.min(motor + s.push / 2, w.load * w.mu * w.grab * 1.05) : 0;
  };
  const fit = (w, f) => clamp(f, limit(w, -1), limit(w, 1));
  // On steps one of the two is always in the air and the other has to climb, so
  // the turn may not take its pull away.
  const strict = 1 - 0.9 * s.rattle;
  apart *= strict;
  let r = fit(right, (pull + apart) / 2),
    l = fit(left, (pull - apart) / 2);
  // One tyre at its limit: the other makes up the turn.
  r = fit(right, mix(r, l + apart, strict));
  l = fit(left, mix(l, r - apart, strict));
  asked[0] = r;
  asked[1] = l;
  return asked;
}

const LET_GO = { throttle: 0, steer: 0 }; // The stick after a fall: the motors brake.
const power = [0, 0, 0];

// The rider's stick becomes one pull per motor, the motors turn the tyres, and
// the tyres move the chair. Between stick and motors sits the driving assist,
// which can only ask the motors for more or less, like the gyro module of a
// real power chair:
//  - pulling away with the stick over, it opens the circle so the chair gathers
//    speed; the turn asked for then grows a little past what the grip can
//    follow, so a held turn becomes a slide by itself;
//  - it catches the nose at an angle the ground decides (small on dry stone,
//    wide in the rain) that grows as the stick is held, with boost and with a
//    dab of brake, and overdrives the motors so that sliding costs little speed;
//  - when the stick is let go it lines the chair up with its path;
//  - knocked about by steps, it brings the nose back to where it was pointed;
//  - it keeps the motors from spinning or locking the tyres more than helps.
function drive(s, input, h) {
  const m = s.ax,
    [right, left] = s.wheels;
  const fl = Math.hypot(m[6], m[8]) || 1,
    fx = m[6] / fl,
    fz = m[8] / fl;
  const stick = clamp(input.throttle || 0, -1, 1),
    steer = clamp(input.steer || 0, -1, 1),
    turning = s.wx * m[3] + s.wy * m[4] + s.wz * m[5];
  // Sideways is measured between the drive tyres: the back may swing.
  const forward = s.vx * fx + s.vz * fz + s.vy * m[7] * 0.5,
    side = s.vx * fz - s.vz * fx + turning * LEVER,
    speed = Math.hypot(forward, side);
  s.boost = !!input.boost && stick > 0;
  s.boostAge = s.boost ? s.boostAge + h : 0;
  const load = right.load + left.load,
    share = right.load / (load || 1),
    loose = mix(left.ground.loose, right.ground.loose, share),
    slick = (1 - loose) * clamp(1 - mix(left.mu, right.mu, share) / TUNE.grip, 0, 1);
  // What the ground pushes the chair with, along its heading: gravity on a slope.
  let tug = 0;
  for (const w of s.wheels) if (w.load) tug += w.load * (w.nx * fx + w.nz * fz);
  s.tug = follow(s.tug, clamp(tug, -4, 4), 25, h);
  s.rattle *= Math.exp(-h * 2.2);

  // Speed. The motors pull up to it gently and fade out before the stand. Let
  // go, the chair rolls on, and brakes itself where the street would run away.
  const target = stick > 0 ? (s.boost ? TUNE.boost : TUNE.cruise) * stick : TUNE.reverse * stick,
    pace = mix(forward, Math.sign(forward) * speed, s.drift),
    crawl = 1 - smooth((Math.abs(forward) - 1.5) / 3),
    motor = s.boost ? TUNE.surge : TUNE.pull;
  // Cornering hard, the motors may run past their rating to carry the speed;
  // some of it is left as a push out of the bend.
  const heavy = Math.max(s.drift, 0.85 * smooth(Math.abs(s.sideForce) / 9));
  s.flow = heavy > s.flow ? heavy : follow(s.flow, heavy, 1.8, h);
  power[0] = motor[0] * (1 + 0.6 * s.flow);
  power[1] = motor[1] + 6 * s.flow;
  power[2] = motor[2] + 9 * s.flow;
  s.braking = forward * stick < 0 && Math.abs(forward) > 0.25;
  const ahead = Math.abs(pace) - Math.abs(target);
  let wanted;
  if (s.braking) wanted = -Math.sign(forward) * Math.min(TUNE.brake * (1 - 0.45 * s.drift), Math.abs(target - forward) * 7);
  else if (!stick) {
    const run = Math.min(4.4, s.tug * Math.sign(forward) + 0.7);
    wanted = clamp(-forward * 1.1, -1, 1) * mix(Math.max(TUNE.coast[0], run), TUNE.coast[1], crawl);
  } else if (ahead > 0) wanted = -Math.sign(forward) * ahead * 0.12;
  else wanted = clamp((target - pace) * 2.4, -power[0], power[0]);
  // Torque builds while an edge holds the chair back.
  const stalled = stick && !s.braking && s.accel * stick < Math.abs(wanted) * 0.3 && speed < 5 && s.drift < 0.2;
  s.push = stalled ? Math.min(TUNE.strain, s.push + h * 11) : Math.max(0, s.push - h * 7);
  s.drive = follow(s.drive, wanted + s.push * Math.sign(stick), s.braking ? 28 : 20, h);
  // Standing still, the brakes click on and hold the chair on a street.
  const park = !stick && !steer && speed < 0.12 && Math.abs(turning) < 0.12 && Math.abs(s.tug) < HOLD;
  let pull = s.drive - (stick ? 0 : s.tug * crawl);
  // Turning on the spot, the drive axle stays on that spot, on a slope as well.
  const ax = s.x + fx * AXLE,
    az = s.z + fz * AXLE;
  if (!stick && (steer || Math.abs(turning) > 0.2) && speed < 1.2) pull -= clamp(((ax - s.pin[0]) * fx + (az - s.pin[1]) * fz) * 14, -4, 4);
  else s.pin = [ax, az];

  // Turn.
  const grip = right.load * right.mu * right.grab + left.load * left.mu * left.grab;
  s.hold = follow(s.hold, grip, grip > s.hold ? 40 : 14, h);
  // Keep a little grip in hand for steering, except where wheelspin is the fun.
  const spare = s.hold * (0.88 + 0.3 * loose + 0.4 * s.drift + 0.06 * s.push + 0.3 * s.rattle);
  pull = clamp(pull, -spare, spare);
  const nose = speed > 0.8 ? Math.atan2(-side, Math.abs(forward)) : 0,
    sliding = smooth((Math.abs(nose) - 0.14) / 0.16) * smooth((speed - 2.5) / 2);
  s.drift = load ? follow(s.drift, sliding, 20, h) : s.drift;
  s.held = steer * s.held < 0 || Math.abs(steer) < 0.3 ? 0 : s.held + h * Math.sign(steer);
  const age = Math.abs(s.held),
    dab = stick < 0 && forward > 4 && Math.abs(steer) > 0.4;
  s.urge = follow(s.urge, dab || s.boost ? 1 : s.drift > 0.3 && steer ? s.urge : 0, dab ? 12 : 5, h);
  // The stick reads the other way once the chair backs up, not before.
  const sense = Math.abs(forward) > 0.6 ? Math.sign(forward) : stick ? Math.sign(stick) : Math.abs(forward) > 0.1 ? Math.sign(s.way) : 1;
  s.way = follow(s.way, sense, 10, h);
  const open = Math.max(0, stick) * (1 - smooth((speed - 5) / 3.5)) * (1 - smooth((age - 1.2) / 0.8)),
    low = mix(mix(TUNE.pivot, TUNE.steerLow, smooth((speed - 1.5) / 3)), 1.6, open),
    eager = mix(TUNE.eager * (1 + 0.3 * s.urge), 0.45, open),
    fastest = low / Math.hypot(1, (low * speed) / (eager * s.hold + 0.5)),
    // A slide that eats its own speed is flattened until the motors can feed it.
    carried = stick > 0 ? mix(TUNE.flat, 1, smooth((speed / target - 0.45) / 0.4)) : 1,
    angle = steer * (TUNE.slide + 0.18 * loose + 0.43 * slick) * (0.82 + 0.3 * smooth(age / 2.4)) * (1 + 0.22 * s.urge) * (0.8 + 0.2 * Math.abs(stick)) * carried;
  let turn = eased(s, steer * fastest * s.way, speed, h);
  if (forward > 2) {
    const caught = lead(s, forward, side, angle, 4.5),
      kept = lead(s, forward, side, angle, mix(3.4, 1.9, Math.max(loose, slick * 1.6)));
    turn = mix(steer ? (steer > 0 ? Math.min(turn, Math.max(caught, 0)) : Math.max(turn, Math.min(caught, 0))) : 0, kept, s.drift);
    // Let go: the nose falls back in line with the path, and the pull to the
    // side goes with it.
    s.turned0 = Math.max(Math.abs(steer), s.turned0 * Math.exp(-h * 6));
    const let_go = s.turned0 > 0.06 ? smooth((0.85 - Math.abs(steer) / s.turned0) / 0.35) : 0;
    turn = mix(turn, lead(s, forward, side, angle, mix(28, 5 - 2.6 * Math.max(loose, slick * 1.6), Math.max(s.drift, loose, slick * 1.6))), let_go);
  }
  let yaw = 0;
  // On steps the wheels are knocked aside one by one. The rider remembers where
  // the climb was going through a hard blow and through a stall.
  const heading = Math.atan2(fx, fz),
    off = Math.atan2(Math.sin(s.aim - heading), Math.cos(s.aim - heading));
  if (steer || s.rattle < 0.015 || Math.abs(off) > 1.3) s.aim = heading;
  else turn += clamp(off * 3, -1.4, 1.4) * smooth(s.rattle * 3);
  // Wedged across a step and going nowhere, the rider rocks the stick.
  s.wedged = stalled && speed < 0.25 && Math.abs(s.roll) + Math.abs(s.pitch) > 0.08 ? s.wedged + h : Math.max(0, s.wedged - h);
  if (!steer && s.wedged > 0.6) turn += 1.6 * Math.sin((s.wedged - 0.6) * 5);
  // Tyres wedged against a nosing also hold the chair by themselves.
  yaw += (turn - turning) * s.rattle * TUNE.steady / INV[1];
  // The tyres that corner stand ahead of the weight, so in a bend they pull the
  // nose further in. The motors take most of that back and leave a little wag.
  const pulled = s.sideForce * LEVER,
    spared = pulled * TUNE.spare * smooth((speed - 1.5) / 3);
  s.wag = follow(s.wag, (pulled - spared) * TUNE.counter, 40, h);
  yaw -= spared;
  const [rp, lp] = split(s, pull, (((turn - turning) * 13) / INV[1] - s.wag) / TRACK, power);

  // Slip the motors may cause: near the tyre's best on hard ground, more in a
  // slide to carry it, and stones fly when power meets gravel or a nosing.
  const most = 0.35 + (0.08 + 0.2 * loose) * speed + s.drift * (1 + 0.8 * Math.abs(side)) + loose * (s.boost ? 5 : 1.5) + s.rattle * 2.5;
  let sx = 0,
    sy = 0,
    sz = 0;
  s.wheels.forEach((w, i) => {
    if (!w.load) return idle(w, i, forward, stick, h);
    // The wheel's own directions on the slope it stands on: ahead is square to
    // its axle, so against a riser it points straight up.
    const rise = -fx * w.nx - fz * w.nz,
      n = 1 / Math.hypot(w.ny, rise),
      tx = fx * w.ny * n,
      ty = rise * n,
      tz = fz * w.ny * n;
    const lx = w.ny * tz - w.nz * ty,
      ly = w.nz * tx - w.nx * tz,
      lz = w.nx * ty - w.ny * tx;
    const vx = s.vx + s.wy * w.oz,
      vz = s.vz - s.wy * w.ox,
      vt = vx * tx + s.vy * ty + vz * tz,
      vl = vx * lx + s.vy * ly + vz * lz;
    if (i < 2) {
      const lean = m[0] * w.nx + m[1] * w.ny + m[2] * w.nz;
      drivenTyre(w, vt, vl + 0.1 * lean * Math.abs(vt), w.load, i ? lp : rp, ROTOR, most, park, h);
      const drag = (w.load / G) * (TUNE.rolling + w.drag) * clamp(vt * 4, -1, 1);
      w.fx -= drag;
    } else {
      const { x, z } = WHEELS[i],
        // Road shake, and the slack in the bearing that picks a side when the
        // wheel is pushed exactly backwards.
        nudge = 0.009 * w.load * w.ground.rough * Math.sin(w.px * 17 + w.pz * 19 + i) * clamp(speed, 0, 3) + (vt * Math.cos(w.turn) < -0.05 ? 0.0012 * Math.sign(x * z) : 0);
      casterTyre(w, vt, vl, turning, w.load, nudge, h);
    }
    w.roll = vt;
    const X = w.fx * tx + w.fy * lx,
      Y = w.fx * ty + w.fy * ly,
      Z = w.fx * tz + w.fy * lz;
    sx += X;
    sy += Y;
    sz += Z;
    yaw += w.oz * X - w.ox * Z;
  });
  // The path's own turn rate, for the assist to follow.
  s.bend = speed > 1 ? follow(s.bend, (s.vz * sx - s.vx * sz) / (speed * speed), 22, h) : 0;
  const thrust = sx * fx + sz * fz;
  s.sideForce = sx * fz - sz * fx;
  const air = TUNE.drag * speed;
  s.vx += (sx - air * s.vx) * h;
  s.vy += sy * h;
  s.vz += (sz - air * s.vz) * h;
  // Weight transfer. The arms push down as the motors pull and the rider leans
  // into the bend, so less of it reaches the springs than the height suggests:
  // the inner tyre goes light, and stays down to help.
  s.lean = follow(s.lean, clamp(s.sideForce, -14, 14) * (1 - 0.5 * s.drift), 9, h);
  const P = -thrust * (thrust * forward > 0 && stick ? 0.1 : 0.08 * Math.min(1, 0.3 + speed)),
    R = s.lean * 0.19;
  twist(s, P * m[0] + R * fx + yaw * m[3], P * m[1] + yaw * m[4], P * m[2] + R * fz + yaw * m[5], h);
  s.slip = Math.max(0, Math.abs(side) - 0.1 * Math.abs(forward));
}
// A wheel off the ground: the motor spins it up, a caster just runs down.
function idle(w, i, forward, stick, h) {
  w.fx = w.fy = w.ux = w.uy = 0;
  w.rim = i < 2 ? follow(w.rim, stick ? forward + stick * 4 : w.rim * 0.9, 6, h) : w.rim * Math.exp(-h * 0.8);
  w.roll = i < 2 ? forward : w.rim;
  w.swing *= Math.exp(-h * 5);
  w.turn += w.swing * h;
}
// A turn on the spot or at walking pace starts and ends gently, over about half a
// second. At speed the chair answers at once.
function eased(s, turn, speed, h) {
  const quick = smooth((speed - 1.2) / 2.3),
    k = mix(TUNE.ease, 40, quick);
  // Critically damped, solved for the end of the step.
  s.surge = (s.surge + k * k * h * (turn - s.ease)) / (1 + 2 * k * h + k * k * h * h);
  s.ease += s.surge * h;
  return mix(s.ease, turn, quick);
}
// Yaw rate that carries the nose to `angle` off the line of travel and keeps it
// there while the path itself bends. Well past the angle it pulls harder.
function lead(s, forward, side, angle, keen) {
  const now = Math.atan2(-side, Math.abs(forward)),
    off = angle - now,
    wild = 1 + 1.5 * smooth((Math.abs(now) - Math.abs(angle) - 0.12) / 0.25);
  return clamp((s.grounded ? s.bend : 0) + off * keen * wild, -2.5, 2.5);
}

// The rider's balance. On the ground it only catches a tip; in the air it
// brings the wheels back under the chair unless a flip is held.
function balance(s, input, terrain, h) {
  const m = s.ax;
  let tx = 0,
    ty = 1,
    tz = 0;
  if (s.grounded) s.trick = null;
  if (s.trick) {
    const { axis, dir, rate } = s.trick;
    const now = s.wx * m[axis] + s.wy * m[axis + 1] + s.wz * m[axis + 2];
    s.trick.left -= now * dir * h;
    // Ease out over the last quarter turn so the wheels arrive level.
    const ease = clamp(s.trick.left / 0.8, 0.15, 1);
    const kick = (rate * dir * ease - now) * (1 - Math.exp(-h * 60));
    s.wx += m[axis] * kick;
    s.wy += m[axis + 1] * kick;
    s.wz += m[axis + 2] * kick;
    if (s.trick.left < (axis ? 0.1 : 0.3)) {
      if (axis) s.wy *= 0.15;
      s.trick = null;
      s.stunt = axis ? "spin" : "flip";
    } else if (!axis) return;
  } else if (!s.grounded && s.airTime > 0.05) {
    // A little steering in the air: the nose leads, the path bends after it,
    // and both line up again in time for the wheels.
    const fl = Math.hypot(m[6], m[8]) || 1,
      fx = m[6] / fl,
      fz = m[8] / fl,
      forward = s.vx * fx + s.vz * fz,
      side = s.vx * fz - s.vz * fx,
      steer = clamp(input.steer || 0, -1, 1);
    s.vx += steer * 2.4 * fz * h;
    s.vz -= steer * 2.4 * fx * h;
    const want = forward > 2 ? lead(s, forward, side, steer * 0.5, 3) : steer * 2.4,
      now = s.wx * m[3] + s.wy * m[4] + s.wz * m[5],
      kick = (want - now) * (1 - Math.exp(-h * 6));
    s.wx += m[3] * kick;
    s.wy += m[4] * kick;
    s.wz += m[5] * kick;
  }
  const look = s.grounded ? 0.05 : 0.25,
    x = s.x + s.vx * look,
    z = s.z + s.vz * look,
    e = 0.5;
  // Steps are felt as the slope they add up to.
  const [gx, gz] = [(terrain(x + e, z) - terrain(x - e, z)) / (2 * e), (terrain(x, z + e) - terrain(x, z - e)) / (2 * e)].map(
    (g, k) => (s.slope[k] = Math.abs(g) < 0.8 ? follow(s.slope[k], g, s.grounded ? 9 : 40, h) : 0)
  );
  {
    const n = 1 / Math.hypot(1, gx, gz);
    tx = -gx * n;
    ty = n;
    tz = -gz * n;
  }
  let cx = m[4] * tz - m[5] * ty,
    cy = m[5] * tx - m[3] * tz,
    cz = m[3] * ty - m[4] * tx;
  const dot = m[3] * tx + m[4] * ty + m[5] * tz,
    sine = Math.hypot(cx, cy, cz),
    tilt = Math.atan2(sine, dot);
  if (sine < 1e-4) return;
  cx /= sine;
  cy /= sine;
  cz /= sine;
  const spin = s.wx * cx + s.wy * cy + s.wz * cz;
  let kick;
  if (s.grounded) {
    // The rider leans into a climb and back on the way down, or the chair would
    // go over backwards on the great stairs.
    const lean = G * RIDER * clamp((gx * m[6] + gz * m[8]) / 0.42, -1, 1);
    twist(s, m[0] * lean, m[1] * lean, m[2] * lean, h);
    // Among steps the chair is left to rear and lurch; only a real tip is caught.
    const free = 0.12 + 0.12 * s.rattle;
    kick = Math.max(0, tilt - free) * 130 - spin * (tilt > free ? 13 : 7 - 3 * s.rattle);
  }
  else {
    // The nearer the ground, the harder the rider brings the wheels under.
    const late = 1 + 1.6 * smooth((0.42 - s.landIn) / 0.3);
    kick = clamp(tilt, 0, 1.2) * 26 * late - spin * 7.5 * Math.sqrt(late);
  }
  s.wx += cx * kick * h;
  s.wy += cy * kick * h;
  s.wz += cz * kick * h;
  if (!s.grounded) {
    // Roll and tumble left over from the lip fade; the heading keeps turning.
    const keep = Math.exp(-h * 2.2),
      up = s.wx * m[3] + s.wy * m[4] + s.wz * m[5];
    s.wx = (s.wx - m[3] * up) * keep + m[3] * up;
    s.wy = (s.wy - m[4] * up) * keep + m[4] * up;
    s.wz = (s.wz - m[5] * up) * keep + m[5] * up;
  }
}

// Tray, footplate and backrest slide on whatever the wheels straddle.
function hull(s, terrain, com, h) {
  const m = s.ax;
  let touch = 0,
    body = false;
  for (const [x, y, z, upper] of HULL) {
    if (upper && m[4] > 0.8) continue;
    const ly = y - COM.y,
      lz = z - COM.z;
    const ox = m[0] * x + m[3] * ly + m[6] * lz,
      oy = m[1] * x + m[4] * ly + m[7] * lz,
      oz = m[2] * x + m[5] * ly + m[8] * lz;
    const floor = support(terrain, com[0] + ox, com[2] + oz),
      deep = floor - com[1] - oy;
    if (deep <= 0 || deep > 0.45) continue;
    const vx = s.vx + s.wy * oz - s.wz * oy,
      vy = s.vy + s.wz * ox - s.wx * oz,
      vz = s.vz + s.wx * oy - s.wy * ox;
    const N = clamp(Math.min(deep, 0.09) * 520 - vy * 7, 0, 70);
    const v = Math.hypot(vx, vz),
      f = Math.min(N * (upper ? 0.42 : 0.13), v / h / 8) / (v || 1);
    push(s, -vx * f, N, -vz * f, ox, oy, oz, h);
    touch += N;
    body ||= !!upper;
  }
  s.scrape = follow(s.scrape, touch > 1 ? 1 : 0, 14, h);
  return body;
}

// Answer to touching something at (ox, oz) from the chair's origin, with the
// normal pointing back at the chair. The push acts at that very point, so a
// hit on a corner turns the chair and a glancing one slides along and scrapes.
const answer = { speed: 0, blow: 0 };
function strike(s, nx, nz, ox, oz, share = 1, wx = 0, wz = 0) {
  const vx = s.vx + s.wy * oz - wx,
    vz = s.vz - s.wy * ox - wz;
  const speed = -(vx * nx + vz * nz);
  answer.speed = answer.blow = 0;
  if (speed <= 0) return answer;
  const lever = oz * nx - ox * nz,
    hit = (share * speed) / (1 + lever * lever * SPIN),
    blow = hit * (1 + 0.06 * smooth((speed - 1.5) / 5));
  // Friction acts along the wall, never more than it takes to stop sliding. It
  // is taken at the centre: at the corner it would pin the nose to the wall.
  const along = (s.vz - wz) * nx - (s.vx - wx) * nz,
    grip = clamp(-along, -RUB * blow, RUB * blow);
  s.vx += nx * blow - nz * grip;
  s.vz += nz * blow + nx * grip;
  s.wy = clamp(s.wy + lever * blow * SPIN, -5, 5);
  if (Math.abs(along) > 2 && blow > 0.02) s.scrape = Math.max(s.scrape, 0.6);
  // What the seat belt feels: the body goes on while the chair stops.
  if (blow > 0.3) {
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw),
      gx = nx * blow - nz * grip,
      gz = nz * blow + nx * grip;
    s.jolt += gx * fx + gz * fz;
    s.knock = clamp(s.knock + (gx * fz - gz * fx) * 4, -24, 24);
  }
  if (speed > 1.2) bumped(s, speed);
  answer.speed = speed;
  answer.blow = hit;
  return answer;
}

// Everything the chair could reach while it moves `run` metres.
const close = [];
const heightOf = (s, o) => (o.h ?? 35) + (o.terrainOffset === undefined ? 0 : grade(s.x, s.z) - o.terrainOffset);
function around(s, obstacles, run) {
  close.length = 0;
  for (const o of obstacles) {
    if (o.soft || o.loose || Math.abs(s.x - o.x) > o.w / 2 + 0.75 + run || Math.abs(s.z - o.z) > o.d / 2 + 0.75 + run) continue;
    // Wheels climb what they can and roll over what is low enough.
    const step = o.actor || o.vx !== undefined ? 0.02 : CLIMB;
    if (s.y < heightOf(s, o) - step && s.y + 1.56 > (o.minY ?? -35)) close.push(o);
  }
}

// Walk through the step in short strides and stop each one where the outlines
// meet, so nothing is skipped at speed and every normal is the first one met.
const STRIDE = 0.05,
  SLOP = 0.002;
function collide(s, x, z, obstacles, dt) {
  let dx = s.x - x,
    dz = s.z - z;
  const run = Math.hypot(dx, dz);
  s.jolt = 0;
  around(s, obstacles, run);
  if (!close.length) return void (s.stuck = 0);
  const fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw),
    n = Math.max(1, Math.ceil(run / STRIDE));
  s.x = x;
  s.z = z;
  let deep = 0,
    touched = false;
  for (let i = 0; i < n; i++) {
    s.x += dx / n;
    s.z += dz / n;
    for (let pass = 0; pass < 4; pass++) {
      deep = 0;
      for (const o of close) {
        const c = chairContact(s, o, fx, fz, heightOf(s, o));
        if (!c) continue;
        const { nx, nz, depth } = c;
        deep = Math.max(deep, depth);
        s.x += nx * Math.max(0, depth - SLOP);
        s.z += nz * Math.max(0, depth - SLOP);
        const into = dx * nx + dz * nz;
        if (into < 0) {
          dx -= into * nx;
          dz -= into * nz;
        }
        touch(s, o, c);
        touched ||= !o.actor;
      }
      if (deep < 2 * SLOP) break;
    }
  }
  if (touched) followWall(s, fx, fz, dt);
  // Wedged between things that will not give: the ride is put right elsewhere.
  s.stuck = deep > 0.06 ? s.stuck + dt : 0;
}
// The casters swing round and the nose comes with them, until the chair runs
// along what it touches instead of crabbing with a corner against it.
function followWall(s, fx, fz, dt) {
  const ahead = s.vx * fx + s.vz * fz,
    side = s.vx * fz - s.vz * fx;
  const off = Math.atan2(side * Math.sign(ahead), Math.abs(ahead)),
    keen = 14 * smooth((Math.abs(ahead) - 0.5) / 0.8);
  s.wy += (clamp(off * 9, -2.5, 2.5) - s.wy) * (1 - Math.exp(-dt * keen));
}
function touch(s, o, { nx, nz, x, z }) {
  // People give way, walls do not.
  const { speed, blow } = strike(s, nx, nz, x, z, o.actor ? 0.3 : 1, o.vx, o.vz);
  if (!speed) return;
  o.onContact?.(speed, nx, nz);
  // The struts take the hit too: the nose dives, or the tray trips over a ledge.
  const trip = clamp((heightOf(s, o) - s.y < 0.7 ? 0.7 : 0.36) * blow, 0, 2.4) * (s.grounded ? 1 : 0.4);
  s.wx -= nz * trip;
  s.wz += nx * trip;
  if (blow > (o.vx !== undefined ? 11 : TUNE.wall)) crashVehicle(s, o.label || "Collision");
}

// What each tyre does to the ground, for the dust, the spray and the marks:
// where it stands (px, py, pz), how fast the rubber slides over it along and
// across the tyre (m/s), the power lost in the slide (W per kilo of chair) and
// the ground it is on. Worked out with the forces, in tyre.js.
function patches(s) {
  const m = s.ax;
  s.wheels.forEach((w, i) => {
    const W = WHEELS[i];
    w.px = s.x + m[0] * W.x + m[6] * W.z;
    w.py = s.y + m[1] * W.x + m[7] * W.z + w.travel;
    w.pz = s.z + m[2] * W.x + m[8] * W.z;
    if (!w.load) w.slipLong = w.slipLat = w.work = 0;
    w.spin = i < 2 ? w.rim - w.roll : 0;
  });
}
export function stepVehicle(s, input, dt, terrain, obstacles = []) {
  const n = 2,
    h = dt / n;
  s.bumpAge += dt;
  s.strikeAge += dt;
  const riding = s.state === "riding";
  if (!riding) s.crashTimer += dt;
  const vy0 = s.vy,
    x0 = s.x,
    z0 = s.z,
    v0 = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  let landing = null;
  s.wantHop = Math.max(0, s.wantHop - dt);
  s.landIn = s.grounded ? Infinity : timeToLand(s, terrain);
  gather(s, obstacles);
  const thrown = [s.vx, s.vy, s.vz];
  // Every tyre finds its own ground: one may be on the lawn, the next on the path.
  const pace = Math.hypot(s.vx, s.vz);
  s.wheels.forEach((w, i) => lay(w, input.under ? input.under(w.px, w.py, w.pz) : input.surface, pace, TUNE.grip, WHEELS[i].load));
  for (let k = 0; k < n; k++) {
    const m = axes(s);
    const com = [s.x + m[3] * COM.y + m[6] * COM.z, s.y + m[4] * COM.y + m[7] * COM.z, s.z + m[5] * COM.y + m[8] * COM.z];
    s.hopped = Math.max(0, (s.hopped || 0) - h);
    const fall = s.vy;
    let contacts = 0;
    for (let i = 0; i < WHEELS.length; i++) if (strut(s, i, terrain, com, h, Math.min(1, pace / 1.5))) contacts++;
    s.contacts = contacts;
    const was = s.grounded;
    s.grounded = contacts > 0;
    if (s.grounded && !was) {
      if (s.airTime > 0.12) landing = { duration: s.airTime, impact: Math.max(0, -fall), turned: s.turned, stunt: m[4] > 0.86 && s.stunt };
      if (landing?.stunt) s.proud++;
      s.impact = Math.max(0, -fall);
      s.airTime = 0;
      s.turned = 0;
      s.stunt = "";
      s.leapt = false;
    }
    if (s.state === "riding") {
      drive(s, input, h);
      balance(s, input, terrain, h);
      if (s.wantHop > 0 && s.grounded) jumpVehicle(s);
    } else drive(s, LET_GO, h);
    const flat = hull(s, terrain, com, h);
    s.vy -= G * h;
    if (!s.grounded) {
      s.airTime += h;
      s.turned += Math.abs(s.wx * m[0] + s.wy * m[1] + s.wz * m[2]) * h;
    }
    if (flat && m[4] < 0.42) s.down += h;
    else s.down = Math.max(0, s.down - h);
    // On its side at a crawl, one shove puts the chair back on its wheels.
    // Going over at speed is a proper fall.
    if (s.down > 0.16 && riding) {
      if (Math.hypot(s.vx, s.vz) > 8) crashVehicle(s, "Tipped over");
      else if (!s.righting) {
        s.righting = 0.7;
        s.vy = Math.max(s.vy, 2.5);
      }
    }
    s.righting = Math.max(0, s.righting - h);
    const rate = Math.hypot(s.wx, s.wy, s.wz);
    if (rate > 16) {
      const c = 16 / rate;
      s.wx *= c;
      s.wy *= c;
      s.wz *= c;
    }
    if (!riding) {
      const c = Math.exp(-h * (flat || s.grounded ? 2.4 : 0.2));
      s.vx *= c;
      s.vz *= c;
      s.wx *= c;
      s.wy *= c;
      s.wz *= c;
    }
    s.vy = clamp(s.vy, -45, 16);
    com[0] += s.vx * h;
    com[1] += s.vy * h;
    com[2] += s.vz * h;
    rotate(s, h);
    axes(s);
    s.x = com[0] - m[3] * COM.y - m[6] * COM.z;
    s.y = com[1] - m[4] * COM.y - m[7] * COM.z;
    s.z = com[2] - m[5] * COM.y - m[8] * COM.z;
  }
  const m = s.ax;
  // Heading stays defined while the chair is upside down.
  if (m[4] > 0.25) s.yaw = Math.atan2(m[6], m[8]);
  else s.yaw += s.wy * dt;
  const fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw);
  collide(s, x0, z0, obstacles, dt);
  if (
    s.state === "riding" &&
    !input.throttle &&
    !input.steer &&
    s.contacts > 2 &&
    m[4] > 0.93 &&
    Math.hypot(s.vx, s.vz) < 0.07
  )
    s.vx = s.vz = 0;
  patches(s);
  s.yawRate = s.wy;
  s.pitch = -Math.asin(clamp(m[7], -1, 1));
  s.roll = Math.atan2(m[1], m[4]);
  s.heave = follow(s.heave, clamp((s.vy - vy0) / dt, -60, 60), 22, dt);
  s.accel = follow(s.accel, clamp((s.vx * fx + s.vz * fz - v0) / dt, -30, 30), 12, dt);
  s.accel = clamp(s.accel + s.jolt * 4, -30, 30);
  s.knock = follow(s.knock, 0, 9, dt);
  s.sideForce += s.knock;
  // Should a number ever run away, the chair stands where it last stood.
  if (!Number.isFinite(s.x + s.y + s.z + s.yaw + s.vx + s.vy + s.vz + s.wx + s.wy + s.wz + s.drive)) {
    const [x, y, z, yaw] = s.last;
    placeVehicle(s, x, y, z, yaw);
  } else [s.last[0], s.last[1], s.last[2], s.last[3]] = [s.x, s.y, s.z, s.yaw];
  // Never fall through a seam in the world.
  const floor = terrain(s.x, s.z);
  if (s.y < floor - 1.2 && s.state === "riding") {
    s.y = floor + 0.05;
    s.vy = 0;
  }
  // The chair stops dead in a crash; whoever sat on it goes on at this speed.
  if (riding && s.state !== "riding") s.thrown = thrown;
  return landing;
}
