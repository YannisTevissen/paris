import * as THREE from "./vendor/three.module.js";
import { Mason, masonry } from "./masonry.js";
import { Glazier, glassMaterial } from "./glass.js";
import { Smith, ironwork } from "./ironwork.js";
import { Cards, streetCards } from "./shops.js";
import { still } from "./still.js";

// The town in squares of a few houses, each with two versions: the carved one, and a
// plain one for beyond NEAR metres and for puddles, where nobody can count the mouldings.
// Carved squares are culled one by one. The plain town is light enough to go to the card
// whole, one draw for each material; squares that stand carved are sorted to the end of
// its index and left out.
const CELL = 92,
  NEAR = 78;
class Houses extends THREE.Object3D {
  constructor() {
    super();
    this.isLOD = this.autoUpdate = true;
    this.squares = [];
    this.plain = [];
  }
  // The renderer calls this for every camera, the mirrored one included.
  update(camera) {
    const e = camera.matrixWorld.elements,
      upside = e[5] < 0;
    if (!upside) this.approach(e[12], e[14]);
    for (const { close, meshes } of this.squares) for (const m of meshes) m.visible = close && !upside;
    for (const { mesh, fine, shown } of this.plain) {
      // A puddle shows walls and windows, not railings.
      mesh.visible = !(upside && fine);
      mesh.geometry.setDrawRange(0, upside ? mesh.geometry.index.count : shown);
    }
  }
  approach(x, z) {
    let moved = false;
    for (const s of this.squares) {
      const dx = Math.max(s.box.min.x - x, 0, x - s.box.max.x),
        dz = Math.max(s.box.min.z - z, 0, z - s.box.max.z),
        close = Math.hypot(dx, dz) < NEAR + (s.close ? 5 : 0);
      moved ||= close !== s.close;
      s.close = close;
    }
    if (moved) this.plain.forEach((p) => this.sort(p));
  }
  sort(p) {
    const { index } = p.mesh.geometry;
    let k = 0;
    for (const close of [false, true]) {
      this.squares.forEach((s, i) => {
        if (s.close !== close) return;
        for (const [from, to] of p.runs[i]) for (let v = from; v < to; v += 4) for (const c of CORNERS) index.array[k++] = v + c;
      });
      if (!close) p.shown = k;
    }
    index.needsUpdate = true;
  }
  // Photo mode copies the scene to trace rays through it, and cannot run our shaders.
  copy(source, recursive = true) {
    super.copy(source, false);
    if (recursive) for (const m of source.children) if (m.visible) this.add(...still(m));
    return this;
  }
}
const CORNERS = [0, 1, 2, 0, 2, 3];
const newKit = () => ({ stone: new Mason(), glass: new Glazier(), iron: new Smith(), cards: new Cards() });
export class Town {
  constructor() {
    this.squares = new Map();
    this.far = newKit();
    this.log = []; // who wrote which part of the plain town
  }
  // The kits to build with at a place. Finish there before asking for another.
  at(x, z) {
    const key = Math.floor(x / CELL) + "," + Math.floor(z / CELL);
    if (!this.squares.has(key)) this.squares.set(key, { id: this.squares.size, near: newKit() });
    const { id, near } = this.squares.get(key);
    this.log.push({ id, from: this.written() });
    return { near, far: this.far };
  }
  written() {
    return Object.fromEntries(Object.entries(this.far).map(([name, faces]) => [name, faces.count]));
  }
  build(scene) {
    const iron = ironwork(),
      materials = { stone: masonry(), glass: glassMaterial(), iron: iron.material, cards: streetCards() },
      houses = new Houses();
    const add = (name, faces, near) => {
      const mesh = new THREE.Mesh(faces.geometry(), materials[name]);
      mesh.castShadow = name === "stone" || (near && name !== "glass");
      mesh.receiveShadow = true;
      if (name === "iron") mesh.customDepthMaterial = iron.depth;
      mesh.userData = { static: true, near };
      mesh.visible = !near;
      mesh.matrixAutoUpdate = false;
      houses.add(mesh);
      return mesh;
    };
    for (const { near } of this.squares.values()) {
      const meshes = Object.entries(near).flatMap(([name, faces]) => (faces.count ? [add(name, faces, true)] : [])),
        box = new THREE.Box3();
      for (const m of meshes) box.union(m.geometry.boundingBox);
      houses.squares.push({ box, close: false, meshes });
    }
    this.log.push({ from: this.written() });
    for (const [name, faces] of Object.entries(this.far)) {
      const runs = houses.squares.map(() => []);
      for (let i = 0; i < this.log.length - 1; i++) {
        const from = this.log[i].from[name],
          to = this.log[i + 1].from[name];
        if (to > from) runs[this.log[i].id].push([from, to]);
      }
      const mesh = add(name, faces, false);
      houses.plain.push({ mesh, runs, fine: name === "iron" || name === "cards", shown: mesh.geometry.index.count });
    }
    houses.matrixAutoUpdate = false;
    scene.add(houses);
  }
}
