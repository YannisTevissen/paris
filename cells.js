import * as THREE from "./vendor/three.module.js";

// The city is merged into one mesh per material, which saves draw calls but
// means that every wall in Paris is submitted for every view. Sort the
// triangles of those meshes by place, and draw only the blocks in sight, still
// with a single call.
const LEAF = 1400, // triangles
  SMALLEST = 14; // metres
const p = new Float64Array(24);
let waiting = null;

class Cells {
  constructor(mesh, index, boxes, starts) {
    this.boxes = boxes;
    this.count = starts.length - 1;
    this.bytes = index.array.BYTES_PER_ELEMENT;
    this.ends = starts;
    // Shadows are drawn between culling a view and drawing it, so they keep their own list.
    const list = () => ({ starts: new Int32Array(this.count), counts: new Int32Array(this.count), runs: 0, drawn: 0 });
    this.view = list();
    this.shade = list();
    const range = mesh.geometry.drawRange;
    const cells = this,
      before = mesh.onBeforeRender,
      after = mesh.onAfterRender;
    this.matrix = mesh.matrixWorld.elements;
    const open = (list) => {
      range.count = list.drawn;
      waiting = list;
    };
    const close = () => {
      range.count = Infinity;
      waiting = null;
    };
    mesh.onBeforeRender = function (...a) {
      before.apply(this, a);
      open(cells.view);
    };
    mesh.onAfterRender = function (...a) {
      close();
      after.apply(this, a);
    };
    mesh.onBeforeShadow = () => open(this.shade);
    mesh.onAfterShadow = close;
  }

  // Keep the blocks inside six planes. Neighbours in the list join into one run.
  cut(planes, list) {
    const { boxes: b, ends, matrix: m } = this,
      { starts, counts } = list;
    let n = 0,
      drawn = 0,
      last = -1;
    for (let j = 0; j < 24; j += 4)
      for (let k = 0; k < 4; k++)
        p[j + k] = planes[j] * m[k * 4] + planes[j + 1] * m[k * 4 + 1] + planes[j + 2] * m[k * 4 + 2] + (k === 3 ? planes[j + 3] : 0);
    for (let i = 0, k = 0; i < this.count; i++, k += 6) {
      let out = false;
      for (let j = 0; j < 24 && !out; j += 4) {
        const x = p[j] > 0 ? b[k + 3] : b[k],
          y = p[j + 1] > 0 ? b[k + 4] : b[k + 1],
          z = p[j + 2] > 0 ? b[k + 5] : b[k + 2];
        out = p[j] * x + p[j + 1] * y + p[j + 2] * z + p[j + 3] < 0;
      }
      if (out) continue;
      const size = ends[i + 1] - ends[i];
      drawn += size;
      if (last === i - 1 && n) counts[n - 1] += size;
      else {
        starts[n] = ends[i] * this.bytes;
        counts[n++] = size;
      }
      last = i;
    }
    list.runs = n;
    list.drawn = drawn;
    return n > 0;
  }
}

// One draw call for a list of runs, where the browser can.
export function drawInRuns(renderer) {
  const gl = renderer.getContext(),
    multi = gl.getExtension("WEBGL_multi_draw"),
    draw = gl.drawElements;
  gl.drawElements = function (mode, count, type, offset) {
    const c = waiting;
    if (!c || c.drawn !== count) return draw.call(gl, mode, count, type, offset);
    if (c.runs > 1 && multi) multi.multiDrawElementsWEBGL(mode, c.counts, 0, type, c.starts, 0, c.runs);
    else for (let i = 0; i < c.runs; i++) draw.call(gl, mode, c.counts[i], type, c.starts[i]);
  };
}

// Split a set of triangles in halves until each part is small, and return the
// order that puts the parts side by side.
function arrange(mid, n) {
  let order = new Uint32Array(n),
    spare = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const starts = [];
  const split = (from, to) => {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++)
      for (let k = 0; k < 3; k++) {
        const v = mid[order[i] * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    const size = hi.map((v, k) => v - lo[k]),
      axis = size[0] > size[2] ? (size[0] > size[1] ? 0 : 1) : size[2] > size[1] ? 2 : 1;
    if (to - from <= LEAF || size[axis] < SMALLEST) return void starts.push(from);
    const half = (lo[axis] + hi[axis]) / 2;
    let a = from,
      b = to;
    for (let i = from; i < to; i++) {
      const t = order[i];
      if (mid[t * 3 + axis] < half) spare[a++] = t;
      else spare[--b] = t;
    }
    order.set(spare.subarray(from, to), from);
    split(from, a);
    split(a, to);
  };
  split(0, n);
  return { order, starts };
}

export function sortIntoCells(scene) {
  const users = new Map(),
    managed = new Set();
  scene.traverse((o) => o.isMesh && users.set(o.geometry, (users.get(o.geometry) ?? 0) + 1));
  // What has levels of detail arranges its own triangles.
  scene.traverse((o) => o.isLOD && o.traverse((part) => managed.add(part)));
  scene.traverse((o) => {
    if (managed.has(o)) return;
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.frustumCulled) return;
    if (Array.isArray(o.material) || o.material.isShaderMaterial) return;
    // It shows a part of its list, near or far, thick or thin: the order has a meaning.
    if (o.userData.halves) return;
    const { geometry: g } = o,
      { position } = g.attributes,
      n = (g.index?.count ?? position.count) / 3;
    if (n < 2 * LEAF || users.get(g) > 1 || position.usage !== THREE.StaticDrawUsage) return;
    g.boundingSphere ?? g.computeBoundingSphere();
    if (g.boundingSphere.radius < SMALLEST) return;
    const at = g.index ? (i) => g.index.getX(i) : (i) => i,
      mid = new Float32Array(n * 3),
      corners = new Float32Array(n * 9);
    for (let i = 0; i < n * 3; i++) {
      const v = at(i);
      for (let k = 0; k < 3; k++) {
        const w = (corners[i * 3 + k] = position.getComponent(v, k));
        mid[((i / 3) | 0) * 3 + k] += w / 3;
      }
    }
    const { order, starts } = arrange(mid, n);
    if (starts.length < 2) return;
    const index = new (position.count > 65535 ? Uint32Array : Uint16Array)(n * 3),
      boxes = new Float32Array(starts.length * 6);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) index[i * 3 + k] = at(order[i] * 3 + k);
    starts.push(n);
    for (let c = 0; c + 1 < starts.length; c++) {
      const box = boxes.subarray(c * 6, c * 6 + 6).fill(Infinity, 0, 3).fill(-Infinity, 3);
      for (let i = starts[c]; i < starts[c + 1]; i++)
        for (let k = 0; k < 9; k++) {
          const v = corners[order[i] * 9 + k];
          if (v < box[k % 3]) box[k % 3] = v;
          if (v > box[3 + (k % 3)]) box[3 + (k % 3)] = v;
        }
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    o.cells = new Cells(o, g.index, boxes, Int32Array.from(starts, (t) => t * 3));
  });
}
