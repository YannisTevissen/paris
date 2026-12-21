import { grade } from "./terrain.js";
import * as THREE from "./vendor/three.module.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const response = (rate, dt) => -Math.expm1(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Distances are metres. Offset is positive to the rider's right. Keep the
// wide lens useful for planning tricks and give the close lens a clear lane.
const views = [
  { distance: 7.25, height: 1.68, side: 0, lift: 1.28, fov: 40, reach: 11, iris: 1.08 },
  { distance: 11.7, height: 6.65, side: 0, lift: 0, fov: 46, reach: 22, iris: 0.76 },
  { distance: 5.3, height: 1.48, side: 0.55, lift: 0, fov: 37, reach: 8, iris: 1.22 },
];

export class RideCamera {
  constructor(camera, avoidWalls) {
    this.camera = camera;
    this.avoidWalls = avoidWalls;
    this.focus = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.eye = new THREE.Vector3();
    this.intro = new THREE.Vector3();
    this.introAim = new THREE.Vector3();
    this.startEye = new THREE.Vector3();
    this.lens = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.yaw = Math.PI;
    this.turn = this.bank = this.pitch = this.pace = this.elevation = 0;
    this.boom = 1;
    this.transition = 1;
    Object.assign(this, views[0]);
  }

  update(dt, pos, yaw, vehicle, started, mode, boost, shake, now) {
    const { camera, focus, target, forward, right, eye } = this;
    const portrait = camera.aspect < 0.94;
    focus.copy(pos);
    focus.y += 1;
    if (!started) {
      // Fixed composition avoids continually resampling subpixel railings.
      this.intro.set(
        portrait ? -0.45 : -1.39 * Math.min(1, camera.aspect / 1.53),
        portrait ? 1.22 : 1.27,
        portrait ? 5.65 : 4.95
      );
      this.introAim.set(portrait ? -0.2 : -0.49, portrait ? 1.63 : 0.72, -10);
      camera.position.copy(pos).add(this.intro);
      camera.lookAt(target.copy(camera.position).add(this.introAim));
      camera.fov = portrait ? 48 : 45;
      camera.updateProjectionMatrix();
      this.transition = 0;
      this.lens.set(this.intro.z, 7.5, 1.14);
      return;
    }

    const view = views[mode];
    const speed = Math.hypot(vehicle.vx, vehicle.vz);
    const longitudinal = vehicle.vx * Math.sin(yaw) + vehicle.vz * Math.cos(yaw);
    const slip = wrap(Math.atan2(vehicle.vx, vehicle.vz) - yaw);
    // Fade in the velocity vector only in forward travel. Reverse, side
    // slides and changing direction at a standstill never flip the camera.
    const aim = yaw + clamp(slip, -0.7, 0.7) * smoothstep(longitudinal, 1, 8) * 0.42;
    this.yaw += wrap(aim - this.yaw) * response(10, dt);
    this.pace += (speed - this.pace) * response(4.5, dt);
    const pace = smoothstep(this.pace, 0, 25);
    const bend = clamp(vehicle.yawRate, -1.8, 1.8) * smoothstep(longitudinal, 1, 9);
    this.turn += (bend * 0.039 - this.turn) * response(6.5, dt);
    this.bank += (bend * 0.004 * pace - this.bank) * response(5, dt);
    this.pitch += (clamp(vehicle.vy * 0.042, -0.31, 0.32) - this.pitch) * response(4.2, dt);
    this.elevation = pos.y + clamp((this.elevation - pos.y) * Math.exp(-dt * 11), -0.38, 0.38);

    // Dampen the length and height of a rigid boom instead of lagging the
    // whole eye in world space. This keeps the rider's size stable at speed.
    const change = response(5, dt);
    for (const key of ["distance", "height", "side", "lift", "fov", "reach", "iris"]) {
      this[key] += (view[key] - this[key]) * change;
    }
    const stairs =
      smoothstep(Math.abs(pos.x), 30, 39) *
      (1 - smoothstep(Math.abs(pos.x), 61, 75)) *
      smoothstep(-pos.z, 5, 21) *
      (1 - smoothstep(-pos.z, 48, 61));
    const distance = this.distance + pace * 0.57 + boost * 0.18;
    const ahead = 3.45 + pace * 3.4;
    forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    right.set(-forward.z, 0, forward.x);
    const offset = this.side * Math.min(1, camera.aspect / 1.08);
    eye.copy(pos).addScaledVector(forward, -distance).addScaledVector(right, offset);
    eye.y = this.elevation + this.height + 0.24 * pace + stairs * 1.37;
    target
      .copy(pos)
      .addScaledVector(forward, ahead)
      .addScaledVector(right, offset * 0.65 - ahead * this.turn);
    target.y = this.elevation + 1.38 + this.pitch;
    // Keep the entire skyline in the chase shot at low speeds.
    const towerView = smoothstep(-forward.z, 0.79, 0.98) * (1 - smoothstep(Math.abs(pos.x), 20, 60));
    target.y += this.lift * (1 - pace) * towerView * (1 - stairs) - 0.68 * (1 - towerView) - stairs * 0.82;

    // Look down the sloping garden walk instead of pointing skyward
    // while the chair disappears below the frame.
    const gardens = smoothstep(-pos.z, 38, 61);
    const rise = grade(eye.x, eye.z) - grade(pos.x, pos.z);
    const run = grade(target.x, target.z) - grade(pos.x, pos.z);
    eye.y += clamp(rise, -0.58, 2.85);
    target.y += clamp(run, -0.74, 0.53) - gardens * towerView * (this.lift * (1 - pace) * 0.68 + 0.21);

    // Ease from the menu into the chase shot, including its initial pitch.
    this.transition = Math.min(1, this.transition + dt / 0.74);
    const opening = 1 - smoothstep(this.transition, 0, 1);
    if (opening > 0) {
      this.introAim.normalize().multiplyScalar(eye.distanceTo(target));
      eye.lerp(this.startEye.copy(pos).add(this.intro), opening);
      target.lerp(this.startEye.add(this.introAim), opening);
    }
    // A single damped impact, never fed back into the boom on the next frame.
    eye.y += Math.sin(now * 28) * Math.min(shake, 0.2) * 0.52;
    eye.addScaledVector(right, Math.sin(now * 21) * Math.min(shake, 0.2) * 0.24);
    const limit = this.avoidWalls(focus, eye);
    this.boom = Math.min(limit, lerp(this.boom, limit, response(6, dt)));
    camera.position.copy(focus).lerp(eye, this.boom);
    // Keep the lens pointing toward the horizon when a wall shortens the boom.
    target.y = lerp(focus.y, target.y, this.boom);
    camera.lookAt(target);
    camera.rotateZ(this.bank);
    camera.fov = lerp(this.fov + pace * 1.75 + boost * 0.85, portrait ? 48 : 45, opening);
    camera.updateProjectionMatrix();
    // The CoC follows the actual subject depth, including camera collisions.
    const subject = focus.sub(camera.position).dot(camera.getWorldDirection(forward));
    this.lens.set(
      Math.max(0.25, subject),
      lerp(this.reach + this.pace * 0.46, 7.5, opening),
      lerp(this.iris, 1.14, opening)
    );
  }
}
