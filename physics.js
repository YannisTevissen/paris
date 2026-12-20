import { initStunts, updateStance, finishStance, tryRailCapture, stepRail, exitRail } from "./stunts.js";

// Metres, seconds, radians. Drive velocities are projected onto the horizontal plane.
// The motors have arcade top speeds, but tyres share their available force between axes.
export const TUNE = {
  cruise: 14,
  boost: 26,
  reverse: -4,
  accel: 6.5,
  boostAccel: 10,
  brake: 9,
  coast: 5,
  drag: 0.0034,
  rolling: 0.12,
  grip: 13,
  steerLow: 1.7,
  steerHigh: 0.2,
  steerFalloff: 12,
};
const G = 9.81;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapped = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (x) => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const follow = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

export function createVehicle() {
  return initStunts({
    x: 0,
    y: 0,
    z: 26,
    vx: 0,
    vz: 0,
    vy: 0,
    yaw: Math.PI,
    yawRate: 0,
    grounded: true,
    nitro: 100,
    pitch: 0,
    roll: 0,
    suspension: 0,
    springVelocity: 0,
    airTime: 0,
    spin: 0,
    flip: 0,
    flipping: false,
    boost: false,
    impact: 0,
    slip: 0,
    drift: 0,
    drive: 0,
    braking: false,
    sideForce: 0,
    health: 100,
    state: "riding",
    crashTimer: 0,
    crashPitch: 0,
    crashRoll: 0,
    crashAngular: 0,
    damageCooldown: 0,
    lastDamage: 0,
    hitId: 0,
    crashId: 0,
    cause: "",
    peakHeight: 0,
  });
}
function airborne(s, vy) {
  finishStance(s);
  s.grounded = false;
  s.vy = vy;
  s.airTime = 0;
  s.spin = s.flip = 0;
  s.flipping = false;
  s.peakHeight = s.y;
  s.boost = s.braking = false;
  s.drive = s.sideForce = s.drift = 0;
}
export function jumpVehicle(s) {
  if (s.state !== "riding") return false;
  if (s.rail) {
    exitRail(s, "jump", true);
    return true;
  }
  if (!s.grounded) return false;
  airborne(s, 3.8 + Math.max(0, s.vy) * 0.55);
  return true;
}
export function flipVehicle(s, dir) {
  if (s.grounded || s.state !== "riding" || s.rail) return false;
  s.flipTarget = (s.flipping ? s.flipTarget : s.tiltPitch) + dir * Math.PI * 2;
  s.flipping = true;
  return true;
}
export function hurtVehicle(s, damage, cause, fall = false, side = 1) {
  if (s.state !== "riding" || (s.damageCooldown > 0 && !fall)) return;
  s.health = clamp(s.health - damage, 0, 100);
  s.lastDamage = damage;
  s.cause = cause;
  s.hitId++;
  s.damageCooldown = 0.4;
  if (s.health > 0 && !fall) return;
  finishStance(s, false);
  if (s.rail) exitRail(s, "fall");
  s.state = s.health <= 0 ? "dead" : "fallen";
  s.boost = s.braking = false;
  s.crashTimer = 0;
  s.crashId++;
  s.crashAngular = side * (2 + Math.min(damage / 20, 3));
  s.crashPitch = s.pitch + s.tiltPitch;
  s.crashRoll = s.roll + s.tiltRoll;
  s.vy = Math.max(s.vy, 1);
  s.grounded = false;
}

// Three overlapping circular sections approximate the chair footprint. Check the
// deepest contact only, otherwise the same bumper can apply three impulses.
const AXLES = [0.24, 0, -0.19],
  RADIUS = 0.345;
function contact(s, o, fx, fz) {
  if (o.soft || Math.abs(s.x - o.x) > o.w / 2 + 0.59 || Math.abs(s.z - o.z) > o.d / 2 + 0.59) return;
  if (o.railId && o.railId === s.lastRailId && s.railCooldown > 0) return;
  const top = o.railId ? o.h - 0.12 : o.h ?? 35;
  if (s.y >= top - 0.04 || s.y + 1.5 <= (o.minY ?? 0)) return;
  if (o.oneSided) {
    const a = o.oneSided;
    if ((s[a] - o[a]) * o.side < 0 || s["v" + a] * o.side >= 0) return;
  }
  let depth = 0,
    nx = 0,
    nz = 0,
    arm = 0;
  for (const z of AXLES) {
    const x0 = s.x + z * fx - o.x,
      z0 = s.z + z * fz - o.z;
    let dx = x0 - clamp(x0, -o.w / 2, o.w / 2),
      dz = z0 - clamp(z0, -o.d / 2, o.d / 2),
      d = Math.hypot(dx, dz);
    if (d >= RADIUS - depth) continue;
    if (d < 1e-6) {
      const px = o.w / 2 - Math.abs(x0),
        pz = o.d / 2 - Math.abs(z0);
      if (px < pz) {
        dx = Math.sign(x0) || 1;
        dz = 0;
        d = -px;
      } else {
        dz = Math.sign(z0) || 1;
        dx = 0;
        d = -pz;
      }
    } else {
      dx /= d;
      dz /= d;
    }
    if (RADIUS - d > depth) {
      depth = RADIUS - d;
      nx = dx;
      nz = dz;
      arm = z;
    }
  }
  if (!depth) return;
  s.x += nx * (depth + 0.001);
  s.z += nz * (depth + 0.001);
  const vx = s.vx - (o.vx || 0),
    vz = s.vz - (o.vz || 0);
  const lever = arm * (fz * nx - fx * nz);
  const speed = -(vx * nx + vz * nz + s.yawRate * lever);
  if (speed <= 0) return;
  // A yielding bumper at walking speed, a little restitution at speed. Let a
  // glancing blow slide down a wall and turn the chassis about the impact point.
  const impulse = (speed * (1 + 0.085 * smooth(speed / 6))) / (1 + lever * lever * 2.6);
  const scrape = clamp(vx * nz - vz * nx, -0.14 * impulse, 0.14 * impulse);
  s.vx += nx * impulse - nz * scrape;
  s.vz += nz * impulse + nx * scrape;
  s.yawRate = clamp(s.yawRate + lever * impulse * 2.6, -4, 4);
  s.springVelocity -= Math.min(speed * 0.16, 1.4);
  if (speed > 6)
    hurtVehicle(
      s,
      Math.pow(speed - 6, 1.5) * 1.6,
      o.label || "Collision",
      speed > 15,
      Math.sign(nx * fz - nz * fx) || 1
    );
}
function collide(s, obstacles) {
  const fx = Math.sin(s.yaw + s.spin),
    fz = Math.cos(s.yaw + s.spin);
  for (let i = 0; i < 2; i++) for (const o of obstacles) contact(s, o, fx, fz);
}

// Discontinuities (kerbs, ramp sides and drop-offs) must not act as ramps.
// One-sided differences preserve the last real tangent right up to a lip.
function gradient(h, a, b, maxStep) {
  const left = h - b,
    right = a - h;
  if (Math.abs(left) > maxStep) return Math.abs(right) > maxStep ? 0 : right / 0.12;
  return Math.abs(right) > maxStep ? left / 0.12 : (left + right) / 0.24;
}
function slope(terrain, x, z, h) {
  const limit = terrain.smooth?.(x, z) ? 0.42 : 0.115;
  return {
    x: gradient(h, terrain(x + 0.12, z), terrain(x - 0.12, z), limit),
    z: gradient(h, terrain(x, z + 0.12), terrain(x, z - 0.12), limit),
  };
}
function align(s, g, dt) {
  const fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw);
  const along = g.x * fx + g.z * fz,
    across = g.x * fz - g.z * fx;
  s.pitch = follow(s.pitch, -Math.atan(along), 19, dt);
  s.roll = follow(s.roll, Math.atan2(across, Math.hypot(1, along)), 17, dt);
}
function drive(s, input, dt, g) {
  const fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw),
    speed = Math.hypot(s.vx, s.vz);
  const forward = s.vx * fx + s.vz * fz,
    side = s.vx * fz - s.vz * fx;
  const stick = clamp(input.throttle || 0, -1, 1),
    steer = input.balance ? 0 : clamp(input.steer || 0, -1, 1);
  const surface = input.surface,
    mu = surface?.grip ?? 1;
  s.boost = !!(input.boost && stick > 0 && s.nitro > 1 && !input.balance);
  const target = stick > 0 ? (s.boost ? TUNE.boost : TUNE.cruise) * stick : -stick * TUNE.reverse;
  s.braking = forward * stick < 0 && Math.abs(forward) > 0.2;
  const limit = s.braking
    ? TUNE.brake
    : Math.abs(target) < Math.abs(forward)
      ? TUNE.coast
      : s.boost
        ? TUNE.boostAccel
        : TUNE.accel;
  const command = clamp((target - forward) * 1.4, -limit, limit);
  s.drive = input.balance ? 0 : follow(s.drive, command, s.braking ? 27 : 16, dt);
  const rolling =
    Math.sign(forward) *
    Math.min(Math.abs(forward) / dt, TUNE.rolling + (surface?.rolling ?? 0) + TUNE.drag * forward * forward);
  const drift = smooth((speed - 6.5) / 4.5) * smooth((Math.abs(steer) - 0.35) / 0.55);
  s.drift = follow(s.drift, drift, drift > s.drift ? 11 : 5, dt);
  const traction = TUNE.grip * mu * Math.max(0.45, Math.cos(s.tiltRoll) * Math.cos(s.tiltPitch));
  const maxDrive = traction * 0.8;
  const thrust = clamp(s.drive, -maxDrive, maxDrive);
  const grip = Math.sqrt(Math.max(0, traction * traction - thrust * thrust)) * (1 - 0.46 * s.drift);
  s.sideForce = clamp(-side * 11, -grip, grip);
  const gravity = G / (1 + g.x * g.x + g.z * g.z);
  s.vx += ((thrust - rolling) * fx + s.sideForce * fz - g.x * gravity) * dt;
  s.vz += ((thrust - rolling) * fz - s.sideForce * fx - g.z * gravity) * dt;
  const rate = Math.min(TUNE.steerLow, TUNE.steerFalloff / (speed + 3) + TUNE.steerHigh);
  const yaw = steer * rate * (1 + 0.53 * s.drift) * (forward < -0.2 ? -1 : 1);
  s.yawRate = follow(s.yawRate, yaw, 9 - 3 * s.drift, dt);
  s.yaw += s.yawRate * dt;
  s.slip = Math.abs(side + s.sideForce * dt);
  if (!stick && speed < 0.06 && Math.hypot(g.x, g.z) < 0.35) {
    s.vx = s.vz = s.drive = 0;
  }
  return thrust - rolling - gravity * (fx * g.x + fz * g.z);
}

function land(s, g) {
  // Resolve the component into the landing surface. A downhill transition
  // catches the rider more gently than level paving at the same vertical speed.
  const normalSpeed = (s.vx * g.x + s.vz * g.z - s.vy) / Math.hypot(1, g.x, g.z);
  const impulse = Math.max(0, normalSpeed) / Math.hypot(1, g.x, g.z);
  s.impact = Math.max(0, normalSpeed);
  s.grounded = true;
  s.yaw += s.spin;
  const pitch = wrapped(s.tiltPitch),
    roll = wrapped(s.tiltRoll);
  const cross = Math.abs(s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw));
  const misaligned = Math.abs(pitch) > 0.55 || Math.abs(roll) > 0.5,
    hard = s.impact > 14;
  let damage = hard ? Math.pow(s.impact - 13, 1.6) * 3.5 : 0;
  if (misaligned) damage += 25 + Math.max(Math.abs(pitch), Math.abs(roll)) * 16;
  if (cross > 12) damage += (cross - 12) * 4;
  const retention = clamp(1 - Math.max(0, s.impact - 4) * 0.025, 0.68, 1);
  s.vx = (s.vx - impulse * g.x) * retention;
  s.vz = (s.vz - impulse * g.z) * retention;
  s.vy = s.vx * g.x + s.vz * g.z;
  s.springVelocity = -Math.min(s.impact * 0.26, 1.85);
  if (damage > 0)
    hurtVehicle(
      s,
      damage,
      misaligned ? "Unbalanced landing" : hard ? "Heavy fall" : "Sideways landing",
      misaligned || s.impact > 19 || cross > 18,
      Math.sign(pitch) || 1
    );
  const result = {
    duration: s.airTime,
    spin: s.spin,
    flip: s.tiltPitch,
    impact: s.impact,
    clean: s.state === "riding" && !misaligned,
  };
  s.spin = s.flip = 0;
  s.flipping = false;
  s.tiltPitch = pitch;
  s.tiltRoll = roll;
  if (!misaligned) {
    s.pitchVelocity *= 0.35;
    s.rollVelocity *= 0.35;
  }
  return result;
}
function tumble(s, dt, terrain, obstacles) {
  s.crashTimer += dt;
  s.vy -= G * dt;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.y += s.vy * dt;
  const floor = terrain(s.x, s.z);
  if (s.y < floor) {
    s.y = floor;
    s.vy = Math.abs(s.vy) > 0.8 ? -s.vy * 0.16 : 0;
    s.vx *= Math.exp(-dt * 4);
    s.vz *= Math.exp(-dt * 4);
    s.crashAngular *= Math.exp(-dt * 5);
  } else s.crashAngular *= Math.exp(-dt * 0.5);
  s.crashPitch += s.crashAngular * dt;
  s.crashRoll = follow(s.crashRoll, Math.sign(s.crashAngular) * 1.25, 3, dt);
  collide(s, obstacles);
  s.x = clamp(s.x, -123, 123);
  s.z = clamp(s.z, -120, 120);
}
export function stepVehicle(s, input, dt, terrain, obstacles = [], rails = []) {
  s.railCooldown = Math.max(0, s.railCooldown - dt);
  s.damageCooldown = Math.max(0, s.damageCooldown - dt);
  if (s.state !== "riding") {
    tumble(s, dt, terrain, obstacles);
    return null;
  }
  if (s.rail || tryRailCapture(s, input, rails, dt)) {
    if (stepRail(s, input, dt)) return null;
  }
  const x = s.x,
    z = s.z,
    oldFloor = terrain(x, z);
  const g = s.grounded ? slope(terrain, x, z, oldFloor) : null;
  const acceleration = g ? drive(s, input, dt, g) : 0;
  s.nitro = clamp(s.nitro + (s.boost ? -22 : 10) * dt, 0, 100);
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  collide(s, obstacles);
  if (s.state !== "riding") return null;
  let floor = terrain(s.x, s.z),
    landing = null;
  const rise = floor - oldFloor,
    smoothRamp = terrain.smooth?.(s.x, s.z);
  if ((s.grounded && rise > 0.22 && !smoothRamp) || (!s.grounded && floor > s.y + 0.25)) {
    const speed = Math.hypot(s.vx, s.vz);
    s.x = x;
    s.z = z;
    s.vx *= -0.08;
    s.vz *= -0.08;
    floor = oldFloor;
    s.springVelocity -= 0.65;
    if (speed > 7)
      hurtVehicle(s, Math.pow(speed - 7, 1.4) * 2.2, s.grounded ? "Hit a ledge" : "Ramp side impact", speed > 17);
    if (s.state !== "riding") return null;
  } else if (g) {
    const tangent = s.vx * g.x + s.vz * g.z;
    const drop = rise < -0.12 && (!smoothRamp || rise < tangent * dt - 0.09);
    const crest = smoothRamp && tangent > 1.3 && rise < tangent * dt - 0.009 && Math.abs(s.vy - tangent) < 2;
    if (drop || crest) {
      airborne(s, clamp(Math.max(0, s.vy), 0, 14));
    } else {
      // Redirect speed along the surface without inventing vertical energy at a lip.
      const nextSlope = smoothRamp ? slope(terrain, s.x, s.z, floor) : g;
      const vertical = s.vx * nextSlope.x + s.vz * nextSlope.z;
      const previous = Math.hypot(s.vx, s.vz, s.vy),
        next = Math.hypot(s.vx, s.vz, vertical);
      const k = next > 1e-5 ? previous / next : 1;
      s.vx *= k;
      s.vz *= k;
      s.vy = vertical * k;
      if (!smoothRamp && rise > 0.065) {
        s.springVelocity -= Math.min(0.8, rise * 5);
        s.vx *= 0.96;
        s.vz *= 0.96;
      }
      align(s, nextSlope, dt);
    }
  }
  if (s.grounded) s.y = floor;
  else {
    s.airTime += dt;
    s.vy -= G * dt;
    s.y += s.vy * dt;
    s.peakHeight = Math.max(s.peakHeight, s.y);
    s.spin += s.yawRate * dt;
    s.pitch = follow(s.pitch, 0, 3.8, dt);
    s.roll = follow(s.roll, 0, 4, dt);
    if (s.y <= floor) {
      const face = slope(terrain, s.x, s.z, floor);
      if (s.vy <= face.x * s.vx + face.z * s.vz) {
        s.y = floor;
        landing = land(s, face);
        align(s, face, dt);
      }
    }
  }
  s.springVelocity += (-185 * s.suspension - 21 * s.springVelocity) * dt;
  s.suspension = clamp(s.suspension + s.springVelocity * dt, -0.075, 0.05);
  if (updateStance(s, input, dt, acceleration))
    hurtVehicle(s, 22, "Tipped beyond balance", true, Math.sign(s.tiltRoll || s.tiltPitch) || 1);
  if (Math.abs(s.x) > 126 || Math.abs(s.z) > 126 || s.y < -10) hurtVehicle(s, 100, "Outside the city", true);
  return landing;
}
