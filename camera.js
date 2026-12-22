import { grade, groundHeight } from "./terrain.js";
import * as THREE from "./vendor/three.module.js";
import { Follow, NECK, STOOPED } from "./framing.js";
import { aimThrough } from "./seethrough.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Distances are metres. Offset is positive to the rider's right. Keep the
// high lens useful for finding a line; the low one watches the wheels work.
// `aim` raises the point looked at, `turn` is how fast the arm comes round: a
// long one that whips about makes people seasick. `least` is how near the lens
// may come to the rider, `back` how much it backs off before steps.
const views = [
  { distance: 4.9, height: 1.36, side: 0.5, lift: 1.02, aim: 0, turn: 11, fov: 47, reach: 9, iris: 1.05, least: 2, back: 1 },
  { distance: 10.4, height: 5.9, side: 0, lift: 0, aim: 1.65, turn: 6, fov: 46, reach: 22, iris: 0.76, least: 2.9, back: 1 },
  { distance: 2.75, height: 0.52, side: 0.82, lift: 0.5, aim: 0, turn: 11, fov: 54, reach: 6, iris: 1.3, least: 1.8, back: 0.4 },
];
const SHAPE = Object.keys(views[0]),
  // The high view with the tower ahead: lower and wider, so that the wheels and
  // the top of the spire are in one picture.
  VISTA = { height: 4.5, fov: 54.5, lift: 1.65 };
const IDLE = 11, // Seconds of standing still before the camera wanders off.
  STROLL = { distance: 3.7, height: 1.18, least: 1.8 };

// The larger of two, without a corner where one takes over.
const soften = (a, b) => (a + b + Math.hypot(a - b, 0.06)) / 2;
// Unsteady hands: slow sines that never line up.
const sway = (t, seed) => Math.sin(t + seed) * 0.6 + Math.sin(t * 2.17 + seed * 3.7) * 0.28 + Math.sin(t * 4.3 + seed * 1.9) * 0.12;

export class RideCamera {
  constructor(camera, framing) {
    this.camera = camera;
    this.framing = framing;
    this.focus = new THREE.Vector3();
    this.neck = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.eye = new THREE.Vector3();
    this.intro = new THREE.Vector3();
    this.introAim = new THREE.Vector3();
    this.startEye = new THREE.Vector3();
    this.lens = new THREE.Vector3();
    // One arm, with its own lag on every axis.
    this.arm = {
      yaw: new Follow(11),
      pace: new Follow(5),
      turn: new Follow(6),
      bank: new Follow(4.5),
      slide: new Follow(7),
      air: new Follow(5),
      pitch: new Follow(5.5),
      height: new Follow(10),
      surge: new Follow(4),
      drop: new Follow(3),
      climb: new Follow(3),
      clear: new Follow(6),
      idle: new Follow(1.3),
      orbit: new Follow(3.2),
      tilt: new Follow(5),
      overX: new Follow(7),
      overZ: new Follow(7),
      stroll: new Follow(1.5),
      vista: new Follow(1.4),
    };
    // The shape of the view, which eases from one to the next.
    this.shape = Object.fromEntries(SHAPE.map((key) => [key, new Follow(5.5)]));
    this.look = { x: 0, y: 0 };
    this.reset();
  }

  reset() {
    for (const f of Object.values(this.arm)) f.set(0);
    this.yaw = Math.PI;
    this.transition = 1;
    this.still = this.held = this.clock = this.drift = 0;
    this.way = 1;
    this.dip = { x: 0, v: 0, seen: 0 };
    for (const key of SHAPE) this.shape[key].set(views[0][key]);
    this.framing.reset();
  }
  // The game places the camera with the chair after a jump across the map.
  get yaw() {
    return this.arm.yaw.x;
  }
  set yaw(a) {
    this.arm.yaw.set(a);
    for (const key of ["orbit", "clear", "overX", "overZ"]) this.arm[key].set(0);
    this.was = null;
    this.framing.reset();
    this.still = 0;
  }
  get elevation() {
    return this.arm.height.x;
  }
  set elevation(y) {
    this.arm.height.set(y);
  }

  // A wall stops the chair at once, but not whoever films it: the lens runs on
  // for a hand or two and comes back.
  runOn({ x, z }, dt) {
    const { arm, was } = this;
    if (dt > 0) {
      const vx = was ? (x - was.x) / dt : 0,
        vz = was ? (z - was.z) / dt : 0;
      if (was?.vx !== undefined) {
        const dx = was.vx - vx,
          dz = was.vz - vz,
          lost = Math.max(0, 1 - (22 * dt) / (Math.hypot(dx, dz) || 1));
        arm.overX.v += dx * lost;
        arm.overZ.v += dz * lost;
      }
      this.was = was ? { x, z, vx, vz } : { x, z };
    }
    arm.overX.to(0, dt);
    arm.overZ.to(0, dt);
  }

  // A knock pushes the lens down once and lets it come back, no rattle.
  bump(shake, dt) {
    const { dip } = this;
    if (shake > dip.seen + 0.004) dip.v -= (shake - dip.seen) * 13;
    dip.seen = shake;
    const n = Math.ceil(dt / 0.005),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      dip.v += (-190 * dip.x - 17 * dip.v) * h;
      dip.x += dip.v * h;
    }
    return clamp(dip.x, -0.16, 0.06);
  }

  // Left alone, the camera strolls around the rider, and back again where there
  // is no room to go on. The right stick of a gamepad does the same by hand, then
  // settles back behind the chair.
  stroll(dt, calm, speed) {
    const { arm, look, framing } = this;
    this.still = calm ? this.still + dt : 0;
    this.held = look.x || look.y ? 1.4 : Math.max(0, this.held - dt);
    const idle = arm.idle.to(this.still > IDLE ? 1 : 0, dt, this.still ? 1.3 : 4);
    if (look.x || look.y) {
      arm.orbit.set(arm.orbit.x - look.x * 2.6 * dt);
      arm.tilt.set(clamp(arm.tilt.x + look.y * 1.5 * dt, -0.35, 1));
    } else if (this.still > IDLE) {
      const room = framing.open(this.neck, arm.yaw.x + arm.orbit.x + this.way * 0.45, STROLL);
      if (room < 2.8) this.way = -this.way;
      // It starts from wherever the lens is now.
      arm.orbit.set(arm.orbit.x + framing.swing.x + arm.stroll.to(this.way, dt) * idle * 0.085 * dt);
      framing.yield();
    } else if (!this.held || speed > 6) {
      arm.orbit.x = wrap(arm.orbit.x);
      arm.orbit.to(0, dt, this.still ? 1.6 : 3.2);
      arm.tilt.to(0, dt, 3);
    }
    return idle;
  }

  // Whatever else the view is after, the rider is in it from the wheels to the
  // top of the head, or from the shoulders when the lens is right behind him.
  // Returns how high to look.
  frame({ position, fov }, pos, target, close) {
    const away = Math.hypot(position.x - pos.x, position.z - pos.z),
      far = Math.hypot(position.x - target.x, position.z - target.z),
      half = (fov * Math.PI) / 360 - 0.05,
      foot = Math.atan2(position.y - pos.y - 0.95 * smoothstep(close, 0.4, 0.9), away),
      head = Math.atan2(position.y - pos.y - 1.5, away);
    let down = Math.atan2(position.y - target.y, far);
    down = soften(down, foot - half);
    down = -soften(-down, -head - half);
    return position.y - Math.tan(down) * far;
  }

  title(dt, pos, portrait) {
    const { camera, target } = this;
    // The tower holds still while the lens drifts past the chair: the aim
    // never turns, so distant railings are not resampled.
    this.drift += dt;
    const swing = Math.sin(this.drift * 0.19),
      breathe = 0.5 - 0.5 * Math.cos(this.drift * 0.13);
    this.intro.set(
      (portrait ? -0.45 : -1.39 * Math.min(1, camera.aspect / 1.53)) + swing * (portrait ? 0.12 : 0.3),
      (portrait ? 1.22 : 1.27) + breathe * 0.1,
      (portrait ? 5.65 : 4.95) - breathe * 0.35
    );
    this.introAim.set(portrait ? -0.2 : -0.49, portrait ? 1.63 : 0.72, -10);
    camera.position.copy(pos).add(this.intro);
    camera.lookAt(target.copy(camera.position).add(this.introAim));
    camera.fov = portrait ? 48 : 45;
    camera.updateProjectionMatrix();
    this.transition = 0;
    this.lens.set(this.intro.z, 7.5, 1.14);
  }

  update(dt, pos, yaw, vehicle, started, mode, boost, shake, now) {
    const { camera, focus, neck, target, forward, right, eye, arm, framing } = this;
    const portrait = camera.aspect < 0.94;
    focus.copy(pos);
    focus.y += 1;
    neck.copy(pos).y += NECK;
    if (!started) return this.title(dt, pos, portrait);

    const view = views[mode];
    const speed = Math.hypot(vehicle.vx, vehicle.vz);
    const longitudinal = vehicle.vx * Math.sin(yaw) + vehicle.vz * Math.cos(yaw);
    const slip = wrap(Math.atan2(vehicle.vx, vehicle.vz) - yaw);
    const onward = smoothstep(longitudinal, 1, 8);
    const spin = clamp(vehicle.yawRate, -2.2, 2.2);
    // The chair turns first, then the arm swings through and a little past it,
    // towards where the chair is going. The velocity only counts when moving
    // forwards: reversing or spinning on the spot never flips the camera.
    const flying = vehicle.trick || !vehicle.grounded;
    // In a drift it looks where the slide is going, not where the nose points.
    const drift = vehicle.drift ?? 0,
      slide = arm.slide.to(drift * onward, dt, drift ? 7 : 5);
    const aim = yaw + clamp(slip, -0.9, 0.9) * onward * lerp(0.46, 0.78, slide) + spin * onward * 0.11;
    // In the air the arm keeps its line and lets the chair do the turning.
    arm.yaw.turn(aim, dt, flying ? 3.5 : this.shape.turn.x);
    const pace = smoothstep(arm.pace.to(speed, dt), 0, 25);
    const bend = spin * smoothstep(longitudinal, 1, 9);
    const turn = arm.turn.to(bend * 0.052, dt),
      bank = arm.bank.to(bend * 0.032 * pace - clamp(slip, -0.6, 0.6) * slide * 0.06, dt);
    // Drop under the chair in the air, so a small hop reads as a big one.
    const air = arm.air.to(vehicle.grounded ? 0 : clamp(vehicle.airTime * 2.2, 0, 1), dt, vehicle.grounded ? 8 : 5);
    const pitch = arm.pitch.to(clamp(vehicle.vy * 0.042, -0.31, 0.32), dt);
    const height = arm.height.to(pos.y, dt, vehicle.grounded ? 10 : 5);
    const elevation = (arm.height.x = pos.y + 0.5 * Math.tanh((height - pos.y) / 0.5));
    this.runOn(pos, dt);
    // The arm stretches as the chair pulls away and closes up as it brakes.
    const surge = arm.surge.to(clamp(vehicle.accel * 0.05, -0.42, 0.34), dt);
    const idle = this.stroll(dt, speed < 0.25 && Math.abs(spin) < 0.05 && vehicle.state === "riding", speed);

    // Under leaves the high view comes down: see framing.js. It is known in the
    // other views too, so that changing over never goes through a crown.
    const own = this.held > 0 || this.still > IDLE;
    framing.look(dt, pos, vehicle, arm.yaw.x + arm.orbit.x, aim + (own ? arm.orbit.x : 0), views[1]);
    const stoop = mode === 1 ? framing.stoop.x : 0,
      under = { ...STOOPED, height: framing.brow.x };
    const gardens = smoothstep(-pos.z, 38, 61),
      facing = smoothstep(-Math.cos(arm.yaw.x + arm.orbit.x + framing.swing.x), 0.79, 0.98) * (1 - smoothstep(Math.abs(pos.x), 20, 60)),
      open = facing * (1 - pace) * (1 - gardens) * (1 - framing.stoop.x);
    if (framing.fresh) arm.vista.set(open);
    const vista = mode === 1 ? arm.vista.ease(open, dt) : 0;
    // Dampen the length and height of a rigid boom instead of lagging the
    // whole eye in world space. This keeps the rider's size stable at speed.
    const shape = {};
    for (const key of SHAPE) shape[key] = lerp(lerp(view[key], VISTA[key] ?? view[key], vista), under[key] ?? view[key], stoop);
    // With a wall between this view and the next there is no way across: cut.
    const cut = mode !== this.mode && framing.apart(camera.position, neck, arm.yaw.x + arm.orbit.x + framing.swing.x, shape);
    this.mode = mode;
    for (const key of SHAPE) {
      if (cut) this.shape[key].set(shape[key]);
      shape[key] = this.shape[key].to(shape[key], dt);
    }
    // Steps and ledges ahead: back off and look over the edge, or up the
    // flight, before the wheels get there.
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw),
      here = groundHeight(pos.x, pos.z);
    let down = 0,
      up = 0;
    for (let d = 1.5; d <= 9; d += 1.5) {
      const rise = groundHeight(pos.x + fx * d, pos.z + fz * d) - here,
        near = 1 - smoothstep(d, 5, 11);
      down = Math.max(down, -rise * near);
      up = Math.max(up, rise * near);
    }
    const drop = arm.drop.to(smoothstep(down, 0.12, 1.7), dt),
      climb = arm.climb.to(smoothstep(up, 0.12, 1.5), dt);

    // The lens widens with speed and the boom shortens to hold the rider's size.
    const room = 1 - idle;
    const stretch =
      lerp(shape.distance - pace * 0.42 + boost * 0.3 + surge + air * 0.5 + (drop * 0.9 + climb * 0.7) * shape.back, STROLL.distance, idle) *
      (portrait ? 1.08 : 1);
    const ahead = 3.45 + pace * 3.4;
    const wide = Math.min(1, camera.aspect / 1.08) * room,
      offset = shape.side * wide;
    const tall = lerp(shape.height * (1 - 0.14 * pace - 0.3 * air) + drop * 1.25, STROLL.height, idle) + arm.tilt.x * 2.4,
      least = lerp(shape.least, STROLL.least, idle);
    framing.choose(dt, { heading: arm.yaw.x + arm.orbit.x, distance: stretch, height: tall, side: offset, aside: view.side * wide, least, fixed: own });
    const heading = arm.yaw.x + arm.orbit.x + framing.swing.x;
    forward.set(Math.sin(heading), 0, Math.cos(heading));
    right.set(-forward.z, 0, forward.x);
    eye.set(pos.x + arm.overX.x + framing.dodge.x.x, pos.y, pos.z + arm.overZ.x + framing.dodge.z.x).addScaledVector(forward, -stretch).addScaledVector(right, offset * framing.hand.x);
    eye.y = elevation + tall;
    target
      .copy(pos)
      .addScaledVector(forward, lerp(ahead, 0.2, Math.max(idle, Math.min(1, Math.abs(arm.orbit.x) * 1.4))))
      .addScaledVector(right, offset * framing.hand.x * 0.65 - ahead * turn);
    target.y = elevation + lerp(1.38 + pitch + shape.aim, 1.02, idle);
    // Keep the entire skyline in the chase shot at low speeds.
    const towerView = facing * room;
    target.y += shape.lift * (1 - pace) * towerView * (1 - drop) - (0.68 * (1 - towerView) + drop * 0.85 - climb * 0.35) * room;

    // Look down the sloping garden walk instead of pointing skyward
    // while the chair disappears below the frame.
    const run = grade(target.x, target.z) - grade(pos.x, pos.z);
    target.y += (clamp(run, -0.74, 0.53) - gardens * towerView * (shape.lift * (1 - pace) * 0.68 + 0.21)) * room;
    // Ride over whatever lies under the arm.
    const rise = Math.max(framing.rise, framing.lift(neck, eye));
    if (framing.fresh) arm.clear.set(rise);
    eye.y += arm.clear.ease(rise, dt) + clamp(grade(eye.x, eye.z) - grade(pos.x, pos.z), -0.58, 0);

    // Ease from the menu into the chase shot, including its initial pitch.
    this.transition = Math.min(1, this.transition + dt / 1.1);
    const opening = 1 - smoothstep(this.transition, 0, 1);
    if (opening > 0) {
      this.introAim.normalize().multiplyScalar(eye.distanceTo(target));
      eye.lerp(this.startEye.copy(pos).add(this.intro), opening);
      target.lerp(this.startEye.add(this.introAim), opening);
    }
    // Held, not bolted: a slow float at rest that tightens and quickens with speed.
    this.clock += dt * (0.7 + pace * 1.5);
    const t = this.clock,
      hand = 0.011 + pace * 0.012 + boost * 0.006,
      knock = this.bump(shake, dt);
    eye.y += knock + sway(t, 1) * hand;
    eye.addScaledVector(right, sway(t, 4) * hand * 1.3);
    target.y += knock * 0.45 + sway(t * 0.9, 7) * hand * 1.5;
    target.addScaledVector(right, sway(t * 0.8, 9) * hand * 1.7);

    const boom = framing.place(dt, neck, eye, least);
    camera.position.copy(eye);
    // Keep the lens pointing toward the horizon when a wall shortens the boom.
    target.y = lerp(focus.y, target.y, boom);
    camera.fov = lerp(shape.fov + (pace * 12 + boost * 5 + slide * 4) * room - idle * 7 + (portrait ? 5 : 0), portrait ? 48 : 45, opening);
    camera.updateProjectionMatrix();
    target.y = lerp(this.frame(camera, pos, target, framing.close), target.y, opening);
    camera.lookAt(target);
    camera.rotateZ(bank * room + sway(t * 0.7, 12) * hand * 0.16);
    aimThrough(dt, camera, focus, framing.thin);
    // The CoC follows the actual subject depth, including camera collisions.
    const subject = focus.sub(camera.position).dot(camera.getWorldDirection(forward));
    this.lens.set(
      Math.max(0.25, subject),
      lerp(shape.reach + arm.pace.x * 0.46, 7.5, opening),
      lerp(shape.iris, 1.14, opening)
    );
  }
}
