import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";

// What comes off the loose things: newspapers that take to the air, balloons
// on their strings, soil out of a fallen pot. All of it lives in the same
// batch, hidden until it is needed.
const matrix = new THREE.Matrix4(),
  at = new THREE.Vector3(),
  turn = new THREE.Quaternion(),
  tilt = new THREE.Euler(),
  size = new THREE.Vector3(1, 1, 1),
  up = new THREE.Vector3(0, 1, 0);
const rand = (a, b) => a + (b - a) * Math.random();

// Lay something flat on the slope, or level where the ground makes a step.
export function flat(out, x, z, yaw, scale, lift = 0) {
  const e = 0.25,
    gx = (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e),
    gz = (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
  const steep = Math.abs(gx) + Math.abs(gz) > 0.2 ? 0 : 1;
  turn.setFromUnitVectors(up, at.set(-gx * steep, 1, -gz * steep).normalize());
  turn.multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
  return out.compose(at.set(x, groundHeight(x, z) + lift, z), turn, size.setScalar(scale));
}

const SHEETS = 54,
  PER_STACK = 26;
export class Papers {
  constructor(batch) {
    this.batch = batch;
    this.next = 0;
    this.list = Array.from({ length: SHEETS }, (_, i) => {
      const part = batch.add("sheet", { reach: 80, detail: 11, seed: i * 1.7, dirt: 0.12 });
      batch.show(part, false);
      return { part, flying: false, live: false };
    });
  }
  // The string snaps and the pages go up in the draught of the chair.
  burst(stack, player) {
    const v = Math.hypot(player.vx, player.vz);
    for (let i = 0; i < PER_STACK; i++) {
      const s = this.list[this.next];
      this.next = (this.next + 1) % SHEETS;
      const a = rand(0, 6.28),
        out = rand(0.2, 1.1);
      Object.assign(s, {
        live: true,
        stack,
        flying: true,
        age: rand(0, 3),
        x: stack.px + Math.sin(a) * 0.14,
        y: stack.py + rand(0, 0.2),
        z: stack.pz + Math.cos(a) * 0.14,
        vx: player.vx * rand(0.25, 0.75) + Math.sin(a) * out,
        vy: rand(1.2, 2.2) + v * rand(0.05, 0.3),
        vz: player.vz * rand(0.25, 0.75) + Math.cos(a) * out,
        yaw: a,
        turning: rand(-5, 5),
        sway: rand(4, 6.5),
      });
      this.batch.show(s.part, true);
    }
  }
  clear(stack) {
    for (const s of this.list)
      if (s.live && s.stack === stack) {
        s.live = false;
        this.batch.show(s.part, false);
      }
  }
  update(dt, player, wind = 0) {
    for (const s of this.list) {
      if (!s.live) continue;
      if (!s.flying) this.stir(s, player);
      if (s.flying) this.fly(s, dt, wind);
    }
  }
  // Pages on the ground lift again as the chair rushes past.
  stir(s, player) {
    const dx = s.x - player.x,
      dz = s.z - player.z,
      d = Math.hypot(dx, dz),
      v = Math.hypot(player.vx, player.vz);
    if (d > 1.5 || v < 4.5 || Math.abs(s.y - player.y) > 1.2) return;
    const lift = Math.min(1, v / 14) * (1.4 - d * 0.6);
    Object.assign(s, {
      flying: true,
      vx: player.vx * rand(0.15, 0.4) + (dx / (d || 1)) * rand(0.4, 1.4),
      vz: player.vz * rand(0.15, 0.4) + (dz / (d || 1)) * rand(0.4, 1.4),
      vy: rand(1.4, 3) * lift,
      turning: rand(-5, 5),
    });
  }
  fly(s, dt, wind) {
    s.age += dt;
    // A falling page slides down the side it leans to, stalls and swings back.
    const a = 0.75 * Math.sin(s.age * s.sway),
      b = 0.5 * Math.sin(s.age * s.sway * 0.71 + 2),
      drag = Math.min(1, dt * 1.9);
    s.vx += (0.35 * wind - s.vx) * drag + (Math.sin(s.yaw) * a + Math.cos(s.yaw) * b) * 7 * dt;
    s.vz += (0.12 * wind - s.vz) * drag + (Math.cos(s.yaw) * a - Math.sin(s.yaw) * b) * 7 * dt;
    s.vy += (-0.95 + 0.7 * Math.abs(a) - s.vy) * Math.min(1, dt * 2.6);
    s.yaw += s.turning * dt;
    s.turning *= 1 - 0.6 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    const floor = groundHeight(s.x, s.z);
    if (s.y < floor + 0.012 && s.vy < 0) {
      s.flying = false;
      s.y = floor;
      flat(matrix, s.x, s.z, s.yaw, 1, 0.003 + 0.004 * (s.part.id % 5));
    } else matrix.compose(at.set(s.x, s.y, s.z), turn.setFromEuler(tilt.set(a, s.yaw, b, "YXZ")), size.setScalar(1));
    this.batch.place(s.part, matrix);
    this.batch.choose(s.part);
  }
}

const COLOURS = ["#b3262e", "#2a5ea8", "#d9a62e", "#e6e0d4", "#3f8f63", "#c96a86"];
export class Balloons {
  constructor(batch) {
    this.batch = batch;
    this.list = [];
    this.clock = 0;
  }
  // Tie so many balloons to a body, each on its own length of string.
  tie(body, count) {
    let own = this.list.filter((b) => b.body === body);
    if (!own.length) {
      own = Array.from({ length: count }, (_, i) => ({
        body,
        i,
        length: 1.45 + 0.17 * ((i * 2) % count),
        part: this.batch.add("balloon", { tint: COLOURS[i % COLOURS.length], reach: 190, detail: 14, dirt: 0 }),
        string: this.batch.add("string", { reach: 40, detail: 14, dirt: 0 }),
      }));
      this.list.push(...own);
    }
    for (const b of own) {
      const a = (b.i / count) * 6.28;
      Object.assign(b, { tied: true, on: true, x: body.px + Math.sin(a) * 0.2, y: body.py + b.length * 0.97, z: body.pz + Math.cos(a) * 0.2, vx: 0, vy: 0, vz: 0, spin: a });
      this.batch.show(b.part, true);
      this.batch.show(b.string, true);
    }
  }
  release(body) {
    for (const b of this.list) if (b.body === body) b.tied = false;
  }
  update(dt, player, wind = 0) {
    this.clock += dt;
    const h = Math.min(dt, 1 / 30);
    for (const b of this.list) {
      if (!b.on || (b.tied && (b.x - player.x) ** 2 + (b.z - player.z) ** 2 > 190 * 190)) continue;
      this.float(b, h, player, wind);
      this.draw(b);
    }
  }
  float(b, h, player, wind) {
    const gust = 0.5 + 0.5 * Math.sin(this.clock * 0.7 + b.x * 0.2),
      blow = 0.25 + wind * (0.3 + 0.4 * gust),
      drag = 1 - Math.exp(-h * 1.7);
    b.vx += (blow + 0.22 * Math.sin(this.clock * 1.3 + b.i * 2) - b.vx) * drag;
    b.vz += (0.3 * blow + 0.22 * Math.cos(this.clock * 1.1 + b.i) - b.vz) * drag;
    b.vy += (2.1 - b.vy) * drag;
    // The chair drags air along as it passes.
    const d = (b.x - player.x) ** 2 + (b.z - player.z) ** 2;
    if (d < 4) {
      const k = h * 2.4 * (1 - d / 4);
      b.vx += player.vx * k;
      b.vz += player.vz * k;
    }
    // They jostle for the same air.
    for (const o of this.list) {
      if (o === b || !o.on) continue;
      const dx = b.x - o.x,
        dy = b.y - o.y,
        dz = b.z - o.z,
        l = Math.hypot(dx, dy, dz);
      if (l > 0.31 || l < 1e-4) continue;
      const k = ((0.31 - l) / l) * 22 * h;
      b.vx += dx * k;
      b.vy += dy * k;
      b.vz += dz * k;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
    b.z += b.vz * h;
    if (b.tied) {
      const { px, py, pz } = b.body,
        dx = b.x - px,
        dy = b.y - py - 0.06,
        dz = b.z - pz,
        l = Math.hypot(dx, dy, dz),
        over = l - b.length;
      if (over > 0) {
        const [nx, ny, nz] = [dx / l, dy / l, dz / l],
          v = Math.max(0, b.vx * nx + b.vy * ny + b.vz * nz);
        b.x -= nx * over;
        b.y -= ny * over;
        b.z -= nz * over;
        b.vx -= nx * v;
        b.vy -= ny * v;
        b.vz -= nz * v;
      }
    } else if (b.y > b.body.py + 85) {
      b.on = false;
      this.batch.show(b.part, false);
      this.batch.show(b.string, false);
    }
  }
  draw(b) {
    // The string pulls the knot towards whatever holds it, or hangs behind.
    const { px, py, pz } = b.body;
    if (b.tied) at.set(b.x - px, b.y - py - 0.06, b.z - pz);
    else at.set(b.vx * 0.12, b.length, b.vz * 0.12);
    const l = at.length();
    turn.setFromUnitVectors(up, at.divideScalar(l));
    matrix.compose(new THREE.Vector3(b.x - at.x * l, b.y - at.y * l, b.z - at.z * l), turn, size.set(1, l, 1));
    this.batch.place(b.string, matrix);
    this.batch.choose(b.string);
    turn.multiply(new THREE.Quaternion().setFromAxisAngle(up, b.spin + 0.3 * Math.sin(this.clock * 0.8 + b.i)));
    matrix.compose(at.set(b.x, b.y, b.z), turn, size.setScalar(0.94 + 0.03 * (b.i % 3)));
    this.batch.place(b.part, matrix);
    this.batch.choose(b.part);
  }
}

// Soil slides out of a pot lying on its side, and stays when the pot rolls off.
export function spill(batch, pot) {
  const m = pot.m,
    x = pot.px + m[3] * 0.28,
    z = pot.pz + m[5] * 0.28,
    yaw = Math.atan2(m[3], m[5]) - Math.PI / 2,
    part = (pot.soil ??= batch.add("soil", { reach: 80, detail: 12, dirt: 0.4, seed: pot.id }));
  const heap = {
    grow: 0,
    spread(dt) {
      heap.grow = Math.min(1, heap.grow + dt * 1.7);
      flat(matrix, x + m[3] * 0.12 * heap.grow, z + m[5] * 0.12 * heap.grow, yaw, 0.35 + 0.65 * Math.sqrt(heap.grow));
      batch.place(part, matrix);
      batch.choose(part);
    },
    clear: () => batch.show(part, false),
  };
  batch.show(part, true);
  return heap;
}
