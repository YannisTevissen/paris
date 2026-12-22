import * as THREE from "./vendor/three.module.js";
import { chairMaterials, pillow, turned, pipe, put, soil, wheel } from "./chair.js";
import { fuse, hardware } from "./fuse.js";
import { contactAt, projectBody, segment } from "./contacts.js";
import { carriageway, groundHeight, inPool } from "./terrain.js";

// A small four-wheeled errand robot that dozes at the edge of the square. Same pearl shell, same
// wheels, same leather: when the chair rolls by it wakes, and keeps it company for a minute.
const HOME = [16.3, 56.4, -2.1],
  NOTICE = 6.5,
  STAY = 65,
  AGAIN = 200,
  R = 0.085,
  BODY = 0.29,
  STEP = 0.075;
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function build(scene) {
  const M = chairMaterials(),
    root = new THREE.Group(),
    body = new THREE.Group(),
    eyes = new THREE.Group(),
    mast = new THREE.Group();
  M.led.color.set("#fff4e2");
  M.leather.roughness = 0.9;
  const cloth = Object.assign(new THREE.MeshStandardMaterial({ color: "#c8472a", roughness: 0.9, side: THREE.DoubleSide }), { name: "flag" });
  root.add(body);
  // A loaf of a shell on a dark tub, higher at the brow than at the tail.
  const floor = (z, low) => low + 0.035 * Math.abs(z / 0.29) ** 3,
    roof = (x, z, high) => high + 0.028 * (z / 0.29) - 0.03 * (z / 0.29) ** 4 - 0.016 * (x / 0.19) ** 2,
    taper = (y) => 1 - 0.09 * smoothstep(y, 0.28, 0.46);
  const loaf = (low, high) => (v) => {
    v.y = lerp(floor(v.z, low), roof(v.x, v.z, high), (v.y + 1) / 2);
    v.x *= taper(v.y);
  };
  // Whether a point is inside the shell, and from that where its skin is along one axis:
  // whatever is fixed to it follows the curve exactly.
  const inside = (x, y, z) => {
    const u = Math.abs(x) / taper(y) / 0.182,
      low = floor(z, 0.165),
      h = Math.abs(((y - low) / (roof(u * 0.182, z, 0.45) - low)) * 2 - 1);
    return (u ** 3.4 + h ** 3.4) ** (3.2 / 3.4) + Math.abs(z / 0.292) ** 3.2 < 1;
  };
  const skin = (from, to, at) => {
    for (let i = 0; i < 18; i++) {
      const m = (from + to) / 2;
      if (at(m)) from = m;
      else to = m;
    }
    return from;
  };
  const front = (x, y) => skin(0, 0.3, (z) => inside(x, y, z)),
    top = (x, z) => skin(0.32, 0.5, (y) => inside(x, y, z));
  const low = (x, y) => 0.62 * smoothstep(-y, -0.3, -0.16);
  soil(put(body, pillow(0.182, 1, 0.292, { edge: 3.4, soft: 3.2, around: 56, rings: 28, bend: loaf(0.165, 0.45) }), M.pearl), low);
  put(body, pillow(0.17, 1, 0.272, { edge: 4, soft: 3.4, around: 36, rings: 14, bend: loaf(0.085, 0.2) }), M.trim).userData.dust = 0.5;
  // The dark visor wraps the front, and the eyes live behind it.
  put(body, pillow(0.132, 0.058, 0.006, { edge: 3.2, soft: 2.6, around: 48, rings: 24, bend: (v) => ((v.y += 0.335), (v.z += front(v.x, v.y))) }), M.screen);
  M.screen.emissiveIntensity = 0.02;
  eyes.position.set(0, 0.338, front(0.047, 0.338) + 0.005);
  body.add(eyes);
  for (const s of [-1, 1]) put(eyes, pillow(0.0165, 0.021, 0.0045, { edge: 2.2, around: 24, rings: 8 }), M.led, s * 0.047, 0, 0);
  // A lid of the same leather, held down by two straps, and a light bar at the tail.
  const lid = (x, thick) => (v) => {
    const [a, b] = [v.x + x, -v.y - 0.03];
    v.set(a, top(a, b) + v.z + thick, b);
  };
  put(body, pillow(0.118, 0.15, 0.011, { edge: 4.6, soft: 2.6, around: 48, rings: 20, bend: lid(0, 0.001) }), M.leather);
  for (const s of [-1, 1]) put(body, pillow(0.0095, 0.158, 0.003, { edge: 6, around: 28, rings: 8, bend: lid(s * 0.066, 0.012) }), M.stitch);
  const bar = [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12].map((x) => [x, 0.315, -front(x, 0.315) - 0.001]);
  put(body, pipe(bar, 0.0055, 32, 8), M.tail);
  for (const z of [0.3, -0.298]) put(body, pipe([[-0.135, 0.176, z * 0.86], [-0.075, 0.176, z], [0.075, 0.176, z], [0.135, 0.176, z * 0.86]], 0.0115, 24, 8), M.trim).userData.dust = 0.6;
  // A whip with a pennant, so that nobody trips over it.
  mast.position.set(-0.115, 0.42, -0.2);
  body.add(mast);
  put(mast, turned([[0, 0], [0.011, 0], [0.011, 0.02], [0.006, 0.026], [0, 0.026]], 16).rotateZ(Math.PI / 2), M.trim);
  put(mast, pipe([[0, 0.01, 0], [0, 0.25, -0.002], [0, 0.5, -0.012]], 0.0021, 10, 6), M.trim);
  const flag = new THREE.PlaneGeometry(0.125, 0.085, 8, 3);
  for (let i = 0, p = flag.attributes.position; i < p.count; i++) {
    const t = p.getX(i) / 0.125 + 0.5;
    p.setXYZ(i, 0.007 * Math.sin(t * 5.5) * t, p.getY(i) * (1 - 0.8 * t) - 0.008 * t, -t * 0.122);
  }
  flag.computeVertexNormals();
  put(mast, flag, cloth, 0, 0.45, -0.011);
  const wheels = [];
  for (const x of [-1, 1])
    for (const z of [0.172, -0.172]) {
      const w = wheel({ ...M, tyre: M.trim }, R, 0.05, 0, 5, x);
      w.position.set(x * 0.196, R, z);
      put(root, pipe([[x * 0.13, 0.15, z * 0.7], [x * 0.155, 0.13, z * 0.9], [x * 0.168, R, z]], 0.011, 10, 8), M.graphite).userData.dust = 0.5;
      root.add(w);
      wheels.push(w);
    }
  const metal = hardware("dark_metal"),
    plain = new Set([M.graphite, M.trim, M.alloy, M.chrome, M.stitch]);
  for (const m of fuse(root, (mat) => (plain.has(mat) ? metal : mat))) {
    m.userData.static = true;
    if (/led|tail|screen/.test(m.material.name)) m.castShadow = false;
  }
  scene.add(root);
  return { root, body, eyes, mast, wheels, led: M.led, tail: M.tail };
}

export class Cousin {
  constructor(scene, obstacles, model = build(scene)) {
    this.model = model;
    this.obstacles = obstacles;
    [this.x, this.z, this.yaw] = HOME;
    Object.assign(this, { state: "asleep", v: 0, age: 0, rest: 0, balk: 0, detour: -9, way: 1, scan: 0, near: [], hop: 0, rise: 0, twirl: 0, lid: 0, blink: 3, glow: 0 });
    this.y = this.floor = groundHeight(this.x, this.z);
    // People, dogs and cars take it for somebody and walk round it. The chair never touches it:
    // once you are near it gives way instead (see update and yieldTo).
    this.ob = { actor: true, soft: true, feet: [], label: "robot" };
    this.stand();
    obstacles.push(this.ob);
    // The title screen shows the square before anything has moved.
    model.root.position.set(this.x, this.y, this.z);
    model.root.rotation.y = this.yaw;
  }
  stand() {
    this.floor = groundHeight(this.x, this.z);
    segment(this.ob, this.x, this.z, this.x, this.z, BODY);
    this.ob.heading = this.yaw;
    this.ob.minY = this.floor;
    this.ob.h = this.floor + 0.5;
  }
  update(dt, w) {
    const { vehicle: s, speed } = w,
      away = Math.hypot(this.x - s.x, this.z - s.z);
    dt = Math.min(dt, 0.05);
    this.age += dt;
    this.ob.soft = away < 4.5;
    if (this.state === "asleep") {
      this.rest -= dt;
      if (this.ob.soft) {
        this.look(dt);
        this.yieldTo(s, dt);
        this.strayed ||= Math.hypot(this.x - HOME[0], this.z - HOME[1]) > 0.1;
      }
      if (this.rest < 0 && away < NOTICE && speed < 9 && speed > 0.2 && Math.abs(s.y - this.y) < 0.6) this.wake(w);
      // It never vanishes while you look: it finds its place again behind your back.
      else if (this.strayed && away > 45 && !this.seen(w)) this.park();
    } else {
      this.look(dt);
      this[this.state](dt, w, away);
    }
    this.pose(dt, w, away);
  }
  seen({ camera }) {
    const e = camera.matrixWorld.elements,
      dx = this.x - e[12],
      dz = this.z - e[14];
    return -(dx * e[8] + dz * e[10]) > 0.35 * Math.hypot(dx, dz);
  }
  turnTo(state) {
    this.state = state;
    this.age = this.balk = 0;
  }
  wake({ vehicle: s, sound }) {
    this.turnTo("greeting");
    this.hops = s.hopId;
    this.proud = s.proud;
    // On whichever side it already is.
    this.side = (this.x - s.x) * -Math.cos(s.yaw) + (this.z - s.z) * Math.sin(s.yaw) > 0 ? 1 : -1;
    sound?.chirp(this.x, this.y + 0.4, this.z, 1);
  }
  park() {
    [this.x, this.z, this.yaw] = HOME;
    this.strayed = false;
    this.stand();
  }

  // --- What it is up to ---
  greeting(dt, { vehicle: s }) {
    this.v *= Math.exp(-dt * 6);
    this.turn(Math.atan2(s.x - this.x, s.z - this.z), 4, dt);
    if (this.age > 0.9) this.turnTo("following");
  }
  following(dt, w, away) {
    const { vehicle: s, speed, sound } = w,
      f = [Math.sin(s.yaw), Math.cos(s.yaw)],
      wide = 1.35 + Math.min(0.5, speed * 0.05),
      ahead = 0.45 + Math.min(0.7, speed * 0.06),
      tx = s.x - f[1] * this.side * wide + f[0] * ahead,
      tz = s.z + f[0] * this.side * wide + f[1] * ahead,
      dx = tx - this.x,
      dz = tz - this.z,
      off = Math.hypot(dx, dz);
    if (off < 0.35 && speed < 0.4) {
      // Side by side at rest: it faces where you face, and turns when you turn.
      this.v *= Math.exp(-dt * 7);
      this.turn(s.yaw, 5, dt);
    } else this.drive(dt, s.vx + dx * 2.2, s.vz + dz * 2.2, 13.5);
    this.yieldTo(s, dt);
    // It hops when you hop, as well as it can, and spins for a flip well landed.
    if (s.hopId !== this.hops) (this.hops = s.hopId), (this.jumpIn = 0.22);
    if (this.jumpIn > 0 && (this.jumpIn -= dt) <= 0) this.rise = 1.5;
    if (s.proud !== this.proud) (this.proud = s.proud), (this.twirl = Math.PI * 2);
    if (this.age > STAY || away > 24 || this.balk > 4 || Math.abs(s.y - this.y) > 6) {
      this.turnTo("parting");
      sound?.chirp(this.x, this.y + 0.4, this.z, -1);
    }
  }
  // One long look after you, two blinks, and home.
  parting(dt, { vehicle: s }) {
    this.v *= Math.exp(-dt * 5);
    this.turn(Math.atan2(s.x - this.x, s.z - this.z), 3, dt);
    this.yieldTo(s, dt);
    if (this.age > 1.8) this.turnTo("homing");
  }
  homing(dt, { vehicle: s }) {
    const dx = HOME[0] - this.x,
      dz = HOME[1] - this.z,
      off = Math.hypot(dx, dz);
    if (off > 0.25) this.drive(dt, (dx / off) * Math.min(1.6, off * 1.5), (dz / off) * Math.min(1.6, off * 1.5), 1.6);
    else {
      this.v *= Math.exp(-dt * 7);
      this.turn(HOME[2], 2, dt);
    }
    this.yieldTo(s, dt);
    // Home, or as near as it can get for now.
    if ((off < 0.25 && Math.abs(wrap(HOME[2] - this.yaw)) < 0.05) || this.balk > 5 || this.age > 70) {
      this.strayed = off > 0.3;
      this.v = 0;
      this.rest = AGAIN;
      this.turnTo("asleep");
    }
  }

  // --- Getting about ---
  turn(to, rate, dt) {
    this.yaw = wrap(this.yaw + clamp(wrap(to - this.yaw) * rate, -5, 5) * dt);
  }
  look(dt) {
    if ((this.scan -= dt) > 0) return;
    this.scan = 0.2;
    this.near = this.obstacles.filter((o) => o !== this.ob && !o.soft && Math.abs(o.x - this.x) < o.w / 2 + 5 && Math.abs(o.z - this.z) < o.d / 2 + 5 && o.h > this.floor + 0.05 && !(o.minY > this.floor + 0.6));
  }
  // Can it roll on to there from here? Not down steps, into the road or the water.
  passable(x, z) {
    return !carriageway(x, z) && !inPool(x, z) && Math.abs(groundHeight(x, z) - groundHeight(this.x, this.z)) < STEP + 0.3 * Math.hypot(x - this.x, z - this.z);
  }
  drive(dt, vx, vz, most) {
    // Steer round what lies ahead before touching it.
    this.wall = null;
    const reach = 0.5 + this.v * 0.28,
      u = Math.sin(this.yaw),
      v = Math.cos(this.yaw);
    for (const o of this.near) {
      const c = contactAt(this.x + u * reach, this.z + v * reach, BODY + 0.22, o);
      if (!c) continue;
      this.wall = c;
      const along = c.nx * v - c.nz * u > 0 ? 1 : -1,
        k = Math.min(1, c.depth / 0.4) * (1.5 + this.v);
      vx += (c.nx * 0.6 + v * along) * k;
      vz += (c.nz * 0.6 - u * along) * k;
    }
    // Held up by something long: go along it for a while, one way and then the other.
    if ((this.detour -= dt) > 0) [vx, vz] = this.along;
    const want = Math.min(most, Math.hypot(vx, vz)),
      bend = wrap(Math.atan2(vx, vz) - this.yaw);
    if (want > 0.05) this.turn(this.yaw + bend, 6, dt);
    const goal = want * Math.max(0, Math.cos(bend)) ** 2;
    this.v += clamp(goal - this.v, -14 * dt, 8 * dt);
    const hold = this.passable(this.x + Math.sin(this.yaw) * (0.36 + this.v * 0.06), this.z + Math.cos(this.yaw) * (0.36 + this.v * 0.06));
    if (!hold) this.v = 0;
    const { x, z } = this;
    this.go(Math.sin(this.yaw) * this.v * dt, Math.cos(this.yaw) * this.v * dt);
    // What counts is the way made, not how fast the wheels turn.
    const made = Math.hypot(this.x - x, this.z - z) / dt;
    this.balk = made > 0.35 * want && made > 0.1 ? Math.max(0, this.balk - dt * 0.7) : this.balk + (want > 0.4 ? dt : 0);
    if (this.balk < 0.5 || this.detour > -0.6 || !this.wall) return;
    const { nx, nz } = this.wall,
      again = this.detour > -4;
    // The same way as last time if that got it anywhere.
    if (!again) this.way = nz * vx - nx * vz > 0 ? 1 : -1;
    else if (this.balk > 1.4) this.way *= -1;
    this.along = [(nz * this.way + nx * 0.25) * 2.6, (-nx * this.way + nz * 0.25) * 2.6];
    this.detour = 3;
  }
  go(dx, dz) {
    const { x, z } = this;
    this.x += dx;
    this.z += dz;
    this.floor = groundHeight(this.x, this.z);
    if (projectBody(this, BODY, 0, 0, this.near)) this.v *= 0.9;
    if (!this.passable.call({ x, z }, this.x, this.z)) (this.x = x), (this.z = z), (this.v = 0);
    this.stand();
  }
  // Out from under the wheels, whatever it was doing.
  yieldTo(s, dt) {
    const f = [Math.sin(s.yaw), Math.cos(s.yaw)];
    for (const k of [-0.3, 0.32]) {
      const dx = this.x - s.x - f[0] * k,
        dz = this.z - s.z - f[1] * k,
        d = Math.hypot(dx, dz) || 1e-3,
        over = 0.86 - d;
      if (over <= 0) continue;
      const step = Math.min(over, (4 + Math.hypot(s.vx, s.vz) * 1.2) * dt);
      this.go((dx / d) * step, (dz / d) * step);
    }
  }

  // --- How it looks ---
  pose(dt, { night, now }, away) {
    const { model: m } = this,
      awake = this.state !== "asleep";
    m.root.visible = away < 95;
    if (!m.root.visible) return;
    const u = Math.sin(this.yaw),
      v = Math.cos(this.yaw),
      at = (a, b) => groundHeight(this.x + u * a + v * b, this.z + v * a - u * b),
      fore = at(0.17, 0),
      aft = at(-0.17, 0),
      left = at(0, 0.19),
      right = at(0, -0.19),
      ease = 1 - Math.exp(-dt * 22);
    this.y += ((fore + aft + left + right) / 4 - this.y) * (awake ? ease : 1);
    // The little jump, and the springs taking it back.
    this.rise -= 9.8 * dt;
    this.hop += this.rise * dt;
    if (this.hop < 0) {
      this.squat = Math.max(this.squat ?? 0, -this.rise * 0.012);
      this.hop = 0;
      this.rise = this.rise < -0.7 ? -this.rise * 0.3 : 0;
    }
    this.squat = (this.squat ?? 0) * Math.exp(-dt * 9);
    if (this.twirl > 0) this.twirl = Math.max(0, this.twirl - dt * (2 + this.twirl * 2.2));
    const push = (this.v - (this.was ?? this.v)) / Math.max(dt, 1e-3);
    this.was = this.v;
    this.nod = lerp(this.nod ?? 0, clamp(-push * 0.012, -0.09, 0.09), 1 - Math.exp(-dt * 10));
    m.root.position.set(this.x, this.y + this.hop, this.z);
    m.root.rotation.set(-Math.atan2(fore - aft, 0.34), this.yaw + this.twirl, Math.atan2(left - right, 0.38), "YXZ");
    m.body.position.y = -this.squat - (awake ? 0 : 0.012);
    m.body.rotation.x = this.nod;
    m.body.rotation.z = 0.02 * Math.sin(now * 2.3) * (awake ? 1 : 0);
    m.mast.rotation.x = -this.nod * 2.5 - this.v * 0.018 + 0.03 * Math.sin(now * 5 + this.v);
    m.mast.rotation.z = 0.035 * Math.sin(now * 3.1);
    for (const w of m.wheels) w.rotation.x += (this.v * dt) / R;
    // Eyes: shut in its sleep, wide when it sees you, a blink now and then, two to say goodbye.
    if ((this.blink -= dt) < -0.16) this.blink = 1.5 + 3 * Math.abs(Math.sin(now * 3.7));
    const signal = (this.state === "greeting" || this.state === "parting") && Math.sin(this.age * 14) < -0.2,
      open = !awake ? 0.12 : this.blink < 0 || signal ? 0.1 : this.state === "greeting" ? 1.25 : 1;
    this.lid += (open - this.lid) * (1 - Math.exp(-dt * 30));
    m.eyes.scale.y = Math.max(0.1, this.lid);
    m.eyes.position.x = awake ? 0.012 * Math.sin(now * 0.9) * Math.sin(now * 0.37) : 0;
    this.glow += ((awake ? 1 : 0.12 + 0.08 * Math.sin(now * 1.1)) - this.glow) * (1 - Math.exp(-dt * 6));
    m.led.emissiveIntensity = this.glow * (2.6 + 2.5 * night);
    m.tail.emissiveIntensity = this.glow * (0.5 + 1.8 * night) + (awake && push < -1.5 ? 1.5 : 0);
  }
}
