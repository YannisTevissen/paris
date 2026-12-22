import { contactAt } from "./contacts.js";

// A small rigid-body solver for the loose things of the square: chairs, cones,
// bins, bottles. Each has a position, a turn, two velocities and an inertia
// that follows from where its weight sits. It touches the world with probes
// (small spheres on its corners) and rims (round edges that can roll), and
// other bodies meet its solids (boxes, tubes, balls).
//
// Contacts are found once per step, a little ahead of time so nothing tunnels,
// then solved in short substeps with soft push-out. A second pass without the
// push-out takes back the speed it added, so stacks rest and energy never grows.
// Metres, kilograms, seconds. y is up.
const G = 9.81;
const SUBSTEPS = 2;
const MAX_PUSH = 2.6; // Fastest way out of an overlap, m/s.
const SLEEP = { speed: 0.035, spin: 0.11, time: 0.45 };
const LIMIT = { speed: 28, rise: 6.5, spin: 34 };
const CHAIR = { mass: 150, turn: 22, grip: 0.22 };
// The chair and its rider, in the chair's own frame: base, footplate, torso.
const HULL = [
  { box: [0.375, 0.215, 0.44], at: [0, 0.245, 0] },
  { box: [0.2, 0.2, 0.13], at: [0, 0.27, 0.51] },
  { box: [0.3, 0.46, 0.2], at: [0, 0.93, -0.1] },
];

const { abs, min, max, hypot, sqrt, sin, cos, PI } = Math;

// --- Shapes -------------------------------------------------------------------------------------
// weights: [mass, x, y, z, width, height, depth] boxes standing in for where the mass is.
// probes: [x, y, z, r]. rims: { at, axis, R, r, wheel }. solids: { box, at } | { can, at } | { tube, to, r } | { ball, r }.
export function shape({ weights, probes = [], rims = [], solids = [], ...rest }) {
  const mass = weights.reduce((n, w) => n + w[0], 0),
    com = [1, 2, 3].map((k) => weights.reduce((n, w) => n + w[0] * w[k], 0) / mass),
    inertia = [0, 0, 0];
  for (const [m, x, y, z, a, b, c] of weights) {
    const dx = x - com[0],
      dy = y - com[1],
      dz = z - com[2];
    inertia[0] += m * ((b * b + c * c) / 12 + dy * dy + dz * dz);
    inertia[1] += m * ((a * a + c * c) / 12 + dx * dx + dz * dz);
    inertia[2] += m * ((a * a + b * b) / 12 + dx * dx + dy * dy);
  }
  const local = ([x, y, z]) => [x - com[0], y - com[1], z - com[2]];
  const p = [];
  for (const q of probes) p.push([...local(q), q[3]]);
  const corners = p.length;
  // A rim answers walls and other bodies with eight points around it.
  const round = rims.map(({ at, axis = [0, 1, 0], R, r = 0.012, wheel = false }) => {
    const c = local(at),
      u = abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0],
      v = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]];
    // Opposite points follow each other, or the solver chases its tail round the edge.
    for (const i of [0, 4, 2, 6, 1, 5, 3, 7]) {
      const s = sin((i * PI) / 4) * R,
        k = cos((i * PI) / 4) * R;
      p.push([c[0] + u[0] * k + v[0] * s, c[1] + u[1] * k + v[1] * s, c[2] + u[2] * k + v[2] * s, r]);
    }
    return { c, axis, u, v, R, r, wheel };
  });
  const hard = solids.map((s) => {
    if (s.box) return { kind: 0, c: local(s.at), h: s.box, R: hypot(...s.box) };
    if (s.tube) {
      const a = local(s.tube),
        b = local(s.to);
      return { kind: 1, a, b, r: s.r, c: a.map((v, i) => (v + b[i]) / 2), R: hypot(...a.map((v, i) => v - b[i])) / 2 + s.r };
    }
    if (s.can) return { kind: 3, c: local(s.at), r: s.can[0], h: s.can[1], R: hypot(...s.can) };
    return { kind: 2, c: local(s.ball), r: s.r, R: s.r };
  });
  const reach = max(...p.map(([x, y, z, r]) => hypot(x, y, z) + r), ...hard.map((s) => hypot(...s.c) + s.R));
  return {
    mu: 0.55, // Friction on paving.
    bounce: 0.2,
    roll: 0.012, // Rolling resistance, as a share of the radius.
    buoyancy: 0.4, // Lift under water, as a share of the weight.
    drag: 0.02, // Air drag per metre: 0.6 * Cd * area / mass.
    ...rest,
    mass,
    com,
    inertia,
    corners,
    probes: new Float64Array(p.flat()),
    count: p.length,
    rims: round,
    solids: hard,
    reach,
  };
}

// --- Bodies -------------------------------------------------------------------------------------
export class Body {
  constructor(form, x = 0, y = 0, z = 0, q = [0, 0, 0, 1]) {
    this.id = 599;
    this.form = form;
    this.im = this.imy = form ? 1 / form.mass : 0;
    this.px = this.py = this.pz = 0;
    this.qx = this.qy = this.qz = 0;
    this.qw = 1;
    this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0;
    // Drift since the contacts were found.
    this.dx = this.dy = this.dz = this.ax = this.ay = this.az = 0;
    this.ixx = this.ixy = this.ixz = this.iyy = this.iyz = this.izz = 0;
    this.m = new Float64Array(9);
    this.m[0] = this.m[4] = this.m[8] = 1;
    this.asleep = true;
    this.still = 0;
    this.touching = this.held = false;
    this.rolling = this.rush = 0;
    this.seen = this.budget = 0;
    this.gx = this.gz = 0;
    this.groundX = this.nearX = 1e9;
    this.groundZ = this.nearZ = 1e9;
    this.near = [];
    if (!form) return;
    this.reach = form.reach;
    this.points = new Float64Array(form.count * 3);
    // Height of the ground under each probe, kept while it hardly moves.
    this.floor = new Float64Array(form.count * 3).fill(1e9);
    this.rimFloor = new Float64Array(form.rims.length * 15).fill(1e9);
    this.place(x, y, z, q);
  }
  // Put the model's own origin at x, y, z.
  place(x, y, z, [qx, qy, qz, qw]) {
    Object.assign(this, { qx, qy, qz, qw, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, still: 0 });
    this.turn();
    const m = this.m,
      [a, b, c] = this.form.com;
    this.px = x + m[0] * a + m[3] * b + m[6] * c;
    this.py = y + m[1] * a + m[4] * b + m[7] * c;
    this.pz = z + m[2] * a + m[5] * b + m[8] * c;
    this.groundX = this.nearX = 1e9;
    this.floor.fill(1e9);
    this.rimFloor.fill(1e9);
    this.lay();
    return this;
  }
  origin(out) {
    const m = this.m,
      [a, b, c] = this.form.com;
    out.x = this.px - m[0] * a - m[3] * b - m[6] * c;
    out.y = this.py - m[1] * a - m[4] * b - m[7] * c;
    out.z = this.pz - m[2] * a - m[5] * b - m[8] * c;
    return out;
  }
  // Axes and inverse inertia in the world, from the quaternion.
  turn() {
    const { qx: x, qy: y, qz: z, qw: w, m } = this;
    m[0] = 1 - 2 * (y * y + z * z);
    m[1] = 2 * (x * y + w * z);
    m[2] = 2 * (x * z - w * y);
    m[3] = 2 * (x * y - w * z);
    m[4] = 1 - 2 * (x * x + z * z);
    m[5] = 2 * (y * z + w * x);
    m[6] = 2 * (x * z + w * y);
    m[7] = 2 * (y * z - w * x);
    m[8] = 1 - 2 * (x * x + y * y);
    const [a, b, c] = this.form.inertia,
      A = 1 / a,
      B = 1 / b,
      C = 1 / c;
    this.ixx = A * m[0] * m[0] + B * m[3] * m[3] + C * m[6] * m[6];
    this.ixy = A * m[0] * m[1] + B * m[3] * m[4] + C * m[6] * m[7];
    this.ixz = A * m[0] * m[2] + B * m[3] * m[5] + C * m[6] * m[8];
    this.iyy = A * m[1] * m[1] + B * m[4] * m[4] + C * m[7] * m[7];
    this.iyz = A * m[1] * m[2] + B * m[4] * m[5] + C * m[7] * m[8];
    this.izz = A * m[2] * m[2] + B * m[5] * m[5] + C * m[8] * m[8];
  }
  // Probes in the world.
  lay() {
    const { m, points, px, py, pz } = this,
      { probes, count } = this.form;
    for (let i = 0, j = 0, k = 0; i < count; i++, j += 3, k += 4) {
      const x = probes[k],
        y = probes[k + 1],
        z = probes[k + 2];
      points[j] = px + m[0] * x + m[3] * y + m[6] * z;
      points[j + 1] = py + m[1] * x + m[4] * y + m[7] * z;
      points[j + 2] = pz + m[2] * x + m[5] * y + m[8] * z;
    }
  }
  push(jx, jy, jz, ox, oy, oz) {
    this.vx += jx * this.im;
    this.vy += jy * this.imy;
    this.vz += jz * this.im;
    const x = oy * jz - oz * jy,
      y = oz * jx - ox * jz,
      z = ox * jy - oy * jx;
    this.wx += this.ixx * x + this.ixy * y + this.ixz * z;
    this.wy += this.ixy * x + this.iyy * y + this.iyz * z;
    this.wz += this.ixz * x + this.iyz * y + this.izz * z;
  }
  get speed() {
    return hypot(this.vx, this.vy, this.vz);
  }
  get energy() {
    const { m, wx, wy, wz } = this,
      [a, b, c] = this.form.inertia,
      { mass } = this.form;
    const x = m[0] * wx + m[1] * wy + m[2] * wz,
      y = m[3] * wx + m[4] * wy + m[5] * wz,
      z = m[6] * wx + m[7] * wy + m[8] * wz;
    return 0.5 * (mass * (this.vx ** 2 + this.vy ** 2 + this.vz ** 2) + a * x * x + b * y * y + c * z * z) + mass * G * this.py;
  }
}

// Distance from a point to one solid of a body, with the direction out of it.
const near = { d: 0, x: 0, y: 1, z: 0 };
function toSolid(b, s, wx, wy, wz) {
  const m = b.m,
    ux = wx - b.px,
    uy = wy - b.py,
    uz = wz - b.pz;
  const x = m[0] * ux + m[1] * uy + m[2] * uz - s.c[0],
    y = m[3] * ux + m[4] * uy + m[5] * uz - s.c[1],
    z = m[6] * ux + m[7] * uy + m[8] * uz - s.c[2];
  let nx, ny, nz, d;
  if (s.kind === 0) {
    const [a, h, c] = s.h,
      ex = abs(x) - a,
      ey = abs(y) - h,
      ez = abs(z) - c;
    if (ex <= 0 && ey <= 0 && ez <= 0) {
      nx = ny = nz = 0;
      if (ex > ey && ex > ez) (nx = x < 0 ? -1 : 1), (d = ex);
      else if (ey > ez) (ny = y < 0 ? -1 : 1), (d = ey);
      else (nz = z < 0 ? -1 : 1), (d = ez);
    } else {
      nx = ex > 0 ? (x < 0 ? -ex : ex) : 0;
      ny = ey > 0 ? (y < 0 ? -ey : ey) : 0;
      nz = ez > 0 ? (z < 0 ? -ez : ez) : 0;
      d = sqrt(nx * nx + ny * ny + nz * nz);
      nx /= d;
      ny /= d;
      nz /= d;
    }
  } else if (s.kind === 3) {
    const l = sqrt(x * x + z * z),
      er = l - s.r,
      ey = abs(y) - s.h;
    const u = l > 1e-6 ? x / l : 1,
      v = l > 1e-6 ? z / l : 0;
    let a = er,
      b = ey;
    if (er <= 0 && ey <= 0) er > ey ? ((a = 1), (b = 0), (d = er)) : ((a = 0), (b = 1), (d = ey));
    else {
      a = max(0, er);
      b = max(0, ey);
      d = sqrt(a * a + b * b);
      a /= d;
      b /= d;
    }
    nx = u * a;
    ny = y < 0 ? -b : b;
    nz = v * a;
  } else {
    let cx = 0,
      cy = 0,
      cz = 0;
    if (s.kind === 1) {
      const ex = (s.b[0] - s.a[0]) / 2,
        ey = (s.b[1] - s.a[1]) / 2,
        ez = (s.b[2] - s.a[2]) / 2;
      const t = max(-1, min(1, (x * ex + y * ey + z * ez) / (ex * ex + ey * ey + ez * ez)));
      cx = ex * t;
      cy = ey * t;
      cz = ez * t;
    }
    nx = x - cx;
    ny = y - cy;
    nz = z - cz;
    d = sqrt(nx * nx + ny * ny + nz * nz);
    if (d < 1e-6) (nx = 0), (ny = 1), (nz = 0);
    else (nx /= d), (ny /= d), (nz /= d);
    d -= s.r;
  }
  near.d = d;
  near.x = m[0] * nx + m[3] * ny + m[6] * nz;
  near.y = m[1] * nx + m[4] * ny + m[7] * nz;
  near.z = m[2] * nx + m[5] * ny + m[8] * nz;
}

// --- The world ----------------------------------------------------------------------------------
class Contact {
  constructor() {
    this.a = this.b = null;
    this.key = 0;
    this.nx = this.ny = this.nz = 0;
    this.ox = this.oy = this.oz = 0;
    this.ex = this.ey = this.ez = 0;
    this.tx = this.ty = this.tz = this.ux = this.uy = this.uz = 0;
    this.gap = this.mu = this.along = this.bounce = 0;
    this.jn = this.jt = this.ju = this.peak = 0;
    this.fx = this.fy = this.fz = 0;
    this.kn = this.kt = this.ku = 0;
    this.closing = 0;
    this.sx = this.sz = 0;
    this.cap = 1e9;
    this.kind = 0;
    this.wheel = this.other = null;
  }
}
const GROUND = 0,
  WALL = 1,
  OTHER = 2,
  RIDER = 3;
const still = new Body(null);

export class World {
  // ground(x, z) is the height underfoot, grade(x, z) its slow part alone.
  // Obstacles follow contacts.js.
  constructor(ground, grade = () => 0, obstacles = []) {
    this.ground = ground;
    this.grade = grade;
    this.water = () => -1e9; // Height of open water at x, z.
    this.tick = 0;
    this.bodies = [];
    this.awake = [];
    // Two sets of contacts take turns, so the last step can warm the next.
    this.contacts = [];
    this.spare = [];
    this.close = [];
    this.traffic = [];
    this.count = 0;
    this.last = new Map();
    this.next = new Map();
    this.hits = [];
    this.movers = obstacles.filter((o) => !o.soft && !o.loose && (o.actor || o.vx !== undefined));
    const moving = new Set(this.movers);
    this.cells = new Map();
    for (const o of obstacles) {
      if (o.soft || o.loose || moving.has(o)) continue;
      for (let i = Math.floor((o.x - o.w / 2) / 8); i <= Math.floor((o.x + o.w / 2) / 8); i++)
        for (let j = Math.floor((o.z - o.d / 2) / 8); j <= Math.floor((o.z + o.d / 2) / 8); j++) {
          const k = i * 4096 + j;
          if (!this.cells.has(k)) this.cells.set(k, []);
          this.cells.get(k).push(o);
        }
    }
    const rider = (this.rider = new Body(null));
    rider.im = 1 / CHAIR.mass;
    rider.iyy = 1 / CHAIR.turn;
    rider.solids = HULL.map(({ box, at }) => ({ kind: 0, c: at, h: box, R: hypot(...box) }));
  }
  // Is there room for something this wide to stand here?
  free(x, z, r) {
    const y = this.ground(x, z);
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (abs(this.ground(x + dx, z + dz) - y) > 0.03 + r * 0.09) return false;
    const blocks = (o) => o.h > y + 0.04 && !(o.minY > y + 2.2) && contactAt(x, z, r, o);
    for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++)
      for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) if (this.cells.get(i * 4096 + j)?.some(blocks)) return false;
    return true;
  }
  add(body) {
    body.id = this.bodies.length;
    this.bodies.push(body);
    return body;
  }
  // Waking one thing wakes whatever leans on it.
  wake(b) {
    if (!b.asleep) return;
    b.asleep = false;
    b.still = 0;
    this.awake.push(b);
    for (const c of this.bodies) if (c.asleep && !c.hidden && this.meet(b, c)) this.wake(c);
  }
  meet(a, b) {
    const r = a.reach + b.reach;
    if ((a.px - b.px) ** 2 + (a.py - b.py) ** 2 + (a.pz - b.pz) ** 2 > r * r) return false;
    return this.within(a, b, 0.015) || this.within(b, a, 0.015);
  }
  within(a, b, margin) {
    const { count, probes } = a.form;
    for (let i = 0; i < count; i++)
      for (const s of b.form.solids) {
        toSolid(b, s, a.points[i * 3], a.points[i * 3 + 1], a.points[i * 3 + 2]);
        if (near.d - probes[i * 4 + 3] < margin) return true;
      }
    return false;
  }
  rest(b) {
    b.asleep = true;
    b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
  }

  // One fixed step. Returns what the chair ran into.
  step(dt, player) {
    const { awake, bodies } = this,
      tick = ++this.tick;
    this.hits.length = 0;
    this.count = 0;
    [this.contacts, this.spare] = [this.spare, this.contacts];
    if (tick % 12 === 1) this.survey(player);
    const rider = player && this.seat(player, dt);
    if (rider)
      for (const b of this.close) {
        const dx = b.px - rider.cx,
          dz = b.pz - rider.cz,
          r = b.reach + 1 + rider.margin;
        if (!b.hidden && dx * dx + dz * dz < r * r && abs(b.py - rider.cy) < b.reach + 1.2) this.strike(b, rider);
      }
    // Traffic can clip something left in the road.
    for (const [o, b] of this.traffic)
      if (b.asleep && !b.hidden && (o.vx || o.vz) && abs(b.px - o.x) < o.w / 2 + b.reach + 0.1 && abs(b.pz - o.z) < o.d / 2 + b.reach + 0.1) this.wake(b);
    if (!awake.length) return [];
    for (let i = 0; i < awake.length; i++) {
      const a = awake[i];
      a.held = a.touching;
      a.touching = false;
      a.rolling = 0;
      a.seen = tick;
      const margin = 0.012 + (hypot(a.vx, a.vy, a.vz) + hypot(a.wx, a.wy, a.wz) * a.reach + a.rush) * dt;
      a.rush = 0;
      this.onGround(a, margin);
      this.onWalls(a, margin);
      for (const b of bodies) {
        if (b === a || b.hidden || b.seen === tick) continue;
        const r = a.reach + b.reach + margin,
          dx = a.px - b.px,
          dy = a.py - b.py,
          dz = a.pz - b.pz;
        if (dx * dx + dy * dy + dz * dz > r * r) continue;
        const first = this.count;
        this.between(a, b, margin);
        this.between(b, a, margin);
        if (b.asleep) this.disturb(a, b, first);
      }
    }
    this.solve(dt);
    const events = rider ? this.unseat(player, rider, dt) : [];
    this.settle(dt);
    return events;
  }
  // Ten times a second: what the chair or a car could reach before the next look.
  survey(player) {
    this.close.length = this.traffic.length = 0;
    for (const b of this.bodies) {
      const r = b.reach + 6;
      if (player && abs(b.px - player.x) < r && abs(b.pz - player.z) < r) this.close.push(b);
    }
    for (const o of this.movers) {
      if (o.actor || (player && (o.x - player.x) ** 2 + (o.z - player.z) ** 2 > 8100)) continue;
      for (const b of this.bodies)
        if (abs(b.px - o.x) < o.w / 2 + b.reach + 2.5 && abs(b.pz - o.z) < o.d / 2 + b.reach + 2.5) this.traffic.push([o, b]);
    }
  }
  // The chair as one more body, where it was when this step began.
  seat(s, dt) {
    const r = this.rider,
      m = r.m;
    if (s.ax) for (let i = 0; i < 9; i++) m[i] = s.ax[i];
    else {
      m[0] = m[8] = cos(s.yaw);
      m[6] = sin(s.yaw);
      m[2] = -m[6];
    }
    r.vx = r.ux = s.vx;
    r.vz = r.uz = s.vz;
    r.vy = s.vy ?? 0;
    r.wy = r.uy = s.wy ?? 0;
    r.px = s.x - s.vx * dt;
    r.py = s.y - r.vy * dt;
    r.pz = s.z - s.vz * dt;
    r.dx = r.dy = r.dz = r.ax = r.ay = r.az = 0;
    r.cx = r.px + m[3] * 0.7;
    r.cy = r.py + m[4] * 0.7;
    r.cz = r.pz + m[5] * 0.7;
    r.pace = hypot(s.vx, s.vz);
    r.margin = 0.03 + r.pace * dt * 1.5;
    return r;
  }
  strike(b, rider) {
    const first = this.count,
      margin = rider.margin + b.speed * 0.01,
      { count, probes } = b.form;
    let top = -1e9;
    for (let i = 0; i < count; i++) top = max(top, b.points[i * 3 + 1] + probes[i * 4 + 3]);
    // The chair rolls over what lies flat instead of being stopped by it.
    const low = top < rider.py + 0.16;
    for (let i = 0; i < count; i++) {
      const x = b.points[i * 3],
        y = b.points[i * 3 + 1],
        z = b.points[i * 3 + 2],
        r = probes[i * 4 + 3];
      let best = margin,
        nx,
        ny,
        nz;
      for (const s of rider.solids) {
        toSolid(rider, s, x, y, z);
        if (near.d - r < best) (best = near.d - r), (nx = near.x), (ny = near.y), (nz = near.z);
      }
      if (nx !== undefined) this.meetRider(b, rider, x - nx * r, y - ny * r, z - nz * r, nx, ny, nz, best, low, i);
    }
    // Corners of the chair against its panels and tubes.
    const m = rider.m;
    for (let k = 0; k < rider.solids.length; k++) {
      const { c, h, R } = rider.solids[k];
      const far = R + b.reach + margin;
      if (
        (rider.px + m[0] * c[0] + m[3] * c[1] + m[6] * c[2] - b.px) ** 2 +
          (rider.py + m[1] * c[0] + m[4] * c[1] + m[7] * c[2] - b.py) ** 2 +
          (rider.pz + m[2] * c[0] + m[5] * c[1] + m[8] * c[2] - b.pz) ** 2 >
        far * far
      )
        continue;
      for (let i = 0; i < 12; i++) {
        const lx = c[0] + (i & 1 ? h[0] : -h[0]),
          ly = c[1] + (i < 4 ? -h[1] : i < 8 ? h[1] : 0),
          lz = c[2] + (i & 2 ? h[2] : -h[2]);
        const x = rider.px + m[0] * lx + m[3] * ly + m[6] * lz,
          y = rider.py + m[1] * lx + m[4] * ly + m[7] * lz,
          z = rider.pz + m[2] * lx + m[5] * ly + m[8] * lz;
        for (const s of b.form.solids) {
          toSolid(b, s, x, y, z);
          if (near.d < margin) this.meetRider(b, rider, x, y, z, -near.x, -near.y, -near.z, near.d, low, 64 + k * 12 + i);
        }
      }
    }
    if (b.asleep) {
      // Passing close by is no reason to wake it.
      let hit = false;
      for (let i = first; i < this.count; i++) {
        const c = this.contacts[i];
        if (c.gap + this.closing(c) * 0.0084 < 0.001) hit = true;
      }
      if (hit) this.wake(b);
      else this.count = first;
    }
    b.rush = rider.pace;
  }
  meetRider(b, rider, x, y, z, nx, ny, nz, gap, low, probe) {
    // Something under the chair is brushed aside, never hammered into the paving.
    if (ny < -0.55 && gap < 0) {
      const l = hypot(nx, nz);
      if (l > 0.1) (nx /= l), (nz /= l);
      else (nx = rider.m[0] * (x > rider.px ? 1 : -1)), (nz = rider.m[2] * (x > rider.px ? 1 : -1));
      ny = 0;
      gap = max(gap, -0.02);
      low = true;
    }
    const c = this.contact(b, rider, x, y, z, nx, ny, nz, gap, RIDER, probe);
    c.mu = c.along = CHAIR.grip;
    c.bounce = min(0.32, b.form.bounce);
    if (low) c.cap = 1;
  }
  closing(c) {
    const { a, b } = c;
    return (
      (a.vx + a.wy * c.oz - a.wz * c.oy - b.vx - b.wy * c.ez + b.wz * c.ey - c.sx) * c.nx +
      (a.vy + a.wz * c.ox - a.wx * c.oz - b.vy - b.wz * c.ex + b.wx * c.ez) * c.ny +
      (a.vz + a.wx * c.oy - a.wy * c.ox - b.vz - b.wx * c.ey + b.wy * c.ex - c.sz) * c.nz
    );
  }
  contact(a, b, x, y, z, nx, ny, nz, gap, kind, probe) {
    const i = this.count++;
    const c = (this.contacts[i] ??= new Contact());
    c.a = a;
    c.b = b;
    c.kind = kind;
    c.key = ((a.id * 128 + probe) * 1024 + (b !== still ? b.id : kind === WALL ? 600 : 1023));
    c.nx = nx;
    c.ny = ny;
    c.nz = nz;
    c.ox = x - a.px;
    c.oy = y - a.py;
    c.oz = z - a.pz;
    c.ex = x - b.px;
    c.ey = y - b.py;
    c.ez = z - b.pz;
    c.gap = gap;
    c.sx = c.sz = 0;
    c.cap = 1e9;
    c.mu = c.along = a.form.mu;
    c.bounce = a.form.bounce;
    c.wheel = c.other = null;
    return c;
  }

  // Slope under a body, ignoring kerbs and stairs, which are handled as edges.
  slope(b) {
    if ((b.px - b.groundX) ** 2 + (b.pz - b.groundZ) ** 2 < 0.06) return;
    b.groundX = b.px;
    b.groundZ = b.pz;
    const g = this.ground,
      e = 0.3,
      smooth = g.smooth?.(b.px, b.pz);
    const sx = (g(b.px + e, b.pz) - g(b.px - e, b.pz)) / (2 * e),
      sz = (g(b.px, b.pz + e) - g(b.px, b.pz - e)) / (2 * e);
    b.gx = smooth || abs(sx) < 0.11 ? sx : 0;
    b.gz = smooth || abs(sz) < 0.11 ? sz : 0;
  }
  height(b, cache, i, x, z) {
    const dx = x - cache[i],
      dz = z - cache[i + 1];
    if (dx * dx + dz * dz < 0.0003) return cache[i + 2] + dx * b.gx + dz * b.gz;
    cache[i] = x;
    cache[i + 1] = z;
    return (cache[i + 2] = this.ground(x, z));
  }
  onGround(b, margin) {
    this.slope(b);
    const { corners, probes, rims } = b.form,
      n = 1 / sqrt(1 + b.gx * b.gx + b.gz * b.gz);
    for (let i = 0; i < corners; i++)
      this.footing(b, b.points[i * 3], b.points[i * 3 + 1], b.points[i * 3 + 2], probes[i * 4 + 3], n, margin, b.floor, i * 3, i);
    // The lowest point of a round edge is found, not sampled, so it rolls smoothly.
    const m = b.m;
    for (let k = 0; k < rims.length; k++) {
      const { c, axis, u, v, R, r, wheel } = rims[k];
      const x = b.px + m[0] * c[0] + m[3] * c[1] + m[6] * c[2],
        y = b.py + m[1] * c[0] + m[4] * c[1] + m[7] * c[2],
        z = b.pz + m[2] * c[0] + m[5] * c[1] + m[8] * c[2];
      const ax = m[0] * axis[0] + m[3] * axis[1] + m[6] * axis[2],
        ay = m[1] * axis[0] + m[4] * axis[1] + m[7] * axis[2],
        az = m[2] * axis[0] + m[5] * axis[1] + m[8] * axis[2];
      const up = n * (ay - b.gx * ax - b.gz * az);
      let ex = n * b.gx + up * ax,
        ey = -n + up * ay,
        ez = n * b.gz + up * az;
      const lean = sqrt(ex * ex + ey * ey + ez * ez);
      const id = b.form.count + k * 5;
      if (lean > 0.015) {
        const s = R / lean;
        const j = this.footing(b, x + ex * s, y + ey * s, z + ez * s, r, n, margin, b.rimFloor, k * 15, id);
        if (j && wheel) (j.wheel = rims[k]), (j.along = 0.02);
        else if (j) b.rolling = max(b.rolling, b.form.roll / R);
      }
      if (lean < 0.2)
        for (let i = 0; i < 4; i++) {
          const p = i === 0 ? R : i === 2 ? -R : 0,
            q = i === 1 ? R : i === 3 ? -R : 0,
            lx = u[0] * p + v[0] * q,
            ly = u[1] * p + v[1] * q,
            lz = u[2] * p + v[2] * q;
          this.footing(
            b,
            x + m[0] * lx + m[3] * ly + m[6] * lz,
            y + m[1] * lx + m[4] * ly + m[7] * lz,
            z + m[2] * lx + m[5] * ly + m[8] * lz,
            r,
            n,
            margin,
            b.rimFloor,
            k * 15 + 3 + i * 3,
            id + 1 + i
          );
        }
    }
  }
  footing(b, x, y, z, r, n, margin, cache, slot, probe) {
    const h = this.height(b, cache, slot, x, z),
      gap = (y - h) * n - r;
    if (gap > margin) return;
    if (gap < -0.045) {
      const e = this.riser(x, y, z, r, h);
      if (e) {
        const c = this.contact(b, still, x - e.x * r, y, z - e.z * r, e.x, 0, e.z, -e.depth, WALL, probe);
        c.mu = c.along = b.form.mu * 0.6;
        return;
      }
    }
    const c = this.contact(b, still, x + b.gx * n * r, y - n * r, z + b.gz * n * r, -b.gx * n, n, -b.gz * n, gap, GROUND, probe);
    if (b.form.ball) b.rolling = max(b.rolling, b.form.roll / r);
    return c;
  }
  // The face of a kerb or a stair: how far, and which way, to lower ground.
  riser(x, y, z, r, h) {
    const g = this.ground,
      reach = 0.16;
    let nx = 0,
      nz = 0;
    for (let i = 0; i < 8; i++) {
      const s = sin((i * PI) / 4),
        c = cos((i * PI) / 4),
        drop = h - g(x + s * reach, z + c * reach);
      if (drop > 0.045) (nx += s), (nz += c);
    }
    const l = hypot(nx, nz);
    if (l < 0.3) return null;
    nx /= l;
    nz /= l;
    let a = 0,
      b = reach;
    if (h - g(x + nx * b, z + nz * b) < 0.045) return null;
    for (let i = 0; i < 6; i++) {
      const t = (a + b) / 2;
      if (h - g(x + nx * t, z + nz * t) > 0.045) b = t;
      else a = t;
    }
    // Shallow over the top of the edge: let it ride up instead.
    if (b + r > h - y + r) return null;
    return { x: nx, z: nz, depth: b + r };
  }
  onWalls(b, margin) {
    if ((b.px - b.nearX) ** 2 + (b.pz - b.nearZ) ** 2 > 1) this.look(b);
    const { count, probes } = b.form,
      pts = b.points;
    const test = (o, k) => {
      // Hedges and seats follow the slope from the grade under their middle.
      const top = o.h + (o.terrainOffset === undefined ? 0 : this.grade(b.px, b.pz) - o.terrainOffset);
      if (b.py - b.reach > top + margin || b.py + b.reach < (o.minY ?? -99)) return;
      for (let i = 0; i < count; i++) {
        const x = pts[i * 3],
          y = pts[i * 3 + 1],
          z = pts[i * 3 + 2],
          r = probes[i * 4 + 3],
          over = y - r - top;
        if (over > margin || y + r < (o.minY ?? -99)) continue;
        const hit = contactAt(x, z, r + margin, o);
        if (!hit) continue;
        const gap = margin - hit.depth;
        let c;
        // Resting on top of a low wall or a bench.
        if (over > gap && gap < 0 && over > -0.12) c = this.contact(b, still, x, y - r, z, 0, 1, 0, over, WALL, i);
        else if (y - r > top - 0.004) continue;
        else c = this.contact(b, still, x - hit.nx * r, y, z - hit.nz * r, hit.nx, 0, hit.nz, gap, WALL, i);
        c.key += k % 400; // Tell one wall from the next.
        c.mu = c.along = b.form.mu * 0.7;
        if (o.vx || o.vz) (c.sx = o.vx || 0), (c.sz = o.vz || 0);
        c.other = o;
      }
    };
    for (let k = 0; k < b.near.length; k++) test(b.near[k], k);
    for (let k = 0; k < this.movers.length; k++) {
      const o = this.movers[k];
      if (abs(b.px - o.x) < o.w / 2 + b.reach + margin && abs(b.pz - o.z) < o.d / 2 + b.reach + margin) test(o, k);
    }
  }
  look(b) {
    b.nearX = b.px;
    b.nearZ = b.pz;
    b.near.length = 0;
    const r = b.reach + 1.2;
    for (let i = Math.floor((b.px - r) / 8); i <= Math.floor((b.px + r) / 8); i++)
      for (let j = Math.floor((b.pz - r) / 8); j <= Math.floor((b.pz + r) / 8); j++)
        for (const o of this.cells.get(i * 4096 + j) ?? [])
          if (abs(o.x - b.px) < o.w / 2 + r && abs(o.z - b.pz) < o.d / 2 + r && !b.near.includes(o)) b.near.push(o);
  }
  // Probes of one body against the solids of another.
  between(a, b, margin) {
    const { count, probes, mu, bounce } = a.form,
      f = b.form,
      m = b.m;
    for (const s of f.solids) {
      const cx = b.px + m[0] * s.c[0] + m[3] * s.c[1] + m[6] * s.c[2],
        cy = b.py + m[1] * s.c[0] + m[4] * s.c[1] + m[7] * s.c[2],
        cz = b.pz + m[2] * s.c[0] + m[5] * s.c[1] + m[8] * s.c[2],
        R = s.R + margin;
      for (let i = 0; i < count; i++) {
        const x = a.points[i * 3],
          y = a.points[i * 3 + 1],
          z = a.points[i * 3 + 2],
          r = probes[i * 4 + 3];
        if ((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 > (R + r) ** 2) continue;
        toSolid(b, s, x, y, z);
        const gap = near.d - r;
        if (gap > margin) continue;
        const { x: nx, y: ny, z: nz } = near;
        const c = this.contact(a, b, x - nx * r, y - ny * r, z - nz * r, nx, ny, nz, gap, OTHER, i);
        c.mu = c.along = sqrt(mu * f.mu) * 0.8;
        c.bounce = max(bounce, f.bounce) * 0.8;
      }
    }
  }
  // Decide whether something asleep is truly pushed, or only touched.
  disturb(a, b, first) {
    let push = false;
    for (let i = first; i < this.count && !push; i++) {
      const c = this.contacts[i],
        v = this.closing(c);
      if (c.gap + v * 0.0084 > 0.001) continue;
      push = -v * a.form.mass > 0.06 * b.form.mass || (this.last.get(c.key)?.jn ?? 0) > 0.012 * b.form.mass;
    }
    if (push) return this.wake(b);
    for (let i = first; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.a === b) {
        // Always written from the moving side.
        c.a = a;
        c.b = still;
        c.nx = -c.nx;
        c.ny = -c.ny;
        c.nz = -c.nz;
        [c.ox, c.oy, c.oz, c.ex, c.ey, c.ez] = [c.ex, c.ey, c.ez, c.ox, c.oy, c.oz];
      } else c.b = still;
    }
  }

  // --- Solver -----------------------------------------------------------------------------------
  prepare() {
    const inverse = (a, b, x, y, z, c) => {
      const px = c.oy * z - c.oz * y,
        py = c.oz * x - c.ox * z,
        pz = c.ox * y - c.oy * x,
        qx = c.ey * z - c.ez * y,
        qy = c.ez * x - c.ex * z,
        qz = c.ex * y - c.ey * x;
      const flat = x * x + z * z;
      return (
        1 /
        ((a.im + b.im) * flat +
          (a.imy + b.imy) * y * y +
          px * (a.ixx * px + 2 * (a.ixy * py + a.ixz * pz)) +
          py * (a.iyy * py + 2 * a.iyz * pz) +
          pz * a.izz * pz +
          qx * (b.ixx * qx + 2 * (b.ixy * qy + b.ixz * qz)) +
          qy * (b.iyy * qy + 2 * b.iyz * qz) +
          qz * b.izz * qz)
      );
    };
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i],
        { a, b, nx, ny, nz } = c;
      c.closing = this.closing(c);
      // First tangent: along the wheel, or along the slide.
      let tx, ty, tz;
      if (c.wheel) {
        const m = a.m,
          [p, q, r] = c.wheel.axis;
        const ax = m[0] * p + m[3] * q + m[6] * r,
          ay = m[1] * p + m[4] * q + m[7] * r,
          az = m[2] * p + m[5] * q + m[8] * r;
        tx = ay * nz - az * ny;
        ty = az * nx - ax * nz;
        tz = ax * ny - ay * nx;
      } else {
        tx = a.vx + a.wy * c.oz - a.wz * c.oy - b.vx - b.wy * c.ez + b.wz * c.ey - c.sx;
        ty = a.vy + a.wz * c.ox - a.wx * c.oz - b.vy - b.wz * c.ex + b.wx * c.ez;
        tz = a.vz + a.wx * c.oy - a.wy * c.ox - b.vz - b.wx * c.ey + b.wy * c.ex - c.sz;
        const d = tx * nx + ty * ny + tz * nz;
        tx -= d * nx;
        ty -= d * ny;
        tz -= d * nz;
      }
      let l = hypot(tx, ty, tz);
      if (l < 1e-3) {
        if (abs(nx) < 0.7) (tx = 0), (ty = nz), (tz = -ny);
        else (tx = -nz), (ty = 0), (tz = nx);
        l = hypot(tx, ty, tz);
      }
      c.tx = tx /= l;
      c.ty = ty /= l;
      c.tz = tz /= l;
      c.ux = ny * tz - nz * ty;
      c.uy = nz * tx - nx * tz;
      c.uz = nx * ty - ny * tx;
      c.kn = inverse(a, b, nx, ny, nz, c);
      c.kt = inverse(a, b, tx, ty, tz, c);
      c.ku = inverse(a, b, c.ux, c.uy, c.uz, c);
      c.jn = c.jt = c.ju = c.peak = 0;
      const old = this.last.get(c.key);
      if (old && old.nx * nx + old.ny * ny + old.nz * nz > 0.9) {
        c.jn = min(old.jn, c.cap / SUBSTEPS);
        c.jt = old.fx * tx + old.fy * ty + old.fz * tz;
        c.ju = old.fx * c.ux + old.fy * c.uy + old.fz * c.uz;
      }
    }
  }
  apply(c, jn, jt, ju) {
    const x = c.nx * jn + c.tx * jt + c.ux * ju,
      y = c.ny * jn + c.ty * jt + c.uy * ju,
      z = c.nz * jn + c.tz * jt + c.uz * ju;
    c.a.push(x, y, z, c.ox, c.oy, c.oz);
    if (c.b !== still) c.b.push(-x, -y, -z, c.ex, c.ey, c.ez);
  }
  pass(h, elapsed, soft) {
    const hz = 2 * PI * 30,
      rate = hz / (20 + h * hz),
      k = h * hz * (20 + h * hz),
      ease = 1 / (1 + k),
      gain = k * ease;
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i],
        { a, b } = c;
      const gap =
        c.gap +
        (a.dx + a.ay * c.oz - a.az * c.oy - b.dx - b.ay * c.ez + b.az * c.ey - c.sx * elapsed) * c.nx +
        (a.dy + a.az * c.ox - a.ax * c.oz - b.dy - b.az * c.ex + b.ax * c.ez) * c.ny +
        (a.dz + a.ax * c.oy - a.ay * c.ox - b.dz - b.ax * c.ey + b.ay * c.ex - c.sz * elapsed) * c.nz;
      let bias = 0,
        mass = 1,
        give = 0;
      if (gap > 0) bias = gap / h;
      else if (soft) {
        bias = max(rate * (gap + 0.0006), -MAX_PUSH);
        if (bias > 0) bias = 0;
        mass = gain;
        give = ease;
      }
      const vx = a.vx + a.wy * c.oz - a.wz * c.oy - b.vx - b.wy * c.ez + b.wz * c.ey - c.sx,
        vy = a.vy + a.wz * c.ox - a.wx * c.oz - b.vy - b.wz * c.ex + b.wx * c.ez,
        vz = a.vz + a.wx * c.oy - a.wy * c.ox - b.vz - b.wx * c.ey + b.wy * c.ex - c.sz;
      // Friction first, against the load of the previous pass.
      const grip = c.mu * c.jn,
        slip = c.along * c.jn;
      let t = c.jt - c.kt * (vx * c.tx + vy * c.ty + vz * c.tz),
        u = c.ju - c.ku * (vx * c.ux + vy * c.uy + vz * c.uz);
      if (c.wheel) {
        t = max(-slip, min(slip, t));
        u = max(-grip, min(grip, u));
      } else {
        const l = sqrt(t * t + u * u);
        if (l > grip) (t *= grip / l), (u *= grip / l);
      }
      const dt = t - c.jt,
        du = u - c.ju;
      c.jt = t;
      c.ju = u;
      if (dt || du) this.apply(c, 0, dt, du);
      const n = this.closing(c),
        j = min(c.cap, max(0, c.jn - c.kn * mass * (n + bias) - give * c.jn)),
        dn = j - c.jn;
      c.jn = j;
      if (j > c.peak) c.peak = j;
      if (dn) this.apply(c, dn, 0, 0);
    }
  }
  solve(dt) {
    const { awake } = this,
      h = dt / SUBSTEPS;
    this.prepare();
    for (const b of awake) {
      b.dx = b.dy = b.dz = b.ax = b.ay = b.az = 0;
      b.budget = b.energy;
    }
    // Only something else that moves may add energy to a body.
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.kind >= OTHER || c.sx || c.sz) c.a.budget = c.b.budget = 1e9;
    }
    for (let k = 0; k < SUBSTEPS; k++) {
      for (const b of awake) this.fall(b, h);
      for (let i = 0; i < this.count; i++) {
        const c = this.contacts[i];
        if (c.jn || c.jt || c.ju) this.apply(c, c.jn, c.jt, c.ju);
      }
      this.pass(h, k * h, true);
      for (const b of awake) this.move(b, h);
      const r = this.rider;
      r.dx += r.vx * h;
      r.dz += r.vz * h;
      r.ay += r.wy * h;
      this.pass(h, (k + 1) * h, false);
    }
    this.spring();
    for (const b of awake) this.temper(b);
    // Remember the loads for the next step.
    const { next } = this;
    next.clear();
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (!c.jn) continue;
      c.fx = c.tx * c.jt + c.ux * c.ju;
      c.fy = c.ty * c.jt + c.uy * c.ju;
      c.fz = c.tz * c.jt + c.uz * c.ju;
      next.set(c.key, c);
      c.a.touching = true;
      if (c.b.form) c.b.touching = true;
      if (c.closing < -0.9 && c.peak > 0) this.hits.push(c);
    }
    [this.last, this.next] = [next, this.last];
  }
  // Rebound, once the overlaps are dealt with.
  spring() {
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.closing > -0.7 || !c.peak || c.cap < 1e8) continue;
      const j = max(-c.jn, -c.kn * (this.closing(c) + c.bounce * c.closing));
      c.jn += j;
      this.apply(c, j, 0, 0);
    }
  }
  // Rounding on a many-cornered bounce must not lift a body higher than it fell.
  temper(b) {
    const extra = b.energy - b.budget;
    if (extra < 1e-6) return;
    const still = b.form.mass * G * b.py,
      moving = b.energy - still;
    const k = sqrt(max(0, 1 - extra / moving));
    b.vx *= k;
    b.vy *= k;
    b.vz *= k;
    b.wx *= k;
    b.wy *= k;
    b.wz *= k;
  }
  fall(b, h) {
    const { form } = b,
      v = hypot(b.vx, b.vy, b.vz);
    b.vy -= G * h;
    const air = 1 / (1 + h * (0.03 + form.drag * v));
    b.vx *= air;
    b.vy *= air;
    b.vz *= air;
    const depth = this.water(b.px, b.pz) - b.py;
    if (depth > -0.2) this.float(b, depth, h);
    const spin = hypot(b.wx, b.wy, b.wz);
    if (spin < 1e-9) return;
    // Rolling resistance and the pivoting friction of a small footprint.
    // Nearly at rest, the last rattle of a round base is taken out as well.
    const calm = v < 0.05 && spin < 0.4 ? 12 : 0.7,
      drag = b.held ? h * (calm + (b.rolling * G) / spin) : h * 0.12;
    const k = 1 / (1 + drag);
    b.wx *= k;
    b.wy *= k;
    b.wz *= k;
    if (spin > 2) this.gyrate(b, h);
  }
  // Light things bob to the surface, heavy ones sink slowly.
  float(b, depth, h) {
    const { buoyancy, corners, probes } = b.form,
      size = corners ? max(0.1, probes[3]) : 0.1,
      under = min(1, max(0, 0.5 + depth / (2 * size)));
    if (!under) return;
    b.vy += min(3, buoyancy) * G * under * h;
    b.budget = 1e9; // Water gives back height.
    const k = 1 / (1 + 4 * under * h);
    b.vx *= k;
    b.vy *= k;
    b.vz *= k;
    b.wx *= k;
    b.wy *= k;
    b.wz *= k;
    b.touching = true;
  }
  // Tumbling couples the three axes. Solved implicitly, so it cannot feed itself.
  gyrate(b, h) {
    const m = b.m,
      [A, B, C] = b.form.inertia;
    const x = m[0] * b.wx + m[1] * b.wy + m[2] * b.wz,
      y = m[3] * b.wx + m[4] * b.wy + m[5] * b.wz,
      z = m[6] * b.wx + m[7] * b.wy + m[8] * b.wz;
    const fx = h * (C - B) * y * z,
      fy = h * (A - C) * z * x,
      fz = h * (B - A) * x * y;
    const a = A,
      e = B,
      i = C,
      p = h * (C - B) * z,
      q = h * (C - B) * y,
      r = h * (A - C) * z,
      s = h * (A - C) * x,
      t = h * (B - A) * y,
      u = h * (B - A) * x;
    // Rows: [a p q] [r e s] [t u i].
    const d = a * (e * i - s * u) - p * (r * i - s * t) + q * (r * u - e * t);
    const X = x - (fx * (e * i - s * u) - p * (fy * i - s * fz) + q * (fy * u - e * fz)) / d,
      Y = y - (a * (fy * i - s * fz) - fx * (r * i - s * t) + q * (r * fz - fy * t)) / d,
      Z = z - (a * (e * fz - fy * u) - p * (r * fz - fy * t) + fx * (r * u - e * t)) / d;
    b.wx = m[0] * X + m[3] * Y + m[6] * Z;
    b.wy = m[1] * X + m[4] * Y + m[7] * Z;
    b.wz = m[2] * X + m[5] * Y + m[8] * Z;
  }
  move(b, h) {
    let k = hypot(b.vx, b.vy, b.vz);
    if (k > LIMIT.speed) {
      k = LIMIT.speed / k;
      b.vx *= k;
      b.vy *= k;
      b.vz *= k;
    }
    b.vy = min(b.vy, LIMIT.rise);
    k = hypot(b.wx, b.wy, b.wz);
    if (k > LIMIT.spin) {
      k = LIMIT.spin / k;
      b.wx *= k;
      b.wy *= k;
      b.wz *= k;
    }
    b.px += b.vx * h;
    b.py += b.vy * h;
    b.pz += b.vz * h;
    b.dx += b.vx * h;
    b.dy += b.vy * h;
    b.dz += b.vz * h;
    b.ax += b.wx * h;
    b.ay += b.wy * h;
    b.az += b.wz * h;
    const { qx: x, qy: y, qz: z, qw: w } = b,
      s = h * 0.5;
    b.qx = x + s * (b.wx * w + b.wy * z - b.wz * y);
    b.qy = y + s * (b.wy * w + b.wz * x - b.wx * z);
    b.qz = z + s * (b.wz * w + b.wx * y - b.wy * x);
    b.qw = w - s * (b.wx * x + b.wy * y + b.wz * z);
    const n = 1 / hypot(b.qx, b.qy, b.qz, b.qw);
    b.qx *= n;
    b.qy *= n;
    b.qz *= n;
    b.qw *= n;
    b.turn();
  }
  // Hand the shove back to the chair, and report it.
  unseat(s, rider, dt) {
    const events = [],
      seen = new Map();
    let ox = 0,
      oz = 0;
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.kind !== RIDER) continue;
      if (c.jn > 0) {
        const e = seen.get(c.a) ?? { load: 0, x: 0, z: 0, vrel: 0 };
        e.load += c.peak;
        e.x += c.nx * c.peak;
        e.z += c.nz * c.peak;
        e.vrel = max(e.vrel, -c.closing);
        seen.set(c.a, e);
      }
      // Wedged against a wall: the last correction belongs to the chair.
      const deep = -(c.gap + (c.a.dx - rider.dx) * c.nx + (c.a.dz - rider.dz) * c.nz) - 0.012;
      if (deep > 0 && c.cap > 1e8) {
        if (abs(c.nx * deep) > abs(ox)) ox = -c.nx * deep;
        if (abs(c.nz * deep) > abs(oz)) oz = -c.nz * deep;
      }
    }
    for (const [b, e] of seen) {
      if (e.vrel < 0.2) continue;
      const l = hypot(e.x, e.z) || 1;
      events.push({ type: "shove", mass: b.form.mass, dv: e.load / b.form.mass, nx: e.x / l, nz: e.z / l, vrel: e.vrel, kind: b.kind, body: b });
    }
    s.vx += rider.vx - rider.ux;
    s.vz += rider.vz - rider.uz;
    if (s.wy !== undefined) s.wy += max(-0.6, min(0.6, rider.wy - rider.uy));
    s.x += max(-0.05, min(0.05, ox * 0.5));
    s.z += max(-0.05, min(0.05, oz * 0.5));
    return events;
  }
  // Bodies that lean on one another fall asleep together, or not at all.
  settle(dt) {
    const { awake } = this;
    const root = (b) => {
      while (b.root !== b) b = b.root = b.root.root;
      return b;
    };
    for (const b of awake) {
      b.lay();
      const slow =
        b.touching &&
        b.vx * b.vx + b.vy * b.vy + b.vz * b.vz < SLEEP.speed ** 2 &&
        b.wx * b.wx + b.wy * b.wy + b.wz * b.wz < SLEEP.spin ** 2;
      b.still = slow ? b.still + dt : 0;
      b.root = b;
    }
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.kind === OTHER && c.jn && c.b !== still) root(c.a).root = root(c.b);
    }
    for (const b of awake) {
      const r = root(b);
      r.still = min(r.still, b.still);
    }
    let n = 0;
    for (const b of awake)
      if (root(b).still > SLEEP.time) this.rest(b);
      else awake[n++] = b;
    awake.length = n;
  }
}
