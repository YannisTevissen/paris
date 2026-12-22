import * as THREE from "./vendor/three.module.js";

// Street lamps come from a scan far denser than any but the closest needs.
// The nearest few use it; the rest share a welded, reduced copy.
const NEAR = 6;
const field = [];

// Vertex clustering on a small grid. Hard edges survive because the facing of
// each vertex is part of its key.
export function reduce(geometry, cell) {
  const { position, normal } = geometry.attributes,
    seen = new Map(),
    to = new Uint32Array(position.count),
    keep = [];
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i) * 0.6, position.getZ(i)]
      .map((v) => Math.round(v / cell))
      .concat(normal ? [normal.getX(i), normal.getY(i), normal.getZ(i)].map((v) => Math.round(v * 0.9)) : [])
      .join();
    if (!seen.has(key)) {
      seen.set(key, keep.length);
      keep.push(i);
    }
    to[i] = seen.get(key);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const array = new Float32Array(keep.length * a.itemSize);
    keep.forEach((i, n) => {
      for (let k = 0; k < a.itemSize; k++) array[n * a.itemSize + k] = a.getComponent(i, k);
    });
    out.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize));
  }
  const index = [],
    source = geometry.index,
    count = source ? source.count : position.count,
    used = new Set();
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => to[source ? source.getX(i + n) : i + n]);
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((p, q) => p - q).join();
    if (used.has(key)) continue;
    used.add(key);
    index.push(a, b, c);
  }
  out.setIndex(index);
  return out;
}

export function lampField(scene, model, spots) {
  field.length = 0;
  if (!model || !spots.length) return;
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0),
    o = new THREE.Object3D();
  const lamps = spots.map(({ x, y, z, ry, s }) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.scale.setScalar(s);
    o.updateMatrix();
    return { x, z, m: o.matrix.clone() };
  });
  const instanced = (part, geometry, count) => {
    const mesh = new THREE.InstancedMesh(geometry, part.material, count);
    mesh.castShadow = part.material.userData.castShadow !== false;
    mesh.receiveShadow = true;
    mesh.userData.static = true;
    scene.add(mesh);
    return mesh;
  };
  // Far copies are grouped by block, so whole blocks leave the frustum.
  const blocks = new Map();
  for (const lamp of lamps) {
    const key = Math.floor(lamp.x / 75) + "," + Math.floor(lamp.z / 70);
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(lamp);
  }
  const far = model.parts.map((p) => reduce(p.geometry, 0.03));
  for (const list of blocks.values()) {
    const meshes = model.parts.map((p, i) => instanced(p, far[i], list.length));
    list.forEach((lamp, i) => {
      lamp.meshes = meshes;
      lamp.i = i;
      for (const m of meshes) m.setMatrixAt(i, lamp.m);
    });
    for (const m of meshes) {
      m.computeBoundingSphere();
      if (!m.castShadow) continue;
      // The swap below must not disturb the shadows: they come from copies that stay.
      const shade = new THREE.InstancedMesh(m.geometry, m.material, m.count);
      shade.instanceMatrix.copy(m.instanceMatrix);
      shade.castShadow = shade.userData.static = shade.userData.shadowOnly = true;
      m.castShadow = false;
      scene.add(shade);
    }
  }
  const near = model.parts.map((p) => instanced(p, p.geometry, NEAR));
  for (const m of near) {
    m.frustumCulled = m.castShadow = false;
    for (let i = 0; i < NEAR; i++) m.setMatrixAt(i, hidden);
  }
  field.push({ lamps, near, hidden, shown: [], x: 1e9, z: 1e9 });
}

export function updateLamps(pos) {
  const f = field[0];
  if (!f || (pos.x - f.x) ** 2 + (pos.z - f.z) ** 2 < 4) return;
  f.x = pos.x;
  f.z = pos.z;
  const next = f.lamps
    .map((lamp) => ({ lamp, d: (lamp.x - pos.x) ** 2 + (lamp.z - pos.z) ** 2 }))
    .filter((e) => e.d < 900)
    .sort((a, b) => a.d - b.d)
    .slice(0, NEAR)
    .map((e) => e.lamp);
  if (next.length === f.shown.length && next.every((l) => f.shown.includes(l))) return;
  const swap = (lamp, m) => {
    for (const mesh of lamp.meshes) {
      mesh.setMatrixAt(lamp.i, m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  for (const lamp of f.shown) swap(lamp, lamp.m);
  for (const lamp of next) swap(lamp, f.hidden);
  f.shown = next;
  for (const mesh of f.near) {
    for (let i = 0; i < NEAR; i++) mesh.setMatrixAt(i, next[i]?.m ?? f.hidden);
    mesh.instanceMatrix.needsUpdate = true;
  }
}
