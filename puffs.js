import { groundHeight, inPool, poolGrade } from "./terrain.js";

// The fine part of what the tyres throw up: dust, sand, mist, sheets of water,
// rubber haze. Each puff is a soft ellipsoid of matter, a short length of the
// trail rather than a ball, so a trail has no gaps at any speed or frame rate.
// This file moves them; veil.js draws them.
//
//  drag   how fast it gives in to the air around it, 1/s
//  fall   pull of gravity left after buoyancy, m/s²
//  thin   share of the matter lost per second: it settles or evaporates
//  swell  how fast it spreads: by its own stirring, and always
//  curl   how much the eddies carry it
//  cast   how much of the sun it keeps from what lies behind it
//  look   index into LOOKS in veil.js
export const MATTER = {
  dust: { drag: 3.6, fall: 0.12, thin: 0.6, swell: [0.3, 0.07], curl: 1, cast: 1, look: 0 },
  // The finest powder of a hard slide. Nothing but the wind takes it away.
  haze: { drag: 2.6, fall: 0.03, thin: 0.13, swell: [0.36, 0.05], curl: 0.9, cast: 0.8, look: 1 },
  sand: { drag: 1.1, fall: 9.8, thin: 1.6, swell: [0.1, 0.3], curl: 0, cast: 1, look: 2 },
  mist: { drag: 3.2, fall: 1.6, thin: 3.2, swell: [0.4, 0.2], curl: 0.8, cast: 0.2, look: 3 },
  // A sheet of water tears into drops within a third of a second.
  sheet: { drag: 1.2, fall: 9.8, thin: 6, swell: [0.1, 0.42], curl: 0, cast: 0.2, look: 4 },
  smoke: { drag: 3, fall: -0.05, thin: 1.1, swell: [0.3, 0.1], curl: 0.9, cast: 0.5, look: 5 },
};
export const MOST = 640;
const WATER = -12.86 + poolGrade, // Level of the basin.
  BROOK = 0.1; // Depth of the stream in the park, which runs downhill
let pond; // and spreads into a deeper pond, where this is the level.
export const level = (x, z) => {
  const ground = groundHeight(x, z);
  if (!inPool(x, z)) return ground;
  if (Math.abs(x) < 60) return WATER;
  pond ??= groundHeight(104.5, -194) + 0.525;
  return Math.max(ground + BROOK, pond);
};
export const LIFE = 7; // Seconds, for the longest.
const TAU = Math.PI * 2;
const STEP = 1 / 45; // Longest stride of the simulation, seconds.

export class Puffs {
  constructor() {
    const row = () => new Float32Array(MOST);
    this.count = 0;
    // Place, speed, spread, amount of matter, stirring, height of the ground
    // below, age, where it was born, stretch of the trail it stands for.
    this.keys = ["x", "y", "z", "vx", "vy", "vz", "r", "mass", "heat", "floor", "age", "bx", "by", "bz", "ex", "ey", "ez", "cr", "cg", "cb", "fan"];
    for (const k of this.keys) this[k] = row();
    this.kind = new Array(MOST);
    this.time = 0;
    this.turn = 0;
    this.wind = { x: 0.5, z: 0.3 };
    this.wake = { vx: 0, vz: 0, speed: 0, ahead: 0 };
  }
  // `early` is how long ago, within this frame, it left the tyre.
  add(kind, x, y, z, vx, vy, vz, r, mass, color, { ex = 0, ey = 0, ez = 0, heat = 0.4, early = 0, fan = 0 } = {}) {
    let i = this.count;
    if (i === MOST) i = this.faintest();
    else this.count++;
    this.kind[i] = MATTER[kind];
    this.x[i] = this.bx[i] = x;
    this.y[i] = this.by[i] = y;
    this.z[i] = this.bz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.r[i] = r;
    this.mass[i] = mass;
    this.heat[i] = heat;
    this.ex[i] = ex;
    this.ey[i] = ey;
    this.ez[i] = ez;
    this.fan[i] = fan;
    this.age[i] = 0;
    this.cr[i] = color[0];
    this.cg[i] = color[1];
    this.cb[i] = color[2];
    this.floor[i] = level(x, z);
    if (early > 0) this.move(i, early, null);
  }
  // Full: the thinnest one of a few makes room, which nobody will notice.
  faintest() {
    let best = 0,
      least = Infinity;
    for (let k = 0; k < 24; k++) {
      const i = (Math.random() * MOST) | 0,
        thick = this.thickness(i);
      if (thick < least) [least, best] = [thick, i];
    }
    return best;
  }
  // How much light it takes out through its middle, on a scale where 1 is dense.
  thickness(i) {
    return this.mass[i] / (TAU * this.r[i] * this.r[i]);
  }
  // The chair drags the air behind it along. That air has weight: when the chair
  // stops, it goes on past it, and the dust with it.
  drag(dt, s) {
    const { wake } = this,
      speed = Math.hypot(s.vx, s.vz),
      k = 1 - Math.exp(-dt * (speed > wake.speed ? 5 : 1.2));
    wake.vx += (s.vx - wake.vx) * k;
    wake.vz += (s.vz - wake.vz) * k;
    wake.speed = Math.hypot(wake.vx, wake.vz);
    wake.ahead = Math.max(0, Math.min(2.4, wake.ahead + (0.55 * wake.speed - speed) * dt));
  }
  // `s` is the chair.
  update(dt, s) {
    this.time += dt;
    this.turn++;
    if (s) this.drag(dt, s);
    const n = Math.max(1, Math.ceil(dt / STEP));
    for (let i = this.count - 1; i >= 0; i--) {
      if ((i + this.turn) % 6 === 0) this.floor[i] = level(this.x[i], this.z[i]);
      for (let k = 0; k < n; k++) this.move(i, dt / n, s);
      if (this.thickness(i) < 0.0022 || this.age[i] > LIFE) this.remove(i);
    }
  }
  remove(i) {
    const last = --this.count;
    for (const k of this.keys) this[k][i] = this[k][last];
    this.kind[i] = this.kind[last];
  }
  move(i, h, s) {
    const { drag, fall, thin, swell, curl } = this.kind[i],
      t = this.time,
      heat = this.heat[i];
    let { [i]: x } = this.x,
      { [i]: y } = this.y,
      { [i]: z } = this.z;
    const high = Math.max(0, y - this.floor[i]);
    // Air moves slower near the ground.
    const lift = Math.min(1, 0.25 + high * 0.9);
    let ux = this.wind.x * lift,
      uy = 0,
      uz = this.wind.z * lift;
    if (curl) {
      // Eddies of about a metre with smaller ones inside, the same for every
      // puff nearby, so the cloud folds instead of scattering.
      const a = (0.1 + heat) * curl,
        p = x * 4.1 + t * 0.7,
        q = y * 4.6 - t * 1.1,
        w = z * 4.1 + t * 0.5;
      const b = a * 0.55,
        P = x * 9.7 - t * 1.9 + 1.3,
        Q = y * 10.3 + t * 1.3,
        W = z * 9.7 + t * 1.6 + 4.1;
      ux += a * (Math.sin(w) + Math.cos(q)) + b * (Math.sin(W) + Math.cos(Q));
      uz += a * (Math.sin(q) + Math.cos(p)) + b * (Math.sin(Q) + Math.cos(P));
      uy += (a * (Math.sin(p) + Math.cos(w)) + b * (Math.sin(P) + Math.cos(W))) * Math.min(1, high * 5) * 0.8;
      if (s) {
        const dx = x - s.x,
          dz = z - s.z,
          { wake } = this;
        if (wake.speed > 1.2) {
          // In the wake the air follows, and rises where it closes up behind.
          const behind = -(dx * wake.vx + dz * wake.vz) / wake.speed,
            front = 0.35 + wake.ahead;
          if (behind > -front && behind < 7) {
            const across2 = dx * dx + dz * dz - behind * behind,
              wide = 0.42 + 0.13 * Math.max(0, behind) + 0.3 * wake.ahead;
            const pull = Math.exp(-Math.max(0, behind) / 2.1 - across2 / (wide * wide)) * Math.min(1, (behind + front) * 2);
            ux += wake.vx * 0.52 * pull;
            uz += wake.vz * 0.52 * pull;
            uy += wake.speed * 0.1 * pull * Math.exp(-high * 1.6);
          }
        }
        // Where the chair is, the dust is not: it parts round it, close to the ground.
        const c = Math.cos(s.yaw),
          q = Math.sin(s.yaw),
          along = (dx * q + dz * c) / 0.8,
          across = (dx * c - dz * q) / 0.52,
          near = along * along + across * across;
        if (near < 2 && high < 1.2) {
          const out = ((2 - near) * (0.4 + 1.5 * Math.exp(-wake.speed * 0.4))) / Math.sqrt(near + 0.05),
            a = along * out,
            b = across * out * 1.5;
          ux += q * a + c * b;
          uz += c * a - q * b;
          uy *= 0.4;
        }
      }
    }
    const give = 1 - Math.exp(-drag * h);
    this.vx[i] += (ux - this.vx[i]) * give;
    this.vz[i] += (uz - this.vz[i]) * give;
    this.vy[i] += (curl ? (uy - this.vy[i]) * give : 0) - fall * h;
    x = this.x[i] += this.vx[i] * h;
    y = this.y[i] += this.vy[i] * h;
    z = this.z[i] += this.vz[i] * h;
    let lost = thin;
    const rest = this.floor[i] + 0.02;
    if (y < rest) {
      this.y[i] = rest;
      if (this.vy[i] < 0) this.vy[i] = 0;
      // What falls back stays down.
      if (fall > 5) {
        lost = 13;
        this.vx[i] *= 1 - Math.min(1, h * 9);
        this.vz[i] *= 1 - Math.min(1, h * 9);
      }
    }
    // A ring thrown outwards is stretched as it opens.
    if (this.fan[i]) {
      const grow = (Math.hypot(this.vx[i] - ux, this.vz[i] - uz) * h) / this.fan[i];
      this.fan[i] *= 1 + grow;
      this.ex[i] *= 1 + grow;
      this.ez[i] *= 1 + grow;
    }
    this.r[i] += (swell[0] * heat + swell[1]) * h;
    this.heat[i] = heat * Math.exp(-h * 0.95);
    this.mass[i] *= Math.exp(-lost * h);
    this.age[i] += h;
  }
}
