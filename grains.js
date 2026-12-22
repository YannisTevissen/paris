import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";

// The heavy part of what the tyres throw up: stones that hop, roll and lie
// still for a while, clods of earth, torn grass, scraps of leaf. One instanced
// draw, lit and shadowed like everything else in the scene.
//
//  shape   half sizes for a grain of size 1
//  drag    1/s, what flutters has much of it
//  bounce  speed kept straight up; grip is lost along the ground at each touch
//  rest    seconds it lies there before it is forgotten
const GRAINS = {
  stone: { shape: [1, 0.72, 0.86], drag: 0.12, bounce: 0.36, grip: 0.3, rest: 13 },
  clod: { shape: [1, 0.52, 0.78], drag: 0.25, bounce: 0.14, grip: 0.6, rest: 16 },
  blade: { shape: [0.13, 0.04, 1.5], drag: 3.4, bounce: 0, grip: 1, rest: 5, flutter: 7 },
  scrap: { shape: [1, 0.08, 0.8], drag: 5, bounce: 0, grip: 1, rest: 9, flutter: 9 },
};
const MOST = 800;
const some = (a = 1) => (Math.random() - 0.5) * 2 * a;

// A pebble: a ball with its corners knocked about.
function pebble() {
  const g = new THREE.IcosahedronGeometry(1, 1),
    p = g.attributes.position,
    v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.8 + 0.34 * Math.abs(Math.sin(v.x * 7.1 + v.y * 3.7 + v.z * 5.3)));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Half way between facets and a ball: worn, but still a stone.
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    v.x += n.getX(i);
    v.y += n.getY(i);
    v.z += n.getZ(i);
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute("uv");
  return g;
}

export class Grains {
  constructor(scene) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    m.userData.ground = true; // Too small to look for in a puddle.
    const mesh = (this.mesh = new THREE.InstancedMesh(pebble(), m, MOST));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color());
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = mesh.frustumCulled = mesh.castShadow = false;
    mesh.receiveShadow = mesh.userData.static = true;
    scene.add(mesh);
    this.list = Array.from({ length: MOST }, () => ({ on: false, still: true, q: new THREE.Quaternion(), spin: new THREE.Vector3() }));
    this.next = 0;
    this.busy = 0;
    this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.lens = new THREE.Vector3(0, 1e6, 0);
  }
  add(kind, x, y, z, vx, vy, vz, size, r, g, b) {
    const i = this.next,
      o = this.list[i];
    this.next = (i + 1) % MOST;
    if (!o.on) this.busy++;
    Object.assign(o, { on: true, still: false, k: GRAINS[kind], x, y, z, vx, vy, vz, size, age: 0, touched: 0 });
    o.q.set(some(), some(), some(), some()).normalize();
    o.spin.set(some(), some(), some()).multiplyScalar(6 + 9 * Math.hypot(vx, vy, vz));
    const c = this.mesh.instanceColor;
    c.setXYZ(i, r, g, b);
    c.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }
  write(i, o, scale) {
    const [a, b, c] = o.k.shape,
      n = o.size * scale;
    this.mesh.setMatrixAt(i, this.m.compose(this.p.set(o.x, o.y, o.z), o.q, this.s.set(a * n, b * n, c * n)));
    this.moved = true;
  }
  update(dt, wind) {
    const { mesh } = this;
    if (!this.busy) return void (mesh.visible = false);
    mesh.visible = true;
    this.moved = false;
    for (let i = 0; i < mesh.count; i++) {
      const o = this.list[i];
      if (!o.on) continue;
      o.age += dt;
      if (!o.still) this.fly(o, dt, wind);
      else if (o.age < o.k.rest) continue;
      // Trodden into the ground at last.
      const left = o.still ? 1 - (o.age - o.k.rest) / 1.2 : 1;
      if (left <= 0) {
        o.on = false;
        this.busy--;
      }
      // One that flies past the lens would fill the picture.
      const near = o.still ? 1 : Math.hypot(o.x - this.lens.x, o.y - this.lens.y, o.z - this.lens.z) * 1.6 - 0.5;
      this.write(i, o, Math.max(0, Math.min(1, left, near)));
    }
    if (this.moved) mesh.instanceMatrix.needsUpdate = true;
    if (!this.busy) mesh.count = this.next = 0;
  }
  fly(o, dt, wind) {
    const { drag, bounce, grip, flutter } = o.k,
      keep = Math.exp(-drag * dt);
    if (flutter) {
      // Light things swing from side to side on the way down.
      const a = o.age * flutter + o.size * 900;
      o.vx += Math.sin(a) * 5 * dt;
      o.vz += Math.cos(a * 0.8) * 5 * dt;
      o.vx = wind.x * 0.5 + (o.vx - wind.x * 0.5) * keep;
      o.vz = wind.z * 0.5 + (o.vz - wind.z * 0.5) * keep;
      o.vy = -1.3 + (o.vy + 1.3) * keep;
    } else {
      o.vx *= keep;
      o.vz *= keep;
      o.vy -= 9.81 * dt;
    }
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    o.z += o.vz * dt;
    const w = o.spin.length() * dt;
    if (w > 1e-4) o.q.premultiply(this.q.setFromAxisAngle(this.p.copy(o.spin).normalize(), w));
    const lie = o.size * o.k.shape[1] * 0.55,
      floor = groundHeight(o.x, o.z) + lie;
    if (o.y > floor) return;
    o.y = floor;
    const down = -o.vy;
    if (flutter) return this.settle(o);
    // Rough ground sends it off in a new direction each time.
    const slide = Math.hypot(o.vx, o.vz);
    o.vy = down > 0.35 ? down * bounce * (0.6 + Math.random() * 0.8) + slide * Math.random() * 0.12 : 0;
    const lost = 1 - Math.min(0.9, down > 0.35 ? grip : (4.5 * dt) / Math.max(0.05, slide));
    const turn = down > 0.35 ? some(0.5) : 0,
      c = Math.cos(turn) * lost,
      s = Math.sin(turn) * lost,
      vx = o.vx;
    o.vx = vx * c - o.vz * s;
    o.vz = vx * s + o.vz * c;
    // Rolling: it turns as fast as it travels.
    o.spin.set(o.vz, 0, -o.vx).multiplyScalar(1 / Math.max(0.004, o.size * 0.8));
    if (o.spin.length() > 70) o.spin.setLength(70);
    if (!o.vy && Math.hypot(o.vx, o.vz) < 0.12) this.settle(o);
  }
  settle(o) {
    o.still = true;
    o.age = Math.random() * o.k.rest * 0.3;
    if (!o.k.flutter) return;
    // Flat things end up lying flat, near enough.
    const a = Math.random() * 3.14;
    o.q.set(some(0.12), Math.sin(a), some(0.12), Math.cos(a)).normalize();
  }
}
