// Fewer triangles for people seen from afar. Collapses the edges that change
// the shape least (quadric error), and only where the texture seams on both
// sides can follow. Returns one index list per target, all on the same vertices.
// `worth` says how much each vertex matters to the outline.
export function simplify(position, index, targets, worth = () => 1) {
  const count = position.length / 3,
    tri = index.length / 3;
  // Vertices split by a texture seam share a place.
  const spot = new Int32Array(count),
    seen = new Map();
  for (let i = 0; i < count; i++) {
    const k = (Math.round(position[i * 3] * 5e3) * 65536 + Math.round(position[i * 3 + 1] * 5e3)) * 65536 + Math.round(position[i * 3 + 2] * 5e3);
    if (!seen.has(k)) seen.set(k, i);
    spot[i] = seen.get(k);
  }
  const at = (i, c) => position[i * 3 + c];
  const face = Array.from({ length: tri }, (_, t) => [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]]);
  const alive = new Uint8Array(tri).fill(1),
    around = new Map(),
    Q = new Map(),
    stamp = new Int32Array(count);
  const plane = (a, b, c) => {
    const ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2);
    const vx = at(c, 0) - at(a, 0), vy = at(c, 1) - at(a, 1), vz = at(c, 2) - at(a, 2);
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1e-12;
    return [x / l, y / l, z / l, -(x * at(a, 0) + y * at(a, 1) + z * at(a, 2)) / l, l / 2];
  };
  const quadric = (p) => {
    if (!Q.has(p)) Q.set(p, new Float64Array(10));
    return Q.get(p);
  };
  const pile = (q, a, b, c, d, w) => {
    q[0] += w * a * a; q[1] += w * a * b; q[2] += w * a * c; q[3] += w * a * d; q[4] += w * b * b;
    q[5] += w * b * c; q[6] += w * b * d; q[7] += w * c * c; q[8] += w * c * d; q[9] += w * d * d;
  };
  const edges = new Map();
  let left = 0;
  face.forEach((f, t) => {
    const [a, b, c] = f.map((v) => spot[v]);
    if (a === b || b === c || a === c) return void (alive[t] = 0);
    left++;
    const [x, y, z, d, size] = plane(a, b, c),
      area = (size * (worth(f[0]) + worth(f[1]) + worth(f[2]))) / 3;
    for (const p of [a, b, c]) {
      pile(quadric(p), x, y, z, d, area);
      if (!around.has(p)) around.set(p, new Set());
      around.get(p).add(t);
    }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = p < q ? p * count + q : q * count + p;
      edges.set(k, edges.has(k) ? null : [p, q, x, y, z, area]);
    }
  });
  // Open borders (hems, hair cards) hold their line.
  for (const e of edges.values()) {
    if (!e) continue;
    const [p, q, x, y, z, area] = e;
    const ux = at(q, 0) - at(p, 0), uy = at(q, 1) - at(p, 1), uz = at(q, 2) - at(p, 2);
    let nx = uy * z - uz * y, ny = uz * x - ux * z, nz = ux * y - uy * x;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const d = -(nx * at(p, 0) + ny * at(p, 1) + nz * at(p, 2));
    for (const v of [p, q]) pile(quadric(v), nx, ny, nz, d, area * 6);
  }
  const cost = (from, to) => {
    const q = Q.get(from), r = Q.get(to), x = at(to, 0), y = at(to, 1), z = at(to, 2);
    const v = (q[0] + r[0]) * x * x + (q[4] + r[4]) * y * y + (q[7] + r[7]) * z * z + q[9] + r[9] + 2 * ((q[1] + r[1]) * x * y + (q[2] + r[2]) * x * z + (q[3] + r[3]) * x + (q[5] + r[5]) * y * z + (q[6] + r[6]) * y + (q[8] + r[8]) * z);
    const l = (at(from, 0) - x) ** 2 + (at(from, 1) - y) ** 2 + (at(from, 2) - z) ** 2;
    return Math.max(0, v) + l * 2e-7;
  };
  // A binary heap of candidate collapses, oldest ones skipped by stamp.
  const heap = [];
  const push = (e) => {
    let i = heap.push(e) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= e[0]) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0], e = heap.pop(), n = heap.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c++;
      if (heap[c][0] >= e[0]) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = e;
    return top;
  };
  const near = (p) => {
    const out = new Set();
    for (const t of around.get(p)) for (const v of face[t]) if (spot[v] !== p) out.add(spot[v]);
    return out;
  };
  const offer = (p) => {
    for (const q of near(p)) {
      push([cost(p, q), p, q, stamp[p], stamp[q]]);
      push([cost(q, p), q, p, stamp[q], stamp[p]]);
    }
  };
  for (const p of around.keys()) for (const q of near(p)) push([cost(p, q), p, q, 0, 0]);
  const results = [];
  const snapshot = () => {
    const out = [];
    for (let t = 0; t < tri; t++) if (alive[t]) out.push(...face[t]);
    results.push(out);
  };
  let next = 0;
  while (next < targets.length) {
    // Better a few triangles too many than a leg missing.
    if (left <= targets[next] || !heap.length || heap[0][0] > 1.5e-4) {
      snapshot();
      next++;
      continue;
    }
    const [, p, q, a, b] = pop();
    if (a !== stamp[p] || b !== stamp[q] || !around.has(p) || !around.has(q)) continue;
    // Every copy of p along a seam needs a copy of q on its own side.
    const to = new Map();
    for (const t of around.get(p)) {
      const u = face[t].find((v) => spot[v] === p), v = face[t].find((w) => spot[w] === q);
      if (v !== undefined && !to.has(u)) to.set(u, v);
    }
    let fine = to.size > 0;
    for (const t of around.get(p)) if (!to.has(face[t].find((v) => spot[v] === p))) fine = false;
    if (!fine) continue;
    // Refuse to fold a neighbour over.
    for (const t of around.get(p)) {
      const f = face[t].map((v) => spot[v]);
      if (f.includes(q)) continue;
      const n = plane(...f), m = plane(...f.map((v) => (v === p ? q : v)));
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0.15 || m[4] < 1e-9) {
        fine = false;
        break;
      }
    }
    if (!fine) continue;
    for (const t of around.get(p)) {
      const f = face[t];
      if (f.some((v) => spot[v] === q)) {
        alive[t] = 0;
        left--;
        for (const v of f) if (spot[v] !== p) around.get(spot[v]).delete(t);
      } else {
        face[t] = f.map((v) => (spot[v] === p ? to.get(v) : v));
        around.get(q).add(t);
      }
    }
    const e = Q.get(q), r = Q.get(p);
    for (let i = 0; i < 10; i++) e[i] += r[i];
    around.delete(p);
    stamp[q]++;
    offer(q);
  }
  return results;
}
