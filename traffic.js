import { trips } from "./carlanes.js";
import { pavement } from "./pavement.js";
import { CarLights } from "./carlights.js";

export const TRAFFIC = [
  "hatch", "taxi", "bus", "suv", "hatch", "van", "saloon", "hatch", "taxi", "estate", "suv",
  "hatch", "bus", "saloon", "hatch", "van", "taxi", "suv", "estate", "hatch", "hatch", "saloon",
];
// A calm Paris driver: how hard they pull away and brake (m/s2), the gap they
// leave standing still (m) and in time (s).
const PULL = 1.7,
  EASE = 2.3,
  HARD = 7.5,
  SPACE = 2.1,
  HEADWAY = 1.15;

export class Traffic {
  constructor(scene, fleet, cars, obstacles, rand) {
    this.fleet = fleet;
    this.obstacles = obstacles;
    this.rand = rand;
    this.trips = trips();
    this.lights = new CarLights(scene, cars);
    this.time = 0;
    this.glance = 0;
    this.walkers = [];
    this.counted = 0;
    this.cars = cars.map((car, id) => ({
      car,
      id,
      bus: car.type.L > 8,
      nose: car.type.L / 2,
      half: car.type.W / 2,
      manner: 0.86 + rand() * 0.24,
      speed: 6,
      push: 0,
      wait: 0,
      stuck: 0,
      think: id / cars.length / 8,
      gap: Infinity,
      lead: 0,
    }));
    for (const c of this.cars) for (let i = 0; i < 30 && !this.start(c, rand()); i++);
    this.step(0, { x: 0, z: 0 });
  }
  // Put a car on a trip, `along` it (0..1), if nobody is standing there.
  start(c, along = 0) {
    const fit = this.trips.filter((t) => t.bus || !c.bus),
      trip = fit[Math.floor(this.rand() * fit.length)],
      s = c.nose + 1 + along * (trip.at.length - 2 * c.nose - 3),
      [x, z] = trip.at[Math.floor(s)];
    for (const o of this.cars) if (o !== c && o.trip && Math.hypot(o.car.x - x, o.car.z - z) < o.nose + c.nose + 6) return false;
    Object.assign(c, { trip, s, speed: trip.limit[Math.floor(s)] * c.manner, stuck: 0, pass: 0 });
    this.drive(c, 0);
    this.fleet.hide(c.car.shape, false);
    return true;
  }
  leave(c) {
    c.trip = null;
    c.wait = 0.5 + this.rand() * 4;
    c.speed = 0;
    this.fleet.hide(c.car.shape, true);
    c.car.put(9999, 9999, 1, 0);
  }
  // People do not say where they are going: watch them for a moment.
  follow(dt) {
    if ((this.glance -= dt) > 0) return;
    this.glance += 0.25;
    // The town fills up after the cars are on the road.
    for (; this.counted < this.obstacles.length; this.counted++) {
      const o = this.obstacles[this.counted];
      if (o.actor) this.walkers.push({ o, x: o.x, z: o.z, vx: 0, vz: 0 });
    }
    for (const w of this.walkers) {
      const vx = (w.o.x - w.x) * 4,
        vz = (w.o.z - w.z) * 4,
        real = Math.hypot(vx, vz) < 4;
      Object.assign(w, { x: w.o.x, z: w.o.z, vx: real ? vx : 0, vz: real ? vz : 0 });
    }
  }
  step(dt, player) {
    this.time += dt;
    this.follow(dt);
    for (const c of this.cars) {
      if (!c.trip) {
        if ((c.wait -= dt) < 0) {
          c.wait = 1;
          this.start(c);
        }
        continue;
      }
      if ((c.think -= dt) <= 0) {
        c.think += 0.1;
        this.look(c, player);
      }
      this.pedal(c, dt);
      if (c.s + c.nose > c.trip.at.length - 2) this.leave(c);
      else this.drive(c, dt);
    }
  }
  // Scan the lane ahead for the first thing in the way.
  look(c, player) {
    const { at, join, meet } = c.trip,
      from = c.s + c.nose,
      range = 7 + c.speed * 2.2 + (c.speed * c.speed) / 5,
      { x, z } = c.car;
    c.gap = Infinity;
    c.lead = 0;
    c.blocker = null;
    const near = [];
    for (const o of this.cars) {
      if (o === c || !o.trip || (o === c.around && c.pass > 0)) continue;
      const u = o.car;
      if (Math.hypot(u.x - x, u.z - z) > range + c.nose + o.nose) continue;
      // Side by side in a merge, the one whose nose is ahead goes ahead.
      if ((u.x + u.dx * o.nose - x) * c.car.dx + (u.z + u.dz * o.nose - z) * c.car.dz < c.nose) continue;
      const e = o.nose - o.half;
      near.push({ ax: u.x - u.dx * e, az: u.z - u.dz * e, bx: u.x + u.dx * e, bz: u.z + u.dz * e, r: o.half + 0.3, back: o.half, o, vx: u.dx * o.speed, vz: u.dz * o.speed });
    }
    const someone = (px, pz, r, vx = 0, vz = 0) => {
      if (Math.hypot(px - x, pz - z) > range + c.nose + 2) return;
      // Where they are, and where they will be in a moment.
      near.push({ ax: px, az: pz, bx: px + vx * 1.5, bz: pz + vz * 1.5, r: r + 0.35, back: r + 0.9, vx: 0, vz: 0 });
    };
    someone(player.x, player.z, 0.5, player.vx, player.vz);
    for (const w of this.walkers) someone(w.o.x, w.o.z, 0.3, w.vx, w.vz);
    if (near.length)
      scan: for (let d = 0; d < range; d++) {
        const i = Math.floor(from + d);
        if (i >= at.length) break;
        const [px, pz] = at[i];
        for (const n of near) {
          const ux = n.bx - n.ax,
            uz = n.bz - n.az,
            t = Math.min(1, Math.max(0, ((px - n.ax) * ux + (pz - n.az) * uz) / (ux * ux + uz * uz || 1)));
          if (Math.hypot(px - n.ax - ux * t, pz - n.az - uz * t) > c.half + n.r) continue;
          const [qx, qz] = at[Math.max(0, i - 1)],
            l = Math.hypot(px - qx, pz - qz) || 1;
          c.gap = Math.max(0, d - n.back);
          c.lead = Math.max(0, (n.vx * (px - qx) + n.vz * (pz - qz)) / l);
          c.blocker = n.o;
          break scan;
        }
      }
    // Somebody pulling out ahead has the road by now: fall in behind.
    for (const o of this.cars) {
      if (o === c || !o.trip || o.trip.join < 0 || (o === c.around && c.pass > 0)) continue;
      const left = o.trip.join - o.s - o.nose;
      if (left > 7 || (left > 1 && o.speed < 0.6) || o.s - o.nose > o.trip.meet) continue;
      const [jx, jz] = o.trip.at[o.trip.meet],
        away = Math.hypot(jx - x, jz - z);
      if (away > range + c.nose || away < 1) continue;
      for (let i = Math.floor(from); i < Math.min(at.length, from + range); i++) {
        if (Math.hypot(at[i][0] - jx, at[i][1] - jz) > 2) continue;
        const gap = Math.max(0, i - from - 3 - o.trip.meet + o.trip.join);
        if (i - from > o.trip.meet - o.s - o.nose && gap < c.gap) Object.assign(c, { gap, lead: o.speed * 0.8, blocker: o });
        break;
      }
    }
    // Whoever is on the square already goes first.
    const line = join - 6 - from;
    if (join > 0 && line > -1 && line < c.gap && line < range && this.busy(c, at[meet])) {
      c.gap = Math.max(0, line + SPACE);
      c.lead = 0;
      c.blocker = null;
    }
    // A ring of cars all waiting for each other: one of them squeezes past.
    let o = c.blocker;
    for (let n = 0; o && o !== c && n < 9; n++) o = o.gap < Infinity ? o.blocker : null;
    c.stuck = c.speed < 0.2 && o === c ? c.stuck + 0.1 : 0;
    if (c.stuck > 4 + c.id * 0.3) {
      c.pass = 3;
      c.around = c.blocker;
      c.stuck = 0;
    }
  }
  busy(c, [x, z]) {
    return this.cars.some((o) => {
      if (o === c || !o.trip || o.trip.join < 0 || o.s < o.trip.join - 5 || o.s > o.trip.leave) return false;
      const d = Math.hypot(x - o.car.x, z - o.car.z);
      if (d > o.nose + 5 + o.speed * (c.bus ? 4 : 2.8) || (x - o.car.x) * o.car.dx + (z - o.car.z) * o.car.dz < -1) return false;
      for (let i = Math.floor(o.s); i < o.trip.leave; i += 2) if (Math.hypot(o.trip.at[i][0] - x, o.trip.at[i][1] - z) < 2.8) return true;
      return false;
    });
  }
  // The intelligent-driver model: free road, distance and closing speed.
  pedal(c, dt) {
    const v = c.speed,
      wish = Math.max(1, c.trip.limit[Math.min(c.trip.limit.length - 1, Math.floor(c.s + 3))] * c.manner) * (c.pass > 0 ? 0.3 : 1);
    c.pass = Math.max(0, (c.pass || 0) - dt);
    let a = PULL * (1 - (v / wish) ** (v > wish ? 2 : 4));
    if (c.gap < Infinity) {
      const want = SPACE + Math.max(0, v * HEADWAY + (v * (v - c.lead)) / (2 * Math.sqrt(PULL * EASE)));
      a -= PULL * (want / Math.max(0.25, c.gap)) ** 2;
      c.gap = Math.max(0, c.gap - (v - c.lead) * dt);
    }
    a = Math.max(-HARD, a);
    // Feet do not jump from one pedal to the other.
    c.push += (a - c.push) * Math.min(1, dt * (a < c.push ? 12 : 5));
    c.speed = Math.max(0, v + c.push * dt);
    if (c.speed === 0 && c.push < 0) c.push = Math.max(c.push, -0.8);
  }
  drive(c, dt) {
    const { at } = c.trip,
      { car } = c,
      { shape, type } = car,
      [f, r] = type.axles;
    c.s += c.speed * dt;
    const point = (s) => {
      const i = Math.min(at.length - 2, Math.max(0, Math.floor(s))),
        t = Math.min(1, Math.max(0, s - i));
      return [at[i][0] + (at[i + 1][0] - at[i][0]) * t, at[i][1] + (at[i + 1][1] - at[i][1]) * t];
    };
    // Both axles run on the lane, so the tail swings as it should.
    const [fx, fz] = point(c.s + f),
      [rx, rz] = point(c.s + r),
      [ax, az] = point(c.s + f + 0.8),
      l = Math.hypot(fx - rx, fz - rz) || 1,
      dx = (fx - rx) / l,
      dz = (fz - rz) / l;
    const lock = Math.atan2(-(dx * (az - fz) - dz * (ax - fx)), dx * (ax - fx) + dz * (az - fz));
    shape.steer += (lock - shape.steer) * Math.min(1, dt * 9);
    shape.roll += (c.speed * dt) / type.R;
    // Dive under braking, lean out of the bend.
    const bend = (2 * Math.sin(lock)) / (f - r);
    car.rest[0] = Math.max(-0.028, Math.min(0.02, c.push * 0.0052));
    car.rest[1] = Math.max(-0.045, Math.min(0.045, c.speed * c.speed * bend * 0.011));
    car.rock(dt);
    car.put(fx - dx * f, fz - dz * f, dx, dz, c.speed);
    this.signal(c);
  }
  signal(c) {
    const night = pavement.nightLight.value,
      { join, leave } = c.trip,
      blink = (this.time * 1.45 + c.id * 0.37) % 1 < 0.52,
      right = (c.s > leave - 26 && c.s < leave + 6 && leave > 0) || (join > 0 && c.s > join - 24 && c.s < join - 2);
    const braking = c.push < -0.7 || c.speed < 0.25;
    c.head = 0.5 + 3.5 * night;
    c.tail = 0.12 + 1.1 * night;
    c.stop = braking ? 2.6 + 1.2 * night : 0;
    this.fleet.lights(c.car.shape, c.head, c.tail, c.stop, 0, right && blink ? 3 : 0, c.bus ? 2.2 * night : 0);
  }
}
