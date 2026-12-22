import * as THREE from "./vendor/three.module.js";
import { groundHeight, carriageway, poolGrade } from "./terrain.js";
import { contactAt } from "./contacts.js";
import { Flock, DETAIL, P, restingPose } from "./bird.js";
import { nosing } from "./stairs.js";

// The birds of the square. Pigeons potter, bow, preen and sit on ledges, burst
// up when the chair comes too close, wheel round once or twice and come back
// down somewhere quieter. Sparrows hop about the gardens, gulls soar overhead.
let seed = 31337;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const spread = (k) => (rand() - 0.5) * 2 * k;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Where each flock lives: patches of open ground, ledges [x, top, z, facing],
// and the loop it flies [x, z, radius, height].
const ledge = (x, top, z, yaw) => [x, top, z, yaw];
const rim = -12.58 + poolGrade;
const PIGEONS = [
  { n: 13, sites: [[-12, 19], [12, 46], [-15, 57], [5, 34]], loop: [0, 34, 17, 10] },
  { n: 10, sites: [[14, 24], [-9, 45], [13, 60]], perches: [ledge(18.1, 0.48, 15.2, -1.4), ledge(17.9, 0.48, 16, -1.9), ledge(-18, 0.48, 50.3, 1.5)], loop: [0, 36, 18, 13] },
  {
    n: 9,
    sites: [[9, -11], [-13, -13]],
    perches: [-19.5, -18.8, -17.9, 6.2, 7.1, 9.4].map((x, i) => ledge(x, -0.46, -35.3, i % 3 ? 0.2 : 2.9)),
    loop: [0, -14, 21, 9],
  },
  { n: 13, sites: [[-14, -46.2], [38.5, -53.4], [9, -60], [-11, -76], [14, -86]], perches: [ledge(35.75, nosing(-47.9) + 0.43, -47.9, -1.4), ledge(35.9, nosing(-48.6) + 0.43, -48.6, 1.2), ledge(-17.55, -11.61, -45.1, 2.6), ledge(-21.1, -11.61, -44.9, 3.4), ledge(9, rim, -100.5, 0.3), ledge(6.6, rim, -100.4, -0.2)], loop: [0, -74, 23, 9] },
  {
    n: 15,
    sites: [[7, 122], [-7, 124], [9, 108]],
    // Marshal Foch: his cap, the horse's croup, the cornice of the plinth.
    perches: [ledge(0.2, 10.17, 115.8, 2.6), ledge(0.25, 7.98, 116.75, 0.5), ledge(1.75, 5.03, 113.2, 1.2), ledge(1.8, 5.03, 114.1, 1.9), ledge(-1.35, 5.03, 118.2, -0.6), ledge(1.2, 5.03, 118.35, 0.1)],
    loop: [0, 121, 27, 17],
  },
  { n: 9, sites: [[-66, 78], [-58, 158]], loop: [-52, 118, 20, 18] },
];
const SPARROWS = [
  { n: 9, sites: [[37, -104], [43, -118], [36, -92]], loop: [39, -104, 7, 3.4] },
  { n: 8, sites: [[-36, -72], [-42, -90]], loop: [-39, -82, 7, 3.4] },
  { n: 6, sites: [[-22, 33], [-21, 44]], loop: [-19, 38, 5, 3.6] },
];
export const HABITS = {
  pigeon: { pace: 0.31, cycle: 0.14, beat: 6.2, burst: 9, cruise: 9, room: 0.34, linger: 7, seat: 0, nerve: 1.5 },
  sparrow: { pace: 0.75, cycle: 0.12, beat: 13, burst: 16, cruise: 6.5, room: 0.16, linger: 1.6, seat: 0, nerve: 2.6 },
};
// Mostly blue bars and chequers, now and then a red, a pied or a white one.
const plumage = () => [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 5][(rand() * 14) | 0];

const ease = (p, i, to, rate, dt) => (p[i] += (to - p[i]) * (1 - Math.exp(-rate * dt)));

export class Company {
  constructor(kind, home, obstacles) {
    Object.assign(this, home, { kind, habit: HABITS[kind], air: 0, turn: rand() * 6.3, way: 1, rest: 14 + rand() * 60 });
    this.ground = this.sites.filter(([x, z]) => !carriageway(x, z));
    // Only things that stand on the ground near a patch can be in the way.
    this.blocks = obstacles.filter(
      (o) => !o.soft && !o.actor && o.vx === undefined && this.ground.some(([x, z]) => Math.abs(o.x - x) < o.w / 2 + 7 && Math.abs(o.z - z) < o.d / 2 + 7)
    );
    this.folk = obstacles.filter((o) => o.actor);
    this.passing = [];
    this.site = 0;
    this.birds = Array.from({ length: this.n }, (_, i) => {
      const seat = this.perches?.[i];
      const pose = restingPose(kind === "pigeon" ? plumage() : 0, rand(), kind === "pigeon" ? 0.92 + rand() * 0.13 : 0.95 + rand() * 0.14);
      const b = { pose, seat, mode: "ground", act: "look", t: rand() * 4, vx: 0, vy: 0, vz: 0, beat: rand(), shy: rand(), puff: rand() * 0.003, tick: rand() * 9, off: [spread(1), spread(1), spread(1)], bow: 0, crane: 0, tip: 0, gaze: 0, clock: rand() * 9 };
      const [x, y, z] = seat ?? this.spot();
      Object.assign(b, { x, y, z, yaw: seat ? seat[3] + spread(0.4) : rand() * 6.3 });
      return b;
    });
  }
  free(x, z, r = 0.3) {
    if (carriageway(x, z)) return false;
    const y = groundHeight(x, z);
    return !this.blocks.some((o) => o.h > y + 0.05 && !(o.minY > y + 0.5) && contactAt(x, z, r, o));
  }
  // An empty place on the current patch.
  spot(player) {
    const [X, Z] = this.ground[this.site];
    let x = X,
      z = Z;
    for (let k = 0; k < 14; k++) {
      const a = rand() * 6.3,
        r = Math.sqrt(rand()) * (1.6 + this.n * 0.16);
      x = X + Math.cos(a) * r;
      z = Z + Math.sin(a) * r;
      if (this.free(x, z) && !(player && Math.hypot(x - player.x, z - player.z) < 1.4) && !this.passing.some((o) => Math.hypot(x - o.x, z - o.z) < 1.1) && !this.birds?.some((o) => Math.hypot((o.tx ?? o.x) - x, (o.tz ?? o.z) - z) < this.habit.room)) break;
    }
    return [x, groundHeight(x, z), z];
  }
  flush(player) {
    if (this.air > 0) return;
    this.air = this.habit.linger * (0.8 + rand() * 0.9);
    this.way = rand() < 0.5 ? -1 : 1;
    const [x, z] = this.loop;
    let sx = 0,
      sz = 0;
    for (const b of this.birds) {
      sx += b.x / this.n;
      sz += b.z / this.n;
    }
    this.turn = Math.atan2(sz - z, sx - x);
    // The alarm runs through the flock from the bird nearest the chair.
    for (const b of this.birds) {
      const far = player ? Math.hypot(b.x - player.x, b.z - player.z) : 3 + rand() * 5;
      if (b.seat && b.mode === "ground" && far > 6) continue;
      if (b.mode === "ground") b.wait = Math.min(0.9, far * 0.035 + rand() * 0.16);
    }
  }
  update(dt, now, player, speed) {
    const { habit } = this,
      reach = clamp(habit.nerve + speed * 0.62, 1, 8);
    // Left alone they still take a turn round the square from time to time.
    if (this.air <= 0 && (this.rest -= dt) < 0) {
      this.rest = 45 + rand() * 80;
      this.flush();
    }
    if (speed > 0.7 && this.birds.some((b) => b.mode === "ground" && Math.abs(b.y - player.y) < 3 && Math.hypot(b.x - player.x, b.z - player.z) < reach)) this.flush(player);
    if (this.air > 0) {
      this.air -= dt;
      this.turn += (this.way * habit.cruise * dt) / this.loop[2];
      if (this.air <= 0) this.descend(player);
    }
    // Walkers and dogs close enough to matter this frame.
    const [cx, cz] = this.ground[this.site];
    this.passing = this.folk.filter((o) => Math.abs(o.x - cx) < 6 && Math.abs(o.z - cz) < 6);
    for (const b of this.birds) {
      if (b.mode === "ground") this.potter(b, dt, now, player, speed);
      else if (b.mode === "fly") this.fly(b, dt, now);
      else this.land(b, dt, now, player);
      const p = b.pose;
      p[P.x] = b.x;
      p[P.y] = b.y;
      p[P.z] = b.z;
      p[P.yaw] = b.yaw;
    }
  }
  // Everybody down again, on the patch furthest from the chair.
  descend(player) {
    const far = ([x, z]) => Math.hypot(x - player.x, z - player.z);
    if (this.ground.length > 1) {
      const order = this.ground.map((s, i) => [far(s) * (0.7 + rand() * 0.5), i]).sort((a, b) => b[0] - a[0]);
      this.site = order[0][1];
    }
    if (far(this.ground[this.site]) < 6) {
      this.air = 2.5;
      return;
    }
    for (const b of this.birds) {
      if (b.mode !== "fly") continue;
      b.mode = "land";
      [b.tx, b.ty, b.tz] = b.seat ?? this.spot(player);
      b.hold = rand() * 0.9;
    }
  }
  potter(b, dt, now, player, speed) {
    const { habit } = this,
      p = b.pose,
      hop = this.kind === "sparrow";
    if (b.wait !== undefined && (b.wait -= dt) < 0) return this.leap(b, player);
    b.t -= dt;
    b.clock += dt;
    let dx = b.x - player.x,
      dz = b.z - player.z,
      d = Math.hypot(dx, dz) || 1,
      crowded = !b.seat && d < 1.5 + speed && Math.abs(b.y - player.y) < 2;
    // They know the walkers, and only step out from under their feet.
    if (!b.seat && !crowded)
      for (const o of this.passing) {
        const x = b.x - o.x,
          z = b.z - o.z,
          near = Math.hypot(x, z);
        if (near > 1.05) continue;
        // Sideways out of the path, not along it.
        const u = Math.cos(o.heading ?? 0),
          v = -Math.sin(o.heading ?? 0),
          side = x * u + z * v < 0 ? -1.6 : 1.6;
        dx = x + u * side;
        dz = z + v * side;
        d = Math.hypot(dx, dz) || 1;
        crowded = true;
        break;
      }
    if (crowded && (b.act !== "flee" || b.t < 0.45)) {
      b.act = "flee";
      b.t = 0.8;
      b.tx = b.x + (dx / d) * 1.8 + spread(0.5);
      b.tz = b.z + (dz / d) * 1.8 + spread(0.5);
    } else if (b.t < 0) this.choose(b, player, speed);
    let pace = 0;
    if (b.act === "walk" || b.act === "flee") {
      const ax = b.tx - b.x,
        az = b.tz - b.z,
        far = Math.hypot(ax, az);
      const off = wrap(Math.atan2(ax, az) - b.yaw);
      b.yaw += clamp(off, -1, 1) * Math.min(1, dt * (b.act === "flee" ? 15 : 5));
      pace = habit.pace * (b.act === "flee" ? 3.2 : 0.85 + 0.3 * b.shy) * Math.max(0, Math.cos(off));
      if (far < 0.08 || !this.free(b.x + Math.sin(b.yaw) * 0.12, b.z + Math.cos(b.yaw) * 0.12, 0.1)) {
        pace = 0;
        b.t = Math.min(b.t, 0);
      }
    }
    // Sparrows cannot walk: they bounce.
    if (hop && pace) {
      b.leg = ((b.leg ?? 0) + dt / 0.2) % 1.35;
      if (b.leg > 1) pace = 0;
    }
    b.pace = lerp(b.pace ?? 0, pace, 1 - Math.exp(-dt * (hop ? 40 : 14)));
    b.x += Math.sin(b.yaw) * b.pace * dt;
    b.z += Math.cos(b.yaw) * b.pace * dt;
    b.y = b.seat ? b.seat[1] : groundHeight(b.x, b.z) + (hop && pace ? 0.03 * Math.sin(Math.PI * Math.min(1, b.leg)) : 0);
    const amp = hop ? 0 : clamp(b.pace / 0.2, 0, 1);
    p[P.step] = (p[P.step] + (b.pace * dt) / (habit.cycle * p[P.size])) % 1;
    p[P.stride] = amp;
    // The head stays put in the world while the body walks under it, then
    // darts ahead: one thrust for each step.
    const q = (p[P.step] * 2) % 1,
      sway = habit.cycle * 0.17;
    p[P.bob] = amp * (q < 0.68 ? lerp(sway, -sway, q / 0.68) : lerp(-sway, sway, smoothstep(q, 0.68, 1))) - (b.act === "doze" ? 0.012 : 0);

    // Glances come in jerks, never as a smooth pan.
    if ((b.tick -= dt) < 0) {
      b.tick = 0.25 + rand() * (b.act === "look" ? 0.9 : 2.5);
      b.gaze = b.act === "look" ? spread(1.4) : spread(0.35);
    }
    let bow = 0,
      preen = 0;
    if (b.act === "peck") bow = b.clock % 0.46 < 0.17 ? 1 : 0.76;
    else if (b.act === "preen") preen = smoothstep(b.t, 0, 0.3);
    b.bow = lerp(b.bow, bow, 1 - Math.exp(-dt * 19));
    const nibble = preen * Math.sin(now * 24 + b.shy * 40) * 0.07;
    const settle = 1 - Math.exp(-dt * 9);
    b.crane = lerp(b.crane, preen ? -0.05 : b.act === "doze" ? -0.22 : 0, settle);
    b.tip = lerp(b.tip, preen ? 0.75 : b.act === "doze" ? 0.2 : b.gaze * 0.06, settle);
    p[P.neck] = b.crane + 1.42 * b.bow + nibble;
    p[P.head] = b.tip + 0.62 * b.bow + nibble;
    ease(p, P.look, preen ? b.side * 2.45 : b.gaze * (1 - b.bow), preen ? 7 : 26, dt);
    ease(p, P.pitch, -0.52 * b.bow, 16, dt);
    ease(p, P.roll, 0, 9, dt);
    ease(p, P.open, preen * 0.05, 10, dt);
    ease(p, P.tuck, 0, 14, dt);
    ease(p, P.fan, 0, 7, dt);
    ease(p, P.fluff, b.puff + (preen || b.act === "doze" ? 0.004 : 0), 2, dt);
    p[P.fluff] += Math.sin(now * 2.4 + b.shy * 9) * 0.0002;
    p[P.flap] = p[P.hand] = 0;
  }
  choose(b, player, speed) {
    const r = rand();
    b.clock = 0;
    b.side = rand() < 0.5 ? -1 : 1;
    if (b.seat) b.act = r < 0.5 ? "look" : r < 0.8 ? "preen" : "doze";
    else b.act = r < 0.42 ? "walk" : r < 0.74 ? "peck" : r < 0.93 ? "look" : "preen";
    b.t = { walk: 1.5 + rand() * 3, peck: 0.9 + rand() * 2.6, look: 0.8 + rand() * 2, preen: 2.5 + rand() * 4, doze: 6 + rand() * 9 }[b.act];
    if (b.act !== "walk") return;
    const [x, , z] = this.spot(player);
    // Company in a stationary chair might mean crumbs.
    const d = Math.hypot(b.x - player.x, b.z - player.z);
    if (speed < 0.25 && d < 9 && rand() < 0.4) {
      const a = Math.atan2(b.x - player.x, b.z - player.z) + spread(0.9);
      b.tx = player.x + Math.sin(a) * 1.75;
      b.tz = player.z + Math.cos(a) * 1.75;
    } else {
      const k = Math.min(1, 1.6 / (Math.hypot(x - b.x, z - b.z) || 1));
      b.tx = lerp(b.x, x, k);
      b.tz = lerp(b.z, z, k);
    }
  }
  leap(b, player) {
    b.wait = undefined;
    b.mode = "fly";
    b.age = 0;
    const a = player ? Math.atan2(b.x - player.x, b.z - player.z) + spread(0.7) : b.yaw,
      v = player ? 1.6 + rand() * 1.6 : 1;
    b.vx = Math.sin(a) * v;
    b.vz = Math.cos(a) * v;
    b.vy = this.kind === "pigeon" ? 2.9 + rand() * 0.9 : 2;
    b.beat = 0.25;
  }
  // Steer with a limited pull, then lean into the turn that results.
  steer(b, dt, vx, vy, vz, pull) {
    const ax = vx - b.vx,
      ay = vy - b.vy,
      az = vz - b.vz,
      k = Math.min(1, (pull * dt) / (Math.hypot(ax, ay, az) || 1));
    b.vx += ax * k;
    b.vy += ay * k;
    b.vz += az * k;
    for (const o of this.birds) {
      if (o === b || o.mode === "ground") continue;
      const x = b.x - o.x,
        y = b.y - o.y,
        z = b.z - o.z,
        d2 = x * x + y * y + z * z;
      if (d2 > 0.6 || d2 < 1e-6) continue;
      const push = (dt * 5) / (d2 + 0.12);
      b.vx += x * push;
      b.vy += y * push;
      b.vz += z * push;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    const flat = Math.hypot(b.vx, b.vz),
      turn = flat > 0.4 ? wrap(Math.atan2(b.vx, b.vz) - b.yaw) * (1 - Math.exp(-dt * 9)) : 0;
    b.yaw += turn;
    ease(b.pose, P.roll, clamp(Math.atan((flat * turn) / (Math.max(dt, 1e-3) * 9.8)), -1.15, 1.15), 7, dt);
    return flat;
  }
  wings(b, dt, rate, reach, lift) {
    const p = b.pose;
    b.beat = (b.beat + rate * dt) % 1;
    b.reach = lerp(b.reach ?? 0, reach, 1 - Math.exp(-dt * 8));
    const a = b.beat * 2 * Math.PI,
      up = Math.max(0, Math.cos(a)) * Math.min(1, b.reach);
    p[P.flap] = lift + b.reach * Math.sin(a);
    p[P.hand] = lift * 0.7 + b.reach * 1.3 * Math.sin(a - 0.8);
    ease(p, P.open, 1 - 0.2 * up, 22, dt);
  }
  // Head level and still, whatever the body does behind it.
  poise(b, dt, pitch, fan, tuck) {
    const p = b.pose;
    ease(p, P.pitch, pitch - 0.36, 7, dt);
    ease(p, P.neck, 0.72, 7, dt);
    ease(p, P.head, -0.34 + 0.7 * pitch, 7, dt);
    ease(p, P.look, 0, 7, dt);
    ease(p, P.fan, fan, 7, dt);
    ease(p, P.tuck, tuck, 6, dt);
    ease(p, P.bob, 0, 9, dt);
    ease(p, P.fluff, 0, 5, dt);
    p[P.stride] = 0;
    b.bow = b.pace = 0;
  }
  fly(b, dt, now) {
    const { habit } = this,
      [cx, cz, R, H] = this.loop,
      floor = groundHeight(cx, cz);
    b.age += dt;
    const wander = now * 0.35 + b.shy * 20,
      lag = this.turn - this.way * b.shy * (2.6 / R),
      x = cx + Math.cos(lag) * R + b.off[0] * 2.1 + Math.sin(wander) * 0.8,
      z = cz + Math.sin(lag) * R + b.off[2] * 2.1 + Math.cos(wander * 1.3) * 0.8,
      y = floor + H + b.off[1] * 1.3 + Math.sin(this.turn * 1.3) * H * 0.13;
    const burst = 1 - smoothstep(b.age, 0.9, 1.9),
      v = habit.cruise,
      gain = 1.1 * (1 - burst);
    let vx = -Math.sin(lag) * this.way * v * (1 - burst) + (x - b.x) * gain,
      vz = Math.cos(lag) * this.way * v * (1 - burst) + (z - b.z) * gain;
    const fast = Math.hypot(vx, vz) || 1,
      k = Math.min(1, (v * 1.3) / fast);
    vx = vx * k + b.vx * burst * 1.4;
    vz = vz * k + b.vz * burst * 1.4;
    const vy = Math.max(burst * 3.6, clamp((y - b.y) * 0.9, -2.5, 3.4));
    const flat = this.steer(b, dt, vx, vy, vz, 13);
    b.y = Math.max(b.y, groundHeight(b.x, b.z) + 0.02);
    const climb = Math.atan2(b.vy, Math.max(1, flat));
    // Between beats the whole flock sails for a moment, wings held in a V.
    const sail = burst < 0.1 && climb < 0.12 && Math.sin(this.turn * 2.1 + b.shy * 0.9) > 0.45;
    this.wings(b, dt, lerp(habit.beat * (0.93 + 0.14 * b.shy), habit.burst, burst), sail ? 0.03 : lerp(0.62, 1.12, burst), sail ? 0.24 : lerp(0.08, 0.3, burst));
    this.poise(b, dt, lerp(climb * 0.6, 0.75, burst), lerp(0.22, 0.95, burst), smoothstep(b.age, 0.25, 0.8));
  }
  land(b, dt, now, player) {
    const { habit } = this;
    if (b.hold > 0) {
      b.hold -= dt;
      this.turn += (this.way * habit.cruise * dt) / (this.loop[2] * this.n);
      return this.fly(b, dt, now);
    }
    if (!b.seat && Math.hypot(b.tx - player.x, b.tz - player.z) < 2.6) [b.tx, b.ty, b.tz] = this.spot(player);
    const dx = b.tx - b.x,
      dz = b.tz - b.z,
      d = Math.hypot(dx, dz) || 1e-3,
      v = clamp(d * 1.25 + 0.3, 0.3, habit.cruise),
      slope = b.ty + Math.min(8, Math.max(0, d - 0.25) * 0.42);
    const flare = 1 - smoothstep(d, 0.5, 2.6);
    this.steer(b, dt, (dx / d) * v, clamp((slope - b.y) * 3, -4.5, 2.5), (dz / d) * v, 15);
    b.y = Math.max(b.y, b.seat ? b.ty : groundHeight(b.x, b.z));
    this.wings(b, dt, lerp(habit.beat, habit.burst * 0.95, flare), lerp(0.05, 0.75, flare), lerp(0.3, 0.42, flare));
    this.poise(b, dt, lerp(-0.12, 0.85, flare), lerp(0.35, 1, flare), 1 - flare);
    if (d > 0.14 || b.y > b.ty + 0.06) return;
    b.mode = "ground";
    if (b.seat) [b.x, b.y, b.z] = b.seat;
    b.vx = b.vy = b.vz = 0;
    // A step or two to spend the last of the speed.
    b.act = b.seat ? "look" : "walk";
    b.t = 0.7;
    b.tx = b.x + Math.sin(b.yaw) * 0.4;
    b.tz = b.z + Math.cos(b.yaw) * 0.4;
    b.pace = 0.5;
    b.crane = b.pose[P.neck];
    b.tip = b.pose[P.head];
  }
}

// Gulls up from the Seine: long glides round a drifting centre, a few beats.
function gulls() {
  const birds = Array.from({ length: 13 }, (_, i) => ({
    pose: restingPose(0, rand(), 0.95 + rand() * 0.12),
    x: spread(60) + (i % 3) * 30 - 30,
    z: -90 + spread(110),
    y: 24 + rand() * 34,
    r: 11 + rand() * 19,
    a: rand() * 6.3,
    way: i % 4 ? 1 : -1,
    beat: rand(),
    luck: rand(),
  }));
  return {
    birds,
    update(dt, now) {
      for (const b of birds) {
        const v = 7.5 + b.luck * 2,
          r = b.r * (1 + 0.35 * Math.sin(now * 0.07 + b.luck * 9)),
          p = b.pose;
        b.a += (b.way * v * dt) / r;
        p[P.x] = b.x + Math.cos(b.a) * r + 26 * Math.sin(now * 0.021 + b.luck * 20);
        p[P.z] = b.z + Math.sin(b.a) * r + 26 * Math.cos(now * 0.017 + b.luck * 30);
        p[P.y] = b.y + 3 * Math.sin(now * 0.11 + b.luck * 40);
        p[P.yaw] = Math.atan2(-Math.sin(b.a) * b.way, Math.cos(b.a) * b.way);
        p[P.roll] = -b.way * Math.atan((v * v) / (9.8 * r)) + 0.06 * Math.sin(now * 0.9 + b.luck * 9);
        const beat = smoothstep(Math.sin(now * 0.31 + b.luck * 50), 0.55, 0.75);
        b.beat = (b.beat + dt * 2.7) % 1;
        const a = b.beat * 2 * Math.PI;
        p[P.flap] = 0.13 + 0.42 * beat * Math.sin(a);
        p[P.hand] = -0.1 + 0.62 * beat * Math.sin(a - 0.8);
        p[P.open] = p[P.tuck] = 1;
        p[P.pitch] = -0.38;
        p[P.neck] = 0.62;
        p[P.head] = -0.2;
        p[P.fan] = 0.35;
      }
    },
  };
}

const CLOSE = 13,
  SIGHT = 150;
export function birds(scene, obstacles) {
  const count = (list) => list.reduce((n, h) => n + h.n, 0),
    near = new Flock(scene, "pigeon", DETAIL.near, 34),
    all = new Flock(scene, "pigeon", DETAIL.far, count(PIGEONS) + 1, true),
    small = new Flock(scene, "sparrow", DETAIL.mid, count(SPARROWS)),
    high = new Flock(scene, "gull", DETAIL.far, 13);
  small.mesh.material.userData.ground = true; // too small to matter in a puddle
  // The light model carries every shadow, and stands in for distant birds.
  let distant = 0;
  all.mesh.onBeforeShadow = () => (all.geometry.instanceCount = all.count);
  all.mesh.onBeforeRender = () => (all.geometry.instanceCount = distant);
  const sky = gulls();
  let pigeons, sparrows;
  const update = (dt, player, speed, now) => {
    // Street furniture arrives after the birds are made, so settle them late.
    pigeons ??= PIGEONS.map((h) => new Company("pigeon", h, obstacles));
    sparrows ??= SPARROWS.map((h) => new Company("sparrow", h, obstacles));
    update.flocks ??= [...pigeons, ...sparrows];
    near.begin();
    all.begin();
    small.begin();
    high.begin();
    const close = [...update.guests],
      away = (b) => Math.hypot(b.x - player.x, b.y - player.y, b.z - player.z);
    for (const c of pigeons) {
      c.update(dt, now, player, speed);
      for (const b of c.birds) {
        const d = away(b);
        if (d < CLOSE) close.push(b);
        else if (d < SIGHT) all.add(b.pose);
      }
    }
    distant = all.count;
    for (const b of close) {
      near.add(b.pose);
      all.add(b.pose);
    }
    for (const c of sparrows) {
      c.update(dt, now, player, speed);
      for (const b of c.birds) if (away(b) < 70) small.add(b.pose);
    }
    sky.update(dt, now);
    for (const b of sky.birds) high.add(b.pose);
    for (const f of [near, all, small, high]) f.end();
  };
  // Pigeons on business of their own, drawn with the others. See passenger.js.
  update.guests = [];
  return update;
}
