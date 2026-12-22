import * as THREE from "./vendor/three.module.js";

// Two-bone reach: put a wrist exactly where it belongs, with the elbow
// falling towards `pole`. Everything is in world space.
const P = new THREE.Quaternion(),
  W = new THREE.Quaternion(),
  Q = new THREE.Quaternion();
const a = new THREE.Vector3(),
  b = new THREE.Vector3(),
  c = new THREE.Vector3(),
  dir = new THREE.Vector3(),
  side = new THREE.Vector3(),
  elbow = new THREE.Vector3(),
  from = new THREE.Vector3(),
  to = new THREE.Vector3();

// Apply a world-space rotation to one bone.
export function turn(bone, q) {
  bone.parent.getWorldQuaternion(P);
  bone.getWorldQuaternion(W);
  bone.quaternion.copy(P.invert()).multiply(q).multiply(W);
  bone.updateMatrixWorld(true);
}
function aim(bone, start, end, goal) {
  from.subVectors(end, start).normalize();
  to.subVectors(goal, start).normalize();
  turn(bone, Q.setFromUnitVectors(from, to));
}
export function reach(upper, fore, hand, target, pole) {
  upper.getWorldPosition(a);
  fore.getWorldPosition(b);
  hand.getWorldPosition(c);
  const l1 = a.distanceTo(b),
    l2 = b.distanceTo(c);
  dir.subVectors(target, a);
  const d = Math.min(dir.length(), (l1 + l2) * 0.995);
  dir.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  elbow.copy(a).addScaledVector(dir, x).addScaledVector(side, y);
  aim(upper, a, b, elbow);
  fore.getWorldPosition(b);
  hand.getWorldPosition(c);
  aim(fore, b, c, target);
}
const m = new THREE.Matrix4();
// Orientation of a hand from its knuckles: across the palm, normal, fingers.
export function basis(across, fingers, out = new THREE.Quaternion()) {
  const f = fingers.clone().normalize(),
    u = across.clone().addScaledVector(f, -across.dot(f)).normalize(),
    n = f.clone().cross(u);
  return out.setFromRotationMatrix(m.makeBasis(u, n, f));
}
export function bones(root) {
  const map = new Map();
  root.traverse((o) => {
    if (o.isBone) map.set(o.name.replace(/_/g, " ").replace(/^Bip01 ?/, ""), o);
  });
  return map;
}
export function curl(map, s, amount) {
  // Close the four fingers towards the palm, joint by joint.
  const at = (k) => map.get(s + " " + k).getWorldPosition(new THREE.Vector3());
  const f = at("Finger2").sub(at("Hand")).normalize(),
    u = at("Finger1").sub(at("Finger4")),
    palm = f.clone().cross(u).multiplyScalar(s === "L" ? 1 : -1).normalize();
  const q = new THREE.Quaternion(),
    axis = f.clone().cross(palm).normalize();
  for (const [i, k] of [1, 2, 3, 4].entries())
    for (const [j, t] of ["", "1", "2"].entries()) {
      const bone = map.get(`${s} Finger${k}${t}`);
      if (bone) turn(bone, q.setFromAxisAngle(axis, amount * [0.55, 0.9, 0.6][j] * (1 + i * 0.09)));
    }
}
