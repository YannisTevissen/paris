import * as THREE from "./vendor/three.module.js";
import { TYPES, buildBody, buildDriver } from "./carbody.js";
import { BUS, buildBus } from "./carbus.js";
import { WHEEL, wheelNames, buildWheel } from "./carwheel.js";
import { carMaterials, PLATES } from "./carpaint.js";

// All the cars there are, in four draw calls: paint, trim, glass and lenses.
// Instance n of each batch is car n; the trim batch goes on with its wheels
// and, last, its driver. The batches share one matrix texture.
export const MODELS = { ...TYPES, bus: BUS };
const PARTS = ["paint", "trim", "glass", "lens"];
const SLOTS = 6;
const NEAR = 15,
  FAR = 56,
  SLACK = 1.16;
const Batch = THREE.BatchedMesh.prototype;
const M = new THREE.Matrix4(),
  N = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  S = new THREE.Vector3(),
  E = new THREE.Euler(),
  SPIN = new THREE.Matrix4(),
  PAINT = new THREE.Color();

export class Fleet {
  constructor(scene, size, names = Object.keys(MODELS)) {
    this.size = size;
    this.cars = [];
    this.stale = new Set();
    this.moved = 0;
    const mats = carMaterials(size),
      stock = { paint: [], trim: [], glass: [], lens: [] };
    this.state = mats.state;
    this.shape = {};
    // Every shape at every level, and where to find it in its batch.
    const keep = (part, g) => (g.index.count ? stock[part].push(g) - 1 : -1);
    for (const name of names) {
      const levels = [0, 1, 2].map((l) => (name === "bus" ? buildBus(l) : buildBody(name, l)));
      this.shape[name] = Object.fromEntries(PARTS.map((p) => [p, levels.map((l) => keep(p, l[p]))]));
    }
    this.wheel = {};
    for (const name of wheelNames) this.wheel[name] = [0, 1].map((l) => keep("trim", buildWheel(name, l)));
    this.driver = [0, 1].map((l) => keep("trim", buildDriver(l)));
    this.batch = {};
    for (const part of PARTS) {
      const count = (k) => stock[part].reduce((n, g) => n + (k ? g.index.count : g.attributes.position.count), 0);
      const b = new THREE.BatchedMesh(size * (part === "trim" ? SLOTS : 1), count(0), count(1), mats[part]);
      for (const g of stock[part]) b.addGeometry(g);
      for (let i = 0; i < size * (part === "trim" ? SLOTS : 1); i++) b.setVisibleAt(b.addInstance(0), false);
      b.name = "cars-" + part;
      b.frustumCulled = false;
      b.sortObjects = part === "glass";
      b.matrixAutoUpdate = false;
      b.userData.static = true;
      b.castShadow = part === "paint" || part === "trim";
      b.receiveShadow = true;
      if (part === "glass") b.renderOrder = 2;
      this.batch[part] = b;
      scene.add(b);
    }
    const { trim } = this.batch;
    for (const b of Object.values(this.batch)) {
      if (b !== trim) {
        b._matricesTexture.dispose();
        b._matricesTexture = trim._matricesTexture;
      }
      this.watch(b);
    }
    this.shadow = contactShadows(size);
    scene.add(this.shadow);
  }
  // Levels follow the lens that takes the picture. Shadows and puddles get by
  // with less.
  watch(b) {
    const plain = (lower, draw) => {
      const changed = this.cars.filter((c) => lower(c.level) !== c.level);
      for (const c of changed) this.dress(c, lower(c.level), b);
      draw();
      for (const c of changed) this.dress(c, c.level, b);
    };
    b.onBeforeRender = (...a) => {
      const camera = a[2];
      this.settle();
      // The mirrored view of a puddle hangs upside down.
      if (camera.matrixWorld.elements[5] < 0) return plain((l) => Math.max(l, 1), () => Batch.onBeforeRender.apply(b, a));
      this.focus(camera);
      Batch.onBeforeRender.apply(b, a);
    };
    b.onBeforeShadow = (renderer, object, camera, light, geometry, material) => {
      this.settle();
      plain((l) => Math.min(l + 1, 2), () => Batch.onBeforeRender.call(b, renderer, null, light, geometry, material));
    };
    b.clone = () => this.still(b);
  }
  // Traffic moves in small fixed steps; its matrices are only due once a frame.
  settle() {
    for (const c of this.stale) this.place(c);
    this.stale.clear();
  }
  focus(camera) {
    const e = camera.matrixWorld.elements,
      zoom = 0.42 / Math.max(0.05, Math.tan((camera.fov * Math.PI) / 360));
    const now = [e[12], e[13], e[14], zoom, this.moved];
    if (this.seen?.every((v, i) => v === now[i])) return;
    this.seen = now;
    for (const c of this.cars) {
      const d = (Math.hypot(c.x - e[12], c.y - e[13], c.z - e[14]) - c.type.L * 0.3) * zoom,
        was = c.level;
      const level = d < NEAR * (was === 0 ? SLACK : 1) ? 0 : d < FAR * (was < 2 ? SLACK : 1) ? 1 : 2;
      if (level !== was) this.dress(c, (c.level = level));
    }
  }
  // Give a car its shapes for one level, in every batch or in just one.
  dress(c, level, only) {
    const shape = this.shape[c.name],
      { trim } = this.batch;
    for (const part of PARTS) {
      const b = this.batch[part];
      if (only && only !== b) continue;
      const g = shape[part][level];
      b.setVisibleAt(c.id, !c.away && g >= 0);
      if (g >= 0) b.setGeometryIdAt(c.id, g);
    }
    if (only && only !== trim) return;
    const near = !c.away && level < 2;
    for (let k = 0; k < c.wheels.length; k++) {
      const i = c.id + this.size * (k + 1);
      trim.setVisibleAt(i, near);
      if (near) trim.setGeometryIdAt(i, this.wheel[c.rims][level]);
    }
    if (!c.driven) return;
    const i = c.id + this.size * 5;
    trim.setVisibleAt(i, near);
    if (near) trim.setGeometryIdAt(i, this.driver[level]);
  }
  add(name, { colour, flake = 1, dirt = 0.4, rims = "sport", driven = false }) {
    const type = MODELS[name],
      id = this.cars.length,
      out = type.W / 2 - 0.115;
    const c = { id, name, type, rims, driven, level: 2, x: 0, y: 0, z: 0, steer: 0, roll: 0, wheels: [], road: new THREE.Euler(), sway: [0, 0, 0] };
    for (const x of type.axles) for (const s of [-1, 1]) c.wheels.push([x, s * out, s]);
    this.cars.push(c);
    this.batch.paint.setColorAt(id, PAINT.set(colour));
    const seed = (id * 0.61803) % 1;
    this.set(id, 2, [dirt, seed, Math.floor(seed * PLATES), flake]);
    this.shadow.count = this.cars.length;
    this.dress(c, 2);
    return c;
  }
  set(id, row, values) {
    this.state.image.data.set(values, (id * 4 + row) * 4);
    this.state.needsUpdate = true;
  }
  lights(c, head, tail, brake, left, right, saloon = 0) {
    this.set(c.id, 0, [head, tail, brake, saloon]);
    this.set(c.id, 1, [left, right]);
  }
  hide(c, away) {
    if (!!c.away === away) return;
    c.away = away;
    this.dress(c, c.level);
  }
  // `road` is the attitude of the ground under the car, `sway` what the springs
  // add to it: [pitch, roll, heave].
  pose(c, x, y, z) {
    Object.assign(c, { x, y, z });
    this.stale.add(c);
    this.moved++;
  }
  place(c) {
    const { trim } = this.batch,
      { type } = c,
      k = type.R / WHEEL;
    M.makeRotationFromEuler(c.road).setPosition(c.x, c.y, c.z);
    for (const [i, [ax, az, s]] of c.wheels.entries()) {
      // Discs roll about z and face the street; the left pair is turned round.
      Q.setFromEuler(E.set(0, (s < 0 ? Math.PI : 0) + (ax > 0 ? c.steer : 0), 0));
      N.compose(P.set(ax, type.R, az), Q, S.set(k, k, type.tyre ?? k));
      N.multiply(SPIN.makeRotationZ(-s * c.roll)).premultiply(M);
      trim.setMatrixAt(c.id + this.size * (i + 1), N);
    }
    const size = c.away ? 0 : 1;
    N.compose(P.set(0, 0.018, 0), Q.identity(), S.set(size * (type.L + 0.7), 1, size * (type.W + 0.62))).premultiply(M);
    this.shadow.setMatrixAt(c.id, N);
    this.shadow.instanceMatrix.needsUpdate = true;
    // Springs work about a point a little above the axles.
    const [pitch, roll, heave] = c.sway;
    N.makeRotationFromEuler(E.set(roll, 0, pitch));
    N.setPosition(0.4 * Math.sin(pitch), 0.4 - 0.4 * Math.cos(pitch) + heave, -0.4 * Math.sin(roll));
    M.multiply(N);
    trim.setMatrixAt(c.id, M);
    if (c.driven) trim.setMatrixAt(c.id + this.size * 5, N.makeTranslation(...(type.driverAt ?? [type.seats[0], type.hip, -0.37])).premultiply(M));
  }
  // The path tracer knows nothing of batches: hand it plain meshes.
  still(b) {
    const group = new THREE.Group();
    const part = PARTS.find((p) => this.batch[p] === b);
    b._drawInfo.forEach(({ visible, geometryIndex }, i) => {
      if (!visible) return;
      const { start, count } = b.getGeometryRangeAt(geometryIndex),
        g = new THREE.BufferGeometry(),
        source = b.geometry,
        colour = part === "paint" ? new THREE.Color().fromArray(b._colorsTexture.image.data, i * 4) : new THREE.Color("#fff");
      const pos = [],
        nor = [],
        col = [];
      for (let k = start; k < start + count; k++) {
        const j = source.index.getX(k),
          { position, normal, tint, mat } = source.attributes;
        pos.push(position.getX(j), position.getY(j), position.getZ(j));
        nor.push(normal.getX(j), normal.getY(j), normal.getZ(j));
        // Print keeps its place in the atlas there, not a colour: leave it pale.
        if (tint) col.push(...(part === "trim" && mat.getZ(j) > 0.5 ? [0.8, 0.79, 0.74] : [tint.getX(j) ** 2, tint.getY(j) ** 2, tint.getZ(j) ** 2]));
      }
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      if (col.length) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const material = new THREE.MeshPhysicalMaterial({ color: colour, vertexColors: !!col.length, roughness: part === "trim" ? 0.5 : 0.2, metalness: part === "paint" ? 0.3 : 0, clearcoat: part === "paint" ? 1 : 0, transparent: part === "glass", opacity: part === "glass" ? 0.6 : 1 });
      const mesh = new THREE.Mesh(g, material);
      b.getMatrixAt(i, mesh.matrix);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    });
    return group;
  }
}

// The dark a car stands in, whatever the weather: a soft pad the shape of its
// floor, deepest round the tyres.
function contactShadows(size) {
  const w = 128,
    h = 64,
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d"),
    img = g.createImageData(w, h);
  const ease = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = Math.abs((i + 0.5) / w - 0.5) * 2 * 2.5,
        z = Math.abs((j + 0.5) / h - 0.5) * 2 * 1.2;
      const qx = Math.max(0, x - 1.72),
        qz = Math.max(0, z - 0.52),
        d = Math.hypot(qx, qz) - 0.37;
      const tyre = Math.exp(-(((x - 1.3) / 0.3) ** 2) - ((z - 0.78) / 0.17) ** 2);
      img.data[(j * w + i) * 4 + 3] = 255 * Math.min(0.94, 0.86 * (1 - ease(-0.3, 0.31, d)) + 0.5 * tyre);
    }
  g.putImageData(img, 0, 0);
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c),
    color: "#04050a",
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.userData.ground = true;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, size);
  mesh.name = "cars-contact";
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.userData.static = true;
  mesh.renderOrder = 1;
  return mesh;
}
