import * as THREE from "./vendor/three.module.js";
import { contactAt } from "./contacts.js";
import { groundHeight } from "./terrain.js";

// The red balloon. Pass the seller slowly and it slips its knot, floats beside the chair as if
// it had chosen you, peers round you when you stop, and one day lets itself go up.
const SELLER = [-17.2, 27.4],
  AGAIN = 240,
  STAY = 95,
  LINKS = 9,
  STRING = 1.15;
const { clamp } = THREE.MathUtils;

function skin() {
  // A teardrop: full at the top, drawn in to the knot.
  const outline = [];
  for (let i = 0; i <= 30; i++) {
    const a = Math.PI * (0.03 + (0.97 * i) / 30),
      neck = 0.5 + 0.5 * Math.cos(a);
    outline.push(new THREE.Vector2(0.158 * Math.sin(a) * (1 - 0.42 * neck), 0.385 * (1 - neck)));
  }
  outline[30].x = 0;
  const knot = [[0, -0.02], [0.017, -0.021], [0.013, -0.01], [0.005, -0.002], [0.009, 0.004]].map((p) => new THREE.Vector2(...p));
  const g = new THREE.LatheGeometry([...knot, ...outline], 40),
    m = new THREE.MeshPhysicalMaterial({ color: "#c4141b", roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  // Thin rubber: light comes through where the skin is stretched, least at the neck and rim.
  m.onBeforeCompile = (s) => {
    s.vertexShader = "varying float vUp;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvUp=position.y/.39;");
    s.fragmentShader =
      "varying float vUp;\n" +
      s.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb*=mix(.42,1.,smoothstep(-.02,.28,vUp));")
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float thin=max(0.,dot(normalize(vNormal),normalize(vViewPosition)));
          #if NUM_DIR_LIGHTS>0
          float through=.5+.5*dot(-normalize(vNormal),directionalLights[0].direction);
          totalEmissiveRadiance+=vec3(.5,.012,.01)*directionalLights[0].color*(.012+.05*through)*(.35+.65*thin)*smoothstep(.02,.4,vUp);
          #endif`
        );
  };
  return new THREE.Mesh(g, m);
}

export class Balloon {
  constructor(scene, obstacles) {
    this.obstacles = obstacles;
    this.state = "away";
    this.rest = 0;
    this.body = new THREE.Group();
    const ball = skin();
    ball.castShadow = ball.receiveShadow = true;
    this.body.add(ball);
    this.links = Array.from({ length: LINKS }, () => ({ p: new THREE.Vector3(), q: new THREE.Vector3() }));
    // The string is a flat ribbon that always faces you.
    const g = new THREE.BufferGeometry(),
      index = [];
    for (let i = 0; i < LINKS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LINKS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(LINKS * 6).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(index);
    this.string = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: "#ece6d8", roughness: 0.8, side: THREE.DoubleSide }));
    this.string.frustumCulled = false;
    for (const m of [ball, this.string]) m.userData.static = true;
    scene.add(this.body, this.string);
    this.pos = new THREE.Vector3();
    this.v = new THREE.Vector3();
    // It waits under the ground while the game loads, so that its shaders are ready in time.
    this.body.position.y = -60;
  }
  show(on) {
    this.body.visible = this.string.visible = on;
  }
  update(dt, w) {
    const { vehicle: s, speed } = w;
    if (this.state === "away") {
      this.show(false);
      this.rest -= dt;
      if (this.rest < 0 && speed > 0.3 && speed < 6 && s.grounded && Math.hypot(s.x - SELLER[0], s.z - SELLER[1]) < 4.5) this.loose(w);
      return;
    }
    this.age += dt;
    const lost = Math.hypot(this.pos.x - s.x, this.pos.z - s.z);
    this.behind = lost > 26 ? this.behind + dt : 0;
    if (this.state === "along" && (this.age > STAY || this.behind > 2.5)) this.state = "off";
    if (this.state === "off" && (this.pos.y > s.y + 90 || lost > 160)) return this.vanish();
    const h = Math.min(dt, 1 / 20);
    this.float(h, w);
    this.dangle(h, w);
  }
  loose({ vehicle: s }) {
    this.state = "along";
    this.age = this.behind = this.reach = 0;
    // Out of the bunch if the seller is near, otherwise down from behind you.
    const near = Math.hypot(s.x - SELLER[0], s.z - SELLER[1]) < 12,
      [x, z] = near ? SELLER : [s.x - Math.sin(s.yaw) * 9, s.z - Math.cos(s.yaw) * 9];
    this.pos.set(x, groundHeight(x, z) + (near ? 1.9 : 6), z);
    this.v.set(0, 0.8, 0);
    const right = (x - s.x) * -Math.cos(s.yaw) + (z - s.z) * Math.sin(s.yaw);
    this.side = near && right > 0 ? 1 : -1;
    this.links.forEach(({ p, q }, i) => q.copy(p.copy(this.pos)).setY(this.pos.y - (i / LINKS) * STRING));
    this.show(true);
  }
  // Air holds it back, something else brings it along.
  float(h, { vehicle: s, now, speed, weather }) {
    const { pos, v } = this,
      wind = weather.wind ?? 2,
      gx = Math.sin(now * 0.83) * 0.5 + Math.sin(now * 2.1) * 0.22,
      gz = Math.cos(now * 0.71) * 0.5 + Math.cos(now * 1.7) * 0.22;
    if (this.state === "off") {
      const k = 1 - Math.exp(-h * 0.9);
      v.x += (0.5 * wind + gx - v.x) * k;
      v.z += (0.2 * wind + gz - v.z) * k;
      v.y += (2.6 - v.y) * k;
      pos.addScaledVector(v, h);
      return this.sway(h);
    }
    // Beside you and a little ahead while you ride; slowly round you while you stand.
    this.reach += ((speed < 0.5 ? 1 : 0) - this.reach) * (1 - Math.exp(-h * 0.8));
    const turn = this.reach * Math.sin(now * 0.23) * 1.5,
      a = s.yaw - this.side * (1.0 + turn),
      far = 1.75 - 0.25 * this.reach,
      tx = s.x + Math.sin(a) * far + gx * 0.35 + s.vx * 0.12,
      tz = s.z + Math.cos(a) * far + gz * 0.35 + s.vz * 0.12,
      ground = Math.max(groundHeight(pos.x, pos.z), s.y - 0.3),
      ty = ground + 1.85 + 0.12 * Math.sin(now * 1.1) - 0.2 * this.reach;
    const pull = (d, own, chair) => clamp(d * 3.2 + (chair * 0.94 - own) * 3, -15, 15) * h;
    v.x += pull(tx - pos.x, v.x, s.vx);
    v.z += pull(tz - pos.z, v.z, s.vz);
    v.y += clamp((ty - pos.y) * 3 - v.y * 2.4, -7, 7) * h;
    // It is only a balloon: a real sprint leaves it behind.
    const flat = Math.hypot(v.x, v.z),
      most = 14.5;
    if (flat > most) (v.x *= most / flat), (v.z *= most / flat);
    pos.addScaledVector(v, h);
    this.clear();
    // Never in the rider's face.
    const dx = pos.x - s.x,
      dz = pos.z - s.z,
      d = Math.hypot(dx, dz) || 1;
    if (d < 0.85 && pos.y < s.y + 2) {
      const k = Math.min(1, h * 9) * (0.85 - d);
      pos.x += (dx / d) * k;
      pos.z += (dz / d) * k;
    }
    this.sway(h);
  }
  // Walls, trunks and passers-by push it aside, and it slides along them.
  clear() {
    const { pos, v } = this;
    for (const o of this.obstacles) {
      if (Math.abs(o.x - pos.x) > o.w / 2 + 0.3 || Math.abs(o.z - pos.z) > o.d / 2 + 0.3 || o.h < pos.y - 0.1 || o.minY > pos.y + 0.4) continue;
      const c = contactAt(pos.x, pos.z, 0.24, o);
      if (!c) continue;
      pos.x += c.nx * Math.min(c.depth, 0.2);
      pos.z += c.nz * Math.min(c.depth, 0.2);
      const into = v.x * c.nx + v.z * c.nz;
      if (into < 0) (v.x -= 1.4 * into * c.nx), (v.z -= 1.4 * into * c.nz);
    }
  }
  // The neck trails: the faster it is dragged, the further it leans.
  sway(h) {
    const { body, v } = this,
      k = 1 - Math.exp(-h * 5);
    body.position.copy(this.pos);
    body.rotation.x += (clamp(v.z * 0.075, -0.7, 0.7) - body.rotation.x) * k;
    body.rotation.z += (clamp(-v.x * 0.075, -0.7, 0.7) - body.rotation.z) * k;
    body.rotation.y += h * 0.25;
  }
  dangle(h, { camera, vehicle: s }) {
    const { links, pos } = this,
      gap = STRING / (LINKS - 1),
      d = (this.scratch ??= new THREE.Vector3()),
      side = (this.across ??= new THREE.Vector3());
    links[0].p.copy(pos).y -= 0.012;
    for (let i = 1; i < LINKS; i++) {
      const { p, q } = links[i];
      d.subVectors(p, q).multiplyScalar(Math.exp(-h * 2.6));
      q.copy(p);
      p.add(d);
      p.y -= 5 * h * h;
    }
    for (let n = 0; n < 5; n++)
      for (let i = 1; i < LINKS; i++) {
        const a = links[i - 1].p,
          b = links[i].p;
        d.subVectors(b, a);
        const l = d.length() || 1e-4,
          k = (l - gap) / l;
        if (i === 1) b.addScaledVector(d, -k);
        else a.addScaledVector(d, k / 2), b.addScaledVector(d, -k / 2);
      }
    const floor = Math.max(groundHeight(pos.x, pos.z), s.y - 6) + 0.01,
      { position } = this.string.geometry.attributes;
    links.forEach(({ p }, i) => {
      p.y = Math.max(p.y, floor);
      d.subVectors(links[Math.min(LINKS - 1, i + 1)].p, links[Math.max(0, i - 1)].p);
      side.subVectors(camera.position, p);
      // Never thinner than about a pixel.
      const wide = Math.max(0.0016, side.length() * 0.0005);
      side.cross(d).normalize().multiplyScalar(wide);
      position.setXYZ(i * 2, p.x + side.x, p.y + side.y, p.z + side.z);
      position.setXYZ(i * 2 + 1, p.x - side.x, p.y - side.y, p.z - side.z);
    });
    position.needsUpdate = true;
  }
  vanish() {
    this.state = "away";
    this.rest = AGAIN;
    this.show(false);
  }
}
