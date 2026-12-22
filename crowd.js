import * as THREE from "./vendor/three.module.js";
import { PROP, SLOTS } from "./puppet.js";
import { PALETTE, SKINNED, SLOT, tissueMaterial } from "./skin.js";
import { lookOf } from "./scan.js";

// Draws a whole crowd in one batched call per scan, posed on the graphics
// card: every person has a row of bone matrices and dyes in one texture, and
// is a short list of ranges (body, coat, hat, bag) in one shared buffer.
const HEAD = PALETTE + 2,
  ROW = (HEAD + SLOTS * 3) * 4;
// Up to how far each level of detail is drawn, in metres at a normal lens.
const REACH = [8, 21, 52];
const LEVELS = REACH.length + 1;

const sphere = new THREE.Sphere(),
  frustum = new THREE.Frustum(),
  M = new THREE.Matrix4(),
  eye = new THREE.Vector3();

class Troupe extends THREE.Mesh {
  constructor(crowd, material, pick) {
    super(crowd.geometry, material);
    this.isBatchedMesh = true;
    this.frustumCulled = false;
    this.userData.static = true;
    this.crowd = crowd;
    this.pick = pick;
    this._matricesTexture = crowd.texture;
    this._colorsTexture = this.colorTexture = null;
    this._multiDrawInstances = null;
    this._multiDrawCount = 0;
    this.lists = {};
  }
  list(name) {
    if (this.lists[name]) return this.lists[name];
    const side = 32,
      ids = new THREE.DataTexture(new Uint32Array(side * side), side, side, THREE.RedIntegerFormat, THREE.UnsignedIntType);
    return (this.lists[name] = { ids, starts: new Int32Array(side * side), counts: new Int32Array(side * side) });
  }
  // Choose who is drawn by this camera, and how finely.
  // The mirror's near and far planes are slanted, so only its sides count.
  gather(name, camera, from, coarser, limit, planes = 6) {
    const { ids, starts, counts } = this.list(name),
      data = ids.image.data;
    frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const zoom = from.isPerspectiveCamera ? Math.tan((from.fov * Math.PI) / 360) / 0.435 : 1;
    eye.setFromMatrixPosition(from.matrixWorld);
    let n = 0;
    for (const p of this.crowd.people) {
      if (!p.shown || !this.pick(p)) continue;
      sphere.center.set(p.place.x, p.place.y + 0.95 * p.size, p.place.z);
      const d = sphere.center.distanceTo(eye) * zoom;
      sphere.radius = p.reach ?? 1.25;
      if (d > limit) continue;
      let seen = true;
      for (let i = 0; i < planes && seen; i++) seen = frustum.planes[i].distanceToPoint(sphere.center) > -sphere.radius;
      if (!seen) continue;
      let level = 0;
      while (level < REACH.length && d > REACH[level]) level++;
      level = Math.min(LEVELS - 1, level + coarser);
      for (const piece of p.wears) {
        const range = piece[level];
        if (!range || !range.count || n >= starts.length) continue;
        starts[n] = range.start;
        counts[n] = range.count;
        data[n++] = p.row;
      }
    }
    ids.needsUpdate = true;
    this._indirectTexture = ids;
    this._multiDrawStarts = starts;
    this._multiDrawCounts = counts;
    this._multiDrawCount = n;
  }
  onBeforeRender(renderer, scene, camera) {
    if (!this.pick) return;
    // Seen from under the ground, this is the wet street's mirror: only the
    // nearest people leave a legible reflection, and a rough one will do.
    const mirrored = camera !== this.crowd.camera && this.crowd.camera;
    if (mirrored) this.gather("mirror", camera, this.crowd.camera, 1, 24, 4);
    else this.gather("view", camera, camera, 0, 400);
  }
  // Ray-traced photos need plain meshes: bake the poses of the moment.
  clone() {
    return this.pick && !this.castShadow ? this.crowd.still(this) : new THREE.Group();
  }
}
class Shadows extends Troupe {
  constructor(crowd) {
    super(crowd, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), () => true);
    this.castShadow = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    depth.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 joint, grip;")
        .replace("#include <batching_vertex>", SKINNED);
    };
    depth.customProgramCacheKey = () => "crowd-depth";
    this.customDepthMaterial = depth;
  }
  onBeforeRender() {
    this._multiDrawCount = 0;
    this._indirectTexture ??= this.list("shadow").ids;
    this._multiDrawStarts ??= this.list("shadow").starts;
    this._multiDrawCounts ??= this.list("shadow").counts;
  }
  onBeforeShadow(renderer, object, camera, shadowCamera) {
    this.crowd.camera = camera;
    this.gather("shadow", shadowCamera, camera, 1, 90);
  }
}

// For the photo mode, the same dyes and flattened hair as in skin.js, worked
// out per vertex: the path tracer only multiplies them with the scan's maps.
function tint(palette, info, part, slot, bright) {
  const { x, y, z, w } = palette[part === 1 ? SLOT.skin : part === 2 ? SLOT.hair : slot] ?? palette[SLOT.skin],
    of = info.faceTone;
  if (part === 3) return [x, y, z];
  if (part === 2) return [x, y, z].map((c) => Math.min(6, c / info.cardMean));
  if (part === 1 || (!part && !slot)) return [x / of.r, y / of.g, z / of.b];
  if (part) return [1, 1, 1];
  return [x, y, z].map((c) => 1 + (Math.min(4, c / Math.max(bright * bright, 0.0016)) - 1) * w);
}
function press(v, { skull, skullSize }) {
  v.sub(skull).divide(skullSize);
  const l = v.length(), under = THREE.MathUtils.smoothstep(v.y - v.z * 0.34, skull.w - 0.42, skull.w + 0.04);
  if (l > 0.97) v.multiplyScalar(THREE.MathUtils.lerp(l, 0.97, under) / l);
  v.multiply(skullSize).add(skull);
}

// Collects vertices for every scan and garment, then becomes one geometry.
export class Store {
  constructor() {
    this.parts = [];
    this.count = 0;
    this.index = [];
  }
  // Returns one draw range per level of detail.
  add(m, levels) {
    const base = this.count;
    this.parts.push(m);
    this.count += m.count;
    return levels.map((list) => this.range(list, base));
  }
  range(list, base) {
    const start = this.index.length;
    for (const i of list) this.index.push(i + base);
    return { start: start * 4, count: list.length };
  }
  build() {
    const g = new THREE.BufferGeometry();
    const join = (key, size, Type, normalized) => {
      const out = new Type(this.count * size);
      let o = 0;
      for (const p of this.parts) {
        if (Type === Int8Array) for (let i = 0; i < p.count * size; i++) out[o + i] = Math.round(p[key][i] * 127);
        else out.set(p[key].subarray(0, p.count * size), o);
        o += p.count * size;
      }
      g.setAttribute(key, new THREE.BufferAttribute(out, size, normalized));
    };
    join("position", 3, Float32Array, false);
    join("normal", 3, Int8Array, true);
    join("uv", 2, Float32Array, false);
    join("joint", 4, Uint8Array, false);
    join("grip", 4, Uint8Array, true);
    join("region", 4, Uint8Array, false);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.index), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    return g;
  }
}

export class Crowd {
  constructor(scene, scans, store, capacity) {
    this.people = [];
    this.scans = scans;
    this.capacity = capacity;
    this.data = new Float32Array(ROW * capacity);
    this.texture = new THREE.DataTexture(this.data, ROW / 4, capacity, THREE.RGBAFormat, THREE.FloatType);
    this.geometry = store.build();
    this.camera = null;
    this.meshes = scans.map((info, i) => {
      const mesh = new Troupe(this, tissueMaterial({ ...lookOf(info), crowd: true }), (p) => p.scan === i);
      mesh.receiveShadow = true;
      mesh.name = "people";
      scene.add(mesh);
      return mesh;
    });
    this.shadows = new Shadows(this);
    scene.add(this.shadows);
  }
  // p: { scan, puppet, wears, palette, place, size }
  join(p) {
    if (this.people.length >= this.capacity) return null;
    p.row = this.people.length;
    p.shown = true;
    this.people.push(p);
    const o = p.row * ROW;
    p.palette.forEach((v, i) => this.data.set([v.x, v.y, v.z, v.w], o + i * 4));
    for (let i = PROP; i < SLOTS; i++) this.hold(p, i - PROP, M.identity());
    this.pose(p, true);
    return p;
  }
  pose(p, detail) {
    p.puppet.write(this.data, p.row * ROW + HEAD * 4, p.place, detail);
    this.texture.needsUpdate = true;
  }
  // Place something carried or pushed: a full world matrix.
  hold(p, slot, m) {
    const o = p.row * ROW + (HEAD + (PROP + slot) * 3) * 4,
      e = m.elements;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.data[o + r * 4 + c] = e[c * 4 + r];
  }
  still(mesh) {
    const g = this.geometry,
      { position, normal, uv, joint, grip, region } = g.attributes,
      index = g.index.array;
    const group = new THREE.Group(),
      info = this.scans[this.meshes.indexOf(mesh)],
      v = new THREE.Vector3();
    const looks = { body: info.maps.body, head: info.maps.head, card: info.maps.opacity, cloth: null };
    const out = Object.fromEntries(Object.keys(looks).map((k) => [k, { p: [], n: [], t: [], c: [] }]));
    for (const p of this.people) {
      if (!p.shown || !mesh.pick(p) || (this.camera && Math.hypot(p.place.x - this.camera.position.x, p.place.z - this.camera.position.z) > 60)) continue;
      const row = p.row * ROW + HEAD * 4;
      for (const piece of p.wears) {
        const { start, count } = piece[0];
        for (let k = start / 4; k < start / 4 + count; k++) {
          const i = index[k],
            part = region.getX(i),
            o = out[part === 0 ? "body" : part === 2 ? "card" : part === 3 ? "cloth" : "head"];
          for (const [src, to, w] of [[position, o.p, 1], [normal, o.n, 0]]) {
            v.fromBufferAttribute(src, i);
            if (w && p.palette[PALETTE].x && (part === 2 || (part === 1 && region.getY(i) > 40))) press(v, info);
            const r = [0, 0, 0];
            for (let c = 0; c < 4; c++) {
              const g = grip.getComponent(i, c), b = row + joint.getComponent(i, c) * 12;
              if (g) for (let a = 0; a < 3; a++) r[a] += g * (this.data[b + a * 4] * v.x + this.data[b + a * 4 + 1] * v.y + this.data[b + a * 4 + 2] * v.z + this.data[b + a * 4 + 3] * w);
            }
            to.push(...r);
          }
          o.t.push(uv.getX(i), uv.getY(i));
          o.c.push(...tint(p.palette, info, part, region.getY(i), region.getZ(i) / 255));
        }
      }
    }
    for (const [k, o] of Object.entries(out)) {
      if (!o.p.length) continue;
      const geo = new THREE.BufferGeometry();
      for (const [name, list, size] of [["position", o.p, 3], ["normal", o.n, 3], ["uv", o.t, 2], ["color", o.c, 3]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
      const m = new THREE.MeshStandardMaterial({ map: looks[k], vertexColors: true, roughness: k === "head" ? 0.5 : 0.88, side: THREE.DoubleSide, alphaTest: k === "card" ? 0.4 : 0 });
      group.add(new THREE.Mesh(geo, m));
    }
    return group;
  }
}
