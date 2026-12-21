import { clone as cloneSkinned } from "./vendor/jsm/utils/SkeletonUtils.js";
import { contactAt } from "./contacts.js";
import * as THREE from "./vendor/three.module.js";
export class CrashRider {
  constructor(scene, materials, model) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.group.visible = false;
    this.local = [
      [0, 1.69, -0.06],
      [0, 1.4, -0.11],
      [0, 0.97, -0.02],
      [-0.13, 0.93, 0.42],
      [0.13, 0.93, 0.42],
      [-0.13, 0.4, 0.66],
      [0.13, 0.4, 0.66],
      [-0.21, 1.43, -0.12],
      [0.21, 1.43, -0.12],
      [-0.27, 1.16, -0.04],
      [0.27, 1.16, -0.04],
      [-0.3, 1.12, 0.26],
      [0.3, 1.12, 0.26],
    ];
    if (model) {
      const skin = cloneSkinned(model),
        bones = new Map();
      skin.traverse((o) => {
        if (o.isBone) bones.set(o.name.replace(/_/g, " ").replace(/^Bip01 /, ""), o);
      });
      const names = [
        "Head",
        "Neck",
        "Pelvis",
        "R Calf",
        "L Calf",
        "R Foot",
        "L Foot",
        "R UpperArm",
        "L UpperArm",
        "R Forearm",
        "L Forearm",
        "R Hand",
        "L Hand",
        "R Thigh",
        "L Thigh",
      ];
      if (names.every((key) => bones.has(key))) {
        // The physics particles sit on the actual skeletal pivots. A head particle
        // sits at the skull centre, a few cm above the joint between head and neck.
        this.local = names.map((key) => bones.get(key).getWorldPosition(new THREE.Vector3()).toArray());
        this.local[0][1] += 0.083;
        this.skin = skin;
        this.group.add(skin);
        this.pose = bindCrashPose(skin, bones);
      }
    }
    this.p = this.local.map((v) => ({ pos: new THREE.Vector3(...v), prev: new THREE.Vector3(...v) }));
    const links = [
      [0, 1, 0.05, "skin"],
      [1, 2, 0.16, "cloth"],
      [2, 3, 0.075, "pants"],
      [2, 4, 0.075, "pants"],
      [3, 5, 0.06, "pants"],
      [4, 6, 0.06, "pants"],
      [1, 7, 0.07, "cloth"],
      [1, 8, 0.07, "cloth"],
      [7, 9, 0.052, "cloth"],
      [8, 10, 0.052, "cloth"],
      [9, 11, 0.042, "cloth"],
      [10, 12, 0.042, "cloth"],
    ];
    this.links = links.map(([a, b, r, kind]) => {
      const length = this.p[a].pos.distanceTo(this.p[b].pos),
        mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, length - r), 5, 12), materials[kind]);
      mesh.castShadow = true;
      this.group.add(mesh);
      return { a, b, length, mesh };
    });
    this.constraints = this.links.map((l) => [l.a, l.b, l.length]);
    for (const [a, b] of [
      [7, 8],
      [7, 2],
      [8, 2],
      [3, 4],
    ])
      this.constraints.push([a, b, this.p[a].pos.distanceTo(this.p[b].pos)]);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 16), materials.skin);
    this.head.scale.set(0.9, 1.1, 1);
    if (materials.beanie) {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.118, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        materials.beanie
      );
      cap.position.y = 0.02;
      cap.rotation.x = -0.18;
      this.head.add(cap);
    }
    if (materials.lens) {
      const g = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.016, 8, 28, Math.PI * 0.8), materials.lens);
      g.rotation.set(Math.PI / 2, 0, Math.PI * 0.1);
      g.position.y = 0.012;
      g.scale.set(1, 1, 1.45);
      this.head.add(g);
    }
    if (this.skin) {
      for (const l of this.links) l.mesh.visible = false;
      this.head.visible = false;
      for (const [a, b] of [
        [13, 14],
        [13, 2],
        [14, 2],
        [13, 3],
        [14, 4],
        [13, 7],
        [14, 8],
        [0, 2],
        [0, 7],
        [0, 8],
      ]) {
        this.constraints.push([a, b, this.p[a].pos.distanceTo(this.p[b].pos)]);
      }
    }
    this.head.castShadow = true;
    this.group.add(this.head);
    this.up = new THREE.Vector3(0, 1, 0);
    this.tmp = new THREE.Vector3();
  }
  start(pos, yaw, v) {
    this.group.visible = true;
    this.local.forEach((l, i) => {
      const p = this.p[i];
      p.pos.set(
        l[0] * Math.cos(yaw) + l[2] * Math.sin(yaw) + pos.x,
        l[1] + pos.y,
        l[2] * Math.cos(yaw) - l[0] * Math.sin(yaw) + pos.z
      );
      p.prev.copy(p.pos).addScaledVector(v, -1 / 120);
    });
    this.draw();
  }
  stop() {
    this.group.visible = false;
  }
  step(dt, terrain, obstacles) {
    if (!this.group.visible) return;
    for (const p of this.p) {
      const vel = p.pos.clone().sub(p.prev).multiplyScalar(0.997);
      p.prev.copy(p.pos);
      p.pos.add(vel);
      p.pos.y -= 9.81 * dt * dt;
    }
    for (let k = 0; k < 7; k++) {
      for (const [a, b, length] of this.constraints) {
        const pa = this.p[a].pos,
          pb = this.p[b].pos;
        this.tmp.copy(pb).sub(pa);
        const d = this.tmp.length();
        if (d > 0.0001) {
          this.tmp.multiplyScalar(((d - length) / d) * 0.5);
          pa.add(this.tmp);
          pb.sub(this.tmp);
        }
      }
      for (let i = 0; i < this.p.length; i++) {
        const p = this.p[i],
          radius = i === 0 ? 0.14 : i <= 2 ? 0.165 : 0.085,
          floor = terrain(p.pos.x, p.pos.z) + radius;
        if (p.pos.y < floor) {
          p.pos.y = floor;
          p.prev.x += (p.pos.x - p.prev.x) * 0.25;
          p.prev.z += (p.pos.z - p.prev.z) * 0.25;
        }
        for (const o of obstacles) {
          if (p.pos.y - radius > (o.h ?? 35) || p.pos.y + radius < (o.minY ?? -35)) continue;
          const hit = contactAt(p.pos.x, p.pos.z, radius, o);
          if (hit) {
            const { nx, nz, depth } = hit;
            p.pos.x += nx * depth;
            p.pos.z += nz * depth;
            const vn = (p.pos.x - p.prev.x) * nx + (p.pos.z - p.prev.z) * nz;
            if (vn < 0) {
              p.prev.x += nx * vn;
              p.prev.z += nz * vn;
            }
          }
        }
      }
    }
    this.draw();
  }
  draw() {
    if (this.pose) {
      this.pose(this.p);
      return;
    }
    for (const l of this.links) {
      const a = this.p[l.a].pos,
        b = this.p[l.b].pos;
      l.mesh.position.copy(a).add(b).multiplyScalar(0.5);
      this.tmp.copy(b).sub(a);
      l.mesh.scale.y = this.tmp.length() / l.length;
      l.mesh.quaternion.setFromUnitVectors(this.up, this.tmp.normalize());
    }
    this.head.position.copy(this.p[0].pos);
    this.head.quaternion.setFromUnitVectors(this.up, this.tmp.copy(this.p[0].pos).sub(this.p[1].pos).normalize());
  }
}

// Reconstruct a right-handed torso basis and solve each limb down the
// hierarchy. Quaternions are always rebuilt from the bind pose, never
// accumulated on last frame's rotations.
function bindCrashPose(skin, bones) {
  const base = skin.position.clone(),
    hip = bones.get("Pelvis").getWorldPosition(new THREE.Vector3());
  const up = new THREE.Vector3(),
    side = new THREE.Vector3(),
    forward = new THREE.Vector3(),
    delta = new THREE.Vector3();
  const world = new THREE.Quaternion(),
    local = new THREE.Quaternion(),
    basis = new THREE.Matrix4();
  const links = [
    ["Neck", "Head", 0],
    ["R UpperArm", "R Forearm", 9],
    ["L UpperArm", "L Forearm", 10],
    ["R Forearm", "R Hand", 11],
    ["L Forearm", "L Hand", 12],
    ["R Thigh", "R Calf", 3],
    ["L Thigh", "L Calf", 4],
    ["R Calf", "R Foot", 5],
    ["L Calf", "L Foot", 6],
  ].map(([b, end, index]) => ({
    b: bones.get(b),
    end: bones.get(end),
    index,
    rest: bones.get(b).quaternion.clone(),
  }));
  return (p) => {
    up.subVectors(p[1].pos, p[2].pos).normalize();
    side.subVectors(p[8].pos, p[7].pos).normalize();
    forward.crossVectors(side, up).normalize();
    side.crossVectors(up, forward).normalize();
    skin.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, forward));
    skin.position.copy(base).sub(hip).applyQuaternion(skin.quaternion).add(p[2].pos);
    skin.updateMatrixWorld(true);
    for (const { b, end, index, rest } of links) {
      b.quaternion.copy(rest);
      b.updateMatrixWorld(true);
      b.getWorldPosition(delta);
      end.getWorldPosition(up).sub(delta).normalize();
      forward.subVectors(p[index].pos, delta).normalize();
      world.setFromUnitVectors(up, forward);
      b.parent.getWorldQuaternion(local);
      world.multiply(local).premultiply(local.invert());
      b.quaternion.premultiply(world);
    }
  };
}
