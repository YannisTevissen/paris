import * as THREE from "./vendor/three.module.js";
import { segment, projectBody } from "./contacts.js";
import { groundHeight } from "./terrain.js";
import { impactRig } from "./articulation.js";

// One continuous collider for walking, falling, sliding, standing up. The
// solver supplies the actual normal and closing speed at the contact patch.
export function actor(p, obstacles, kind = "adult", size = 1) {
  const dog = kind === "dog",
    small = kind === "child";
  const r = (dog ? 0.205 : small ? 0.225 : 0.29) * size,
    height = (dog ? 0.88 : small ? 1.31 : 1.76) * size;
  const flex = dog ? null : impactRig(p.body);
  const axis = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0);
  let phase = "up",
    age = 0,
    tilt = 0,
    spin = 0,
    slide = 0,
    fx = 0,
    fz = 0,
    cooldown = 0;
  const o = (p.ob = {
    actor: true,
    feet: [],
    label: dog ? "Chien" : "Piéton",
    onContact(speed, nx, nz) {
      if (phase !== "up" || cooldown > 0 || speed < 1.38) return;
      fx = -nx;
      fz = -nz;
      phase = "fall";
      age = 0;
      tilt = 0.075;
      p.v = 0;
      spin = Math.min(3.9, 0.92 + 0.31 * speed);
      slide = Math.min(3.65, speed * 0.32);
      flex?.kick(speed);
    },
  });
  p.body.traverse((node) => {
    if (node.isBone && / Foot$/.test(node.name) && o.feet.length < 2) o.feet.push(node);
  });
  function sync(resolve = true) {
    o.heading = p.yaw;
    const reach = (height - r) * Math.sin(tilt);
    const half = dog ? 0.28 * size : 0,
      u = half * Math.sin(p.yaw),
      v = half * Math.cos(p.yaw);
    p.floor = groundHeight(p.x, p.z);
    if (resolve) {
      // Sample the whole projected body including the trailing half of quadrupeds.
      p.x -= u;
      p.z -= v;
      if (projectBody(p, r, fx * reach + 2 * u, fz * reach + 2 * v, obstacles)) slide *= 0.24;
      p.x += u;
      p.z += v;
    }
    p.floor = groundHeight(p.x, p.z);
    segment(o, p.x - u, p.z - v, p.x + u + fx * reach, p.z + v + fz * reach, r);
    o.minY = p.floor - 0.04;
    o.h = p.floor + 2 * r + (height - 2 * r) * Math.cos(tilt);
  }
  sync(false);
  obstacles.push(o);
  return {
    sync,
    get phase() {
      return phase;
    },
    update(dt) {
      flex?.restore();
      if (phase === "up") {
        cooldown = Math.max(0, cooldown - dt);
        return false;
      }
      const n = Math.max(1, Math.ceil(dt * 120)),
        h = dt / n;
      for (let i = 0; i < n; i++) {
        age += h;
        if (phase === "fall") {
          spin += (dog ? 19 : 10.4) * Math.sin(tilt) * h;
          tilt += spin * h;
          if (tilt >= 1.53) {
            tilt = 1.53;
            flex?.kick(-spin * 1.52);
            spin *= -0.14;
            if (Math.abs(spin) < 0.33) {
              phase = "down";
              age = 0;
              spin = 0;
            }
          }
        } else if (phase === "down") {
          if (age > (dog ? 1.55 : 2.72)) {
            phase = "rise";
            age = 0;
          }
        } else {
          const t = Math.min(1, age / (dog ? 0.62 : 1.24));
          tilt = 1.53 * (1 - t * t * (3 - 2 * t));
          if (t === 1) {
            phase = "up";
            cooldown = 0.48;
            if (p.r) p.u = p.r.axis === "x" ? p.x : p.z;
            break;
          }
        }
        slide *= Math.exp(-h * (tilt > 1.18 ? 5 : 1.6));
        p.x += fx * slide * h;
        p.z += fz * slide * h;
      }
      sync();
      axis.set(fz, 0, -fx);
      p.body.quaternion.setFromAxisAngle(axis, tilt).multiply(turn.setFromAxisAngle(up, p.yaw));
      p.body.position.set(p.x, p.floor + r * 0.84 * Math.sin(tilt), p.z);
      flex?.step(dt, axis, tilt, age);
      return phase !== "up";
    },
  };
}

// Child rigs have a separate Bip02 bind pose. Aim in parent space *after*
// animation sampling, with elbow flexion and opposing arm swing at a run.
export function armSwing(root) {
  const arms = [];
  root.traverse((b) => {
    if (!b.isBone || !/UpperArm$/.test(b.name)) return;
    const elbow = b.children.find((c) => /Forearm$/.test(c.name)),
      hand = elbow?.children.find((c) => /Hand$/.test(c.name));
    if (hand) arms.push({ b, elbow, hand, side: /[ _]L[ _]/.test(b.name) ? -1 : 1 });
  });
  const q = new THREE.Quaternion(),
    dir = new THREE.Vector3(),
    target = new THREE.Vector3();
  function aim(b, child, x, z) {
    b.parent.getWorldQuaternion(q);
    target.set(x, -1, z).normalize().applyQuaternion(q.invert());
    dir.copy(child.position).normalize().applyQuaternion(b.quaternion);
    b.quaternion.premultiply(q.setFromUnitVectors(dir, target));
  }
  return (phase, speed) => {
    for (const { b, elbow, hand, side } of arms) {
      const k = Math.min(1, speed / 3),
        a = side * Math.sin(phase) * (0.08 + 0.45 * k);
      aim(b, elbow, 0.19 * side, -0.13 + a);
      aim(elbow, hand, -0.12 * side, 0.36 + 0.58 * k + a);
    }
    return arms.length;
  };
}
