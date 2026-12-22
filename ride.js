import * as THREE from "./vendor/three.module.js";
import { WHEELS } from "./physics.js";
import { groundHeight } from "./terrain.js";
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Physics order is drive -x, drive +x, castor -x, castor +x. The model lists the
// drive tyre and then the castor of each side.
const AXLE = [0, 2, 1, 3];
const TRAIL = 0.04; // Castor wheel behind its pivot, as in tyre.js.
const TOWER = [0, -620];
const STEP = 1 / 240;

// A damped spring that behaves the same at any frame rate.
class Spring {
  constructor(k, c) {
    Object.assign(this, { k, c, x: 0, v: 0 });
  }
  to(target, dt) {
    const n = Math.min(24, Math.ceil(dt / STEP)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    if (!Number.isFinite(this.x)) this.stop();
    return this.x;
  }
  stop() {
    this.x = this.v = 0;
  }
}
// Slow, never repeating drift between -1 and 1.
const wander = (t, seed) => (Math.sin(t * 1.0 + seed) + Math.sin(t * 1.618 + seed * 2.3) + Math.sin(t * 2.71 + seed * 5.1)) / 3;

// Draws the simulated chair: body attitude, each strut's travel, the castors,
// loose parts, and a rider who is carried by the seat rather than bolted to it.
export class RidePose {
  constructor(avatar) {
    Object.assign(this, avatar);
    this.q = new THREE.Quaternion();
    this.before = new THREE.Quaternion();
    this.tilt = new THREE.Euler(0, 0, 0, "YXZ");
    this.travel = new Float64Array(WHEELS.length);
    this.squash = new Float64Array(WHEELS.length);
    this.home = this.wheels
      .map((w) => (w.parent === this.rig ? w : w.parent.parent))
      .map((o) => ({ o, y: o.position.y }));
    this.seatY = this.rider.position.y;
    this.springs = {
      fold: new Spring(90, 12),
      sway: new Spring(75, 10),
      seat: new Spring(260, 15),
      shrug: new Spring(150, 11),
      nod: new Spring(110, 14),
      tip: new Spring(80, 12),
      yaw: new Spring(46, 13),
      flexX: new Spring(420, 13),
      flexZ: new Spring(420, 13),
      heave: new Spring(500, 16),
      bagX: new Spring(70, 3.2),
      bagZ: new Spring(95, 3),
      leadX: new Spring(190, 5),
      leadY: new Spring(260, 6),
      leadZ: new Spring(190, 5),
    };
    this.look = { yaw: 0, pitch: 0, hold: 0, wait: 3, quick: false };
    // What the rider's body is asked to do; see rider.js.
    this.act = { lift: 0, shrug: 0, brace: 0, cheer: 0, air: 0, gazeYaw: 0, gazePitch: 0, stickX: 0, stickZ: 0, pace: 1, smile: 0, breath: 0 };
    this.cheer = 0;
    this.proud = 0;
    this.shift = 0;
    this.struck = 0;
  }
  reset() {
    for (const s of Object.values(this.springs)) s.stop();
    this.travel.fill(0);
    this.cheer = 0;
  }
  // Blend the two latest physics ticks into one continuous pose.
  place(s, prior, blend, pos) {
    pos.set(s.x, s.y, s.z).lerp(prior, 1 - blend);
    this.before.fromArray(prior.q);
    this.q.fromArray(s.q);
    this.before.slerp(this.q, blend);
    this.player.position.copy(pos);
    this.player.quaternion.copy(this.before);
  }
  update(s, dt, now, speed, input, surface, company) {
    if (!dt) return;
    this.roll(s, dt, speed, surface);
    this.dangle(s, dt, now, speed, surface);
    if (s.state === "riding") this.sit(s, dt, now, speed, input, company);
  }

  // Wheels: height, spin, castor swing and the flat under each tyre.
  roll(s, dt, speed, surface) {
    const { travel, squash, tyres } = this;
    for (let i = 0; i < WHEELS.length; i++) {
      travel[i] = damp(travel[i], s.wheels[i].travel, 45, dt);
      squash[i] = damp(squash[i], Math.min(i < 2 ? 0.02 : 0.007, s.wheels[i].load * (i < 2 ? 0.0021 : 0.0022)), 40, dt);
    }
    this.home.forEach(({ o, y }, i) => (o.position.y = y + travel[AXLE[i]] - squash[AXLE[i]]));
    for (const arm of this.arms) arm.update(travel[arm.axle]);

    // The ground swings the castors in the simulation; a frame lies between ticks.
    this.casters.forEach((c, n) => {
      const lane = n + 2;
      c.angle += wrap(s.wheels[lane].turn - c.angle) * (1 - Math.exp(-dt * 90));
      c.fork.rotation.y = c.angle;
      const { hubs, axles } = tyres,
        W = WHEELS[lane],
        r = W.r - squash[lane];
      hubs[lane].set(c.x - TRAIL * Math.sin(c.angle), r + travel[lane], c.z - TRAIL * Math.cos(c.angle), r);
      axles[lane].set(Math.cos(c.angle), -Math.sin(c.angle));
    });
    this.wheels.forEach((w, i) => {
      const lane = AXLE[i],
        W = WHEELS[lane],
        r = W.r - squash[lane];
      if (lane < 2) tyres.hubs[lane].set(W.x, r + travel[lane], W.z, r);
      w.rotation.x += (s.wheels[lane].rim * dt) / W.r;
    });
    tyres.wet.value = damp(tyres.wet.value, smoothstep(surface.wet, 0.15, 0.6), surface.wet > 0.15 ? 6 : 0.12, dt);
  }

  // Soft mounts, the satchel and the two loose leads.
  dangle(s, dt, now, speed, surface) {
    const p = this.springs,
      g = clamp(s.heave, -20, 40),
      side = clamp(s.sideForce, -12, 12),
      rattle = surface.rough * smoothstep(speed, 0.6, 5) * (s.grounded ? 1 : 0);
    const buzz = (seed) => Math.sin(now * 71 + seed) * Math.sin(now * 47 + seed * 3.1);
    this.body.rotation.x = p.flexX.to(clamp(-s.accel * 0.0011, -0.012, 0.012), dt) + buzz(1) * rattle * 0.0016;
    this.body.rotation.z = p.flexZ.to(side * 0.0013, dt) + buzz(5) * rattle * 0.0019;
    this.body.position.y = p.heave.to(-g * 0.0004, dt) + buzz(9) * rattle * 0.0007;
    this.recline.rotation.x = -p.flexX.x * 1.6 - clamp(this.springs.fold.v, -2, 2) * 0.004 + buzz(3) * rattle * 0.002;

    // The satchel swings out on its straps and slaps back against the shell.
    p.bagX.to(clamp(s.accel * 0.022 - g * 0.004, -0.4, 0.5), dt);
    if (p.bagX.x < 0) {
      p.bagX.x = 0;
      p.bagX.v *= -0.32;
    }
    this.satchel.rotation.x = Math.min(0.7, p.bagX.x + Math.abs(buzz(2)) * rattle * 0.02);
    this.satchel.rotation.z = clamp(p.bagZ.to(side * 0.014 + s.yawRate * 0.02, dt), -0.24, 0.24);

    const lx = clamp(p.leadX.to(side * 0.0016 + wander(now * 2, 3) * 0.001 * speed * 0.1, dt), -0.03, 0.03),
      ly = clamp(p.leadY.to(-g * 0.0007, dt), -0.02, 0.02),
      lz = clamp(p.leadZ.to(-s.accel * 0.0022, dt), -0.03, 0.03);
    this.leads.forEach((o, i) => o.position.set(lx + buzz(i) * rattle * 0.002, ly, lz));
  }

  // The rider.
  sit(s, dt, now, speed, input, company) {
    const { joints, act, springs: p } = this;
    this.tilt.setFromQuaternion(this.player.quaternion, "YXZ");
    const upright = Math.cos(this.tilt.x) * Math.cos(this.tilt.z) > 0.4 && !s.trick;
    const pitch = upright ? clamp(this.tilt.x, -0.7, 0.7) : 0,
      roll = upright ? clamp(this.tilt.z, -0.5, 0.5) : 0;
    const g = clamp(s.heave, -14, 40),
      slow = 1 - smoothstep(speed, 1, 7),
      throttle = clamp(input.throttle || 0, -1, 1),
      steer = clamp(input.steer || 0, -1, 1);

    // Knees and shoulders take the hit first, the head last. Just before the
    // wheels meet the ground the body folds and tightens.
    act.air = damp(act.air, s.grounded ? 0 : 1, s.grounded ? 14 : 7, dt);
    const near = s.grounded ? 0 : smoothstep(0.34 - s.landIn, 0, 0.26) * smoothstep(-s.vy, 1, 4);
    act.brace = damp(act.brace, Math.max(near, s.trick ? 0.8 : 0, s.righting ? 0.7 : 0), near ? 16 : 5, dt);
    act.lift = clamp(p.seat.to(-g * 0.0017 + act.air * 0.014 - act.brace * 0.012, dt), -0.05, 0.045);
    this.rider.position.y = this.seatY + act.lift;
    act.shrug = clamp(p.shrug.to(g * 0.011 + act.brace * 0.16 + (s.accel < -3 ? 0.04 : 0), dt), -0.12, 0.3);

    // Each wheel that meets a step jolts the rider: the trunk goes on over the
    // corner that stopped, the shoulders jump and the head whips after them.
    if (s.strikeId !== this.struck) {
      this.struck = s.strikeId;
      const hit = Math.min(6, 0.8 + s.strike * 0.7);
      p.fold.v += hit * 0.95;
      p.sway.v -= Math.sign(s.strikeX) * hit * 0.9;
      p.nod.v -= hit * 1.1;
      p.tip.v += Math.sign(s.strikeX) * hit * 0.9;
      p.shrug.v += hit * 0.7;
    }
    // Kerbs and stairs are met leaning in: forward going up, back going down.
    const f = [Math.sin(s.yaw), Math.cos(s.yaw)],
      ahead = 0.75 + speed * 0.12,
      rise = s.grounded ? clamp(groundHeight(s.x + f[0] * ahead, s.z + f[1] * ahead) - s.y, -0.5, 0.5) : 0;
    act.breath = Math.sin(now * (1.75 + speed * 0.03) + 0.3 * Math.sin(now * 0.55));
    // Weight moves from one hip to the other now and then.
    this.shift = damp(this.shift, Math.sin(now * 0.21) > 0.2 ? 1 : -1, 1.6, dt);

    // Positive leans forward; the backrest stops it going the other way.
    const lean = -s.accel * 0.034 - pitch * 0.62 + rise * 0.42 + Math.max(0, g) * 0.007 + act.brace * 0.2 + act.air * 0.05 - this.cheerAt() * 0.05;
    const x = Math.max(-0.085, p.fold.to(clamp(lean, -0.09, 0.5), dt)) + act.breath * 0.008 + 0.012;
    // A touch into the bend as the hand moves, then thrown out by the force. In a
    // slide the rider hangs in to keep the inner tyre down.
    const z =
      p.sway.to(clamp(s.sideForce * (0.021 - 0.044 * s.drift) - steer * 0.05 * smoothstep(speed, 2, 8) - roll * 0.75, -0.32, 0.32), dt) +
      this.shift * 0.017 * slow + wander(now * 0.6, 1) * 0.008;

    this.gaze(s, dt, now, speed, steer, company);
    const turn = p.yaw.x;
    joints.spine.rotation.set(x, turn * 0.16 - s.yawRate * 0.02, z);
    // The head stays level with the horizon and turns ahead of the chair.
    const level = p.nod.to(clamp(-x * 0.75 - pitch * 0.8 + this.look.pitch + Math.max(0, g - 6) * 0.005, -0.62, 0.55), dt),
      tip = p.tip.to(clamp(-z * 0.8 - roll * 0.75 - turn * 0.09, -0.4, 0.4), dt);
    joints.neck.rotation.set(level * 0.5, turn * 0.34, tip * 0.5);
    joints.head.rotation.set(level * 0.5 + wander(now * 0.7, 7) * 0.012, turn * 0.5, tip * 0.5 + wander(now * 0.5, 4) * 0.012);

    // The hand on the stick is never quite still, least of all on rough ground.
    const busy = 0.035 + 0.05 * smoothstep(speed, 2, 12) + clamp(Math.abs(g) * 0.006, 0, 0.12);
    act.stickX = steer + wander(now * 5.2, 2) * busy;
    act.stickZ = throttle + wander(now * 4.3, 9) * busy;
    // The bars of light on the control box: one at rest, all five flat out.
    act.pace = s.boost ? 5 : 1 + 3 * smoothstep(speed, 0.3, 12);

    if (s.proud !== this.proud) {
      if (s.proud > this.proud) this.cheer = 1.55;
      this.proud = s.proud;
    }
    this.cheer = Math.max(0, this.cheer - dt);
    act.cheer = this.cheerAt();
    act.pump = Math.sin(Math.max(0, 1.2 - this.cheer) * 13);
    act.smile = damp(act.smile, this.cheer ? 1.3 : 0.16 + 0.3 * smoothstep(speed, 9, 20) + 0.4 * act.air, this.cheer ? 9 : 1.1, dt);
  }
  // Up quickly, held, and back to the armrest.
  cheerAt() {
    return smoothstep(1.55 - this.cheer, 0, 0.24) * smoothstep(this.cheer, 0, 0.42);
  }
  // Eyes go first, then the head, then the shoulders. Riding, they follow the
  // bend; with time to spare they wander off to the tower or to passers-by.
  gaze(s, dt, now, speed, steer, company = []) {
    const { look, springs: p, act } = this;
    look.wait -= dt;
    look.hold -= dt;
    const busy = Math.abs(steer) > 0.3 || !s.grounded || Math.abs(s.accel) > 4;
    if (busy) look.hold = 0;
    if (look.wait < 0 && !busy) {
      const bearing = (x, z) => wrap(Math.atan2(x - s.x, z - s.z) - s.yaw);
      const tower = bearing(...TOWER),
        friend = company.find((o) => o.actor && Math.abs(bearing(o.x, o.z)) < 1.2 && Math.hypot(o.x - s.x, o.z - s.z) < 7);
      const calm = 1 - smoothstep(speed, 3, 11);
      const pick = Math.random();
      if (friend && pick < 0.45) Object.assign(look, { yaw: bearing(friend.x, friend.z), pitch: 0.02 });
      else if (Math.abs(tower) < 1.15 && pick < 0.75) Object.assign(look, { yaw: tower, pitch: -0.2 });
      else Object.assign(look, { yaw: (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.75), pitch: Math.random() * 0.22 - 0.13 });
      look.hold = lerp(0.55, 1.6 + Math.random() * 1.8, calm);
      look.wait = look.hold + lerp(5, 0.8, calm) + Math.random() * lerp(7, 3, calm);
    }
    const away = look.hold > 0;
    if (!away) look.pitch = damp(look.pitch, s.grounded ? 0.03 : clamp(0.42 - s.landIn, 0, 0.4) * 0.6, 6, dt);
    const lead = clamp(steer * 0.42 * smoothstep(speed, 0.5, 4) + s.yawRate * 0.17, -0.75, 0.75),
      goal = away ? look.yaw : lead;
    p.yaw.to(clamp(goal * 0.86, -0.95, 0.95), dt);
    act.gazeYaw = clamp(goal - p.yaw.x, -0.38, 0.38) + wander(now * 1.7, 6) * 0.025;
    act.gazePitch = wander(now * 1.3, 8) * 0.02;
  }
  // How hard the air and the ride pull at the clothes.
  loads(s) {
    const { sway, seat } = this.springs;
    return [sway.x * 6, seat.v * 2 + s.accel * 0.16];
  }
}
