// From an implicit solid to a light mesh. Only the half x >= 0 is worked on;
// the other side is its mirror image, so animals stay symmetrical and cost half.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const ease = (v, a, b) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Rounded union: `k` is the width of the fillet in metres.
export const blend = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

// Tapered capsule from a to b. `flat` narrows it sideways.
export function limb(a, b, r1, r2, flat = 1) {
  const [ax, ay, az] = a,
    bx = b[0] - ax,
    by = b[1] - ay,
    bz = b[2] - az,
    n = 1 / (bx * bx + by * by + bz * bz),
    s = 1 / flat;
  return (x, y, z) => {
    x -= ax;
    y -= ay;
    z -= az;
    const t = clamp((x * bx + y * by + z * bz) * n, 0, 1),
      u = (x - bx * t) * s,
      v = y - by * t,
      w = z - bz * t;
    return Math.sqrt(u * u + v * v + w * w) - r1 - (r2 - r1) * t;
  };
}
export function egg([cx, cy, cz], [rx, ry, rz]) {
  return (x, y, z) => {
    x = (x - cx) / rx;
    y = (y - cy) / ry;
    z = (z - cz) / rz;
    const k = Math.sqrt(x * x + y * y + z * z),
      g = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry) + (z * z) / (rz * rz));
    return g > 1e-6 ? (k * (k - 1)) / g : -Math.min(rx, ry, rz);
  };
}
// Smooth curve through [t, a, b, …] keys without overshoot, tabulated.
export function curve(keys, size = 200) {
  const n = keys.length,
    dims = keys[0].length - 1,
    t0 = keys[0][0],
    t1 = keys[n - 1][0],
    table = [];
  for (let d = 1; d <= dims; d++) {
    const slope = [],
      m = [];
    for (let i = 0; i < n - 1; i++) slope.push((keys[i + 1][d] - keys[i][d]) / (keys[i + 1][0] - keys[i][0]));
    for (let i = 0; i < n; i++) {
      const a = slope[i - 1] ?? slope[i],
        b = slope[i] ?? a;
      m.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b));
    }
    const row = new Float32Array(size + 1);
    for (let j = 0, i = 0; j <= size; j++) {
      const t = t0 + ((t1 - t0) * j) / size;
      while (i < n - 2 && t > keys[i + 1][0]) i++;
      const h = keys[i + 1][0] - keys[i][0],
        u = (t - keys[i][0]) / h,
        v = 1 - u;
      row[j] = keys[i][d] * (1 + 2 * u) * v * v + m[i] * h * u * v * v + keys[i + 1][d] * u * u * (3 - 2 * u) - m[i + 1] * h * u * u * v;
    }
    table.push(row);
  }
  const at = (d, t) => {
    const f = clamp((t - t0) / (t1 - t0), 0, 1) * size,
      i = Math.min(size - 1, f | 0);
    return table[d][i] + (table[d][i + 1] - table[d][i]) * (f - i);
  };
  return Object.assign(at, { from: t0, to: t1 });
}
// A body drawn like an anatomy plate: top line, bottom line and half width
// along an axis. `over` and `under` square or sharpen the two halves of the section.
export function loft(keys, over = 2.2, under = 2, waist = 0.55) {
  const at = curve(keys);
  return (x, y, t) => {
    const top = at(0, t),
      low = at(1, t),
      w = at(2, t),
      mid = low + (top - low) * waist,
      v = y - mid,
      h = v > 0 ? top - mid : mid - low,
      n = v > 0 ? over : under;
    const reach = Math.pow(Math.pow(Math.abs(x) / w, n) + Math.pow(Math.abs(v) / h, n), 1 / n);
    const d = reach > 0.05 ? Math.sqrt(x * x + v * v) * (1 - 1 / reach) : -Math.min(w, h);
    const off = t < at.from ? at.from - t : t > at.to ? t - at.to : 0;
    return off ? Math.hypot(off, Math.max(d, 0)) : d;
  };
}
// Grid lines whose spacing follows step(position).
export function lines(from, to, step) {
  const out = [from];
  while (out[out.length - 1] < to) out.push(out[out.length - 1] + step(out[out.length - 1]));
  return out;
}
export function gradient(f, x, y, z, out, e = 0.0015) {
  const gx = f(x + e, y, z) - f(Math.abs(x - e), y, z),
    gy = f(x, y + e, z) - f(x, y - e, z),
    gz = f(x, y, z + e) - f(x, y, z - e),
    n = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  out[0] = gx / n;
  out[1] = gy / n;
  out[2] = gz / n;
  return n / (2 * e);
}

// Dual contouring by averaged crossings: one vertex per cell on the surface,
// then a Newton step onto it. The layer of cells astride x = 0 collapses onto the plane.
export function polygonise(f, xs, ys, zs) {
  const X = xs.length,
    Y = ys.length,
    Z = zs.length,
    B = 4,
    val = new Float32Array(X * Y * Z),
    id = (i, j, k) => i + X * (j + Y * k);
  for (let k = 0; k < Z; k += B)
    for (let j = 0; j < Y; j += B)
      for (let i = 0; i < X; i += B) {
        const i2 = Math.min(X, i + B),
          j2 = Math.min(Y, j + B),
          k2 = Math.min(Z, k + B),
          I = Math.min(X - 1, i2),
          J = Math.min(Y - 1, j2),
          K = Math.min(Z - 1, k2);
        // Whole blocks far from the skin only need a sign.
        const d = f((xs[i] + xs[I]) / 2, (ys[j] + ys[J]) / 2, (zs[k] + zs[K]) / 2),
          far = Math.abs(d) > 1.15 * Math.hypot(xs[I] - xs[i], ys[J] - ys[j], zs[K] - zs[k]);
        for (let c = k; c < k2; c++) for (let b = j; b < j2; b++) for (let a = i; a < i2; a++) val[id(a, b, c)] = far ? d : f(xs[a], ys[b], zs[c]);
      }
  const pos = [],
    tri = [],
    cell = new Map();
  const vertex = (i, j, k) => {
    const key = i + 1 + (X + 1) * (j + Y * k);
    let v = cell.get(key);
    if (v !== undefined) return v;
    let sx = 0,
      sy = 0,
      sz = 0,
      n = 0;
    const cross = (a, b, c, d, e, g) => {
      const p = val[id(a, b, c)],
        q = val[id(d, e, g)];
      if (p < 0 === q < 0) return;
      const t = p / (p - q);
      sx += xs[a] + (xs[d] - xs[a]) * t;
      sy += ys[b] + (ys[e] - ys[b]) * t;
      sz += zs[c] + (zs[g] - zs[c]) * t;
      n++;
    };
    const flat = i < 0,
      I = flat ? 0 : i;
    for (const b of [j, j + 1]) for (const c of [k, k + 1]) if (!flat) cross(I, b, c, I + 1, b, c);
    for (const a of flat ? [0] : [I, I + 1]) {
      for (const c of [k, k + 1]) cross(a, j, c, a, j + 1, c);
      for (const b of [j, j + 1]) cross(a, b, k, a, b, k + 1);
    }
    v = pos.length / 3;
    pos.push(flat ? 0 : sx / n, sy / n, sz / n);
    cell.set(key, v);
    return v;
  };
  const quad = (a, b, c, d, flip) => {
    const l = (p, q) => (pos[3 * p] - pos[3 * q]) ** 2 + (pos[3 * p + 1] - pos[3 * q + 1]) ** 2 + (pos[3 * p + 2] - pos[3 * q + 2]) ** 2;
    if (flip) [b, d] = [d, b];
    if (l(a, c) < l(b, d)) tri.push(a, b, c, a, c, d);
    else tri.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < Z - 1; k++)
    for (let j = 1; j < Y - 1; j++)
      for (let i = 0; i < X - 1; i++) {
        const p = val[id(i, j, k)] < 0;
        if (p !== val[id(i + 1, j, k)] < 0) quad(vertex(i, j - 1, k - 1), vertex(i, j, k - 1), vertex(i, j, k), vertex(i, j - 1, k), !p);
        if (p !== val[id(i, j + 1, k)] < 0) quad(vertex(i - 1, j, k - 1), vertex(i - 1, j, k), vertex(i, j, k), vertex(i, j, k - 1), !p);
        if (p !== val[id(i, j, k + 1)] < 0) quad(vertex(i - 1, j - 1, k), vertex(i, j - 1, k), vertex(i, j, k), vertex(i - 1, j, k), !p);
      }
  const g = [0, 0, 0];
  for (let i = 0; i < pos.length; i += 3) {
    const slope = gradient(f, pos[i], pos[i + 1], pos[i + 2], g),
      s = clamp(f(pos[i], pos[i + 1], pos[i + 2]) / Math.max(slope, 0.4), -0.006, 0.006);
    if (pos[i] > 0) pos[i] = Math.max(1e-5, pos[i] - g[0] * s);
    pos[i + 1] -= g[1] * s;
    pos[i + 2] -= g[2] * s;
  }
  return { pos, tri };
}

// Edge collapse by quadric error. `care(x, y, z)` says how much a place matters.
export function simplify({ pos, tri }, count, care = () => 1) {
  const n = pos.length / 3,
    P = Float64Array.from(pos),
    T = Int32Array.from(tri),
    Q = new Float64Array(n * 10),
    around = Array.from({ length: n }, () => []),
    age = new Int32Array(n),
    gone = new Uint8Array(n),
    seam = new Uint8Array(n);
  for (let i = 0; i < n; i++) seam[i] = P[3 * i] === 0 ? 1 : 0;
  const N = [0, 0, 0];
  const normal = (a, b, c) => {
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    N[0] = uy * vz - uz * vy;
    N[1] = uz * vx - ux * vz;
    N[2] = ux * vy - uy * vx;
    return Math.sqrt(N[0] * N[0] + N[1] * N[1] + N[2] * N[2]);
  };
  let alive = T.length / 3;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3,
      b = T[t + 1] * 3,
      c = T[t + 2] * 3,
      l = normal(a, b, c) || 1e-12,
      w = l * care((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3),
      x = N[0] / l,
      y = N[1] / l,
      z = N[2] / l,
      d = -(x * P[a] + y * P[a + 1] + z * P[a + 2]),
      q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (let e = 0; e < 3; e++) {
      around[T[t + e]].push(t);
      for (let i = 0; i < 10; i++) Q[T[t + e] * 10 + i] += q[i] * w;
    }
  }
  const q = new Float64Array(10);
  const error = (x, y, z) =>
    q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const heap = [];
  const push = (e) => {
    let i = heap.push(e) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p].cost <= e.cost) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0],
      e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1].cost < heap[c].cost) c++;
        if (heap[c].cost >= e.cost) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = e;
    }
    return top;
  };
  const consider = (a, b) => {
    for (let i = 0; i < 10; i++) q[i] = Q[a * 10 + i] + Q[b * 10 + i];
    const A = a * 3,
      B = b * 3,
      flat = seam[a] || seam[b];
    let best = null;
    const attempt = (x, y, z) => {
      if (flat) x = 0;
      const cost = error(x, y, z);
      if (!best || cost < best.cost) best = { cost, x, y, z };
    };
    if (!seam[b]) attempt(P[A], P[A + 1], P[A + 2]);
    if (!seam[a]) attempt(P[B], P[B + 1], P[B + 2]);
    if (seam[a] === seam[b]) attempt((P[A] + P[B]) / 2, (P[A + 1] + P[B + 1]) / 2, (P[A + 2] + P[B + 2]) / 2);
    const len = (P[A] - P[B]) ** 2 + (P[A + 1] - P[B + 1]) ** 2 + (P[A + 2] - P[B + 2]) ** 2;
    // The exact minimum, unless the patch is too flat to have one nearby.
    const det = q[0] * (q[4] * q[7] - q[5] * q[5]) - q[1] * (q[1] * q[7] - q[5] * q[2]) + q[2] * (q[1] * q[5] - q[4] * q[2]);
    if (!flat && Math.abs(det) > 1e-15) {
      const x = -(q[3] * (q[4] * q[7] - q[5] * q[5]) - q[1] * (q[6] * q[7] - q[5] * q[8]) + q[2] * (q[6] * q[5] - q[4] * q[8])) / det,
        y = -(q[0] * (q[6] * q[7] - q[8] * q[5]) - q[3] * (q[1] * q[7] - q[5] * q[2]) + q[2] * (q[1] * q[8] - q[6] * q[2])) / det,
        z = -(q[0] * (q[4] * q[8] - q[5] * q[6]) - q[1] * (q[1] * q[8] - q[6] * q[2]) + q[3] * (q[1] * q[5] - q[4] * q[2])) / det;
      if ((x - P[A]) ** 2 + (y - P[A + 1]) ** 2 + (z - P[A + 2]) ** 2 < len * 2 && x > 0) attempt(x, y, z);
    }
    if (!best) attempt(0, (P[A + 1] + P[B + 1]) / 2, (P[A + 2] + P[B + 2]) / 2);
    // Long flat triangles would crease when the skin bends: price length a little.
    best.cost += 4e-3 * len * len;
    push(Object.assign(best, { a, b, va: age[a], vb: age[b] }));
  };
  const has = (t, v) => T[t] === v || T[t + 1] === v || T[t + 2] === v;
  const ring = (v) => {
    const s = new Set();
    for (const t of around[v]) for (let e = 0; e < 3; e++) if (T[t + e] !== v) s.add(T[t + e]);
    return s;
  };
  const folds = (v, other, e) => {
    for (const t of around[v]) {
      if (has(t, other)) continue;
      const o = [T[t], T[t + 1], T[t + 2]],
        a = o[0] * 3,
        b = o[1] * 3,
        c = o[2] * 3,
        l = normal(a, b, c),
        x = N[0],
        y = N[1],
        z = N[2],
        i = v * 3,
        keep = [P[i], P[i + 1], P[i + 2]];
      P[i] = e.x;
      P[i + 1] = e.y;
      P[i + 2] = e.z;
      const m = normal(a, b, c),
        turn = x * N[0] + y * N[1] + z * N[2];
      P[i] = keep[0];
      P[i + 1] = keep[1];
      P[i + 2] = keep[2];
      if (turn < 0.35 * l * m || m < 1e-9) return true;
    }
    return false;
  };
  for (let v = 0; v < n; v++) for (const w of ring(v)) if (w > v) consider(v, w);
  while (alive > count && heap.length) {
    const e = pop(),
      { a, b } = e;
    if (gone[a] || gone[b] || age[a] !== e.va || age[b] !== e.vb) continue;
    const ra = ring(a),
      rb = ring(b);
    let common = 0,
      shared = 0;
    for (const w of ra) if (rb.has(w)) common++;
    for (const t of around[a]) if (has(t, b)) shared++;
    if (common !== shared || (seam[a] && seam[b] && shared > 1)) continue;
    if (folds(a, b, e) || folds(b, a, e)) continue;
    P[a * 3] = e.x;
    P[a * 3 + 1] = e.y;
    P[a * 3 + 2] = e.z;
    seam[a] |= seam[b];
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    gone[b] = 1;
    age[a]++;
    const kept = [];
    for (const t of around[a]) if (!has(t, b)) kept.push(t);
    for (const t of around[b]) {
      if (has(t, a)) {
        alive--;
        for (let i = 0; i < 3; i++) if (T[t + i] !== a && T[t + i] !== b) around[T[t + i]] = around[T[t + i]].filter((o) => o !== t);
        T[t] = -1;
        continue;
      }
      for (let i = 0; i < 3; i++) if (T[t + i] === b) T[t + i] = a;
      kept.push(t);
    }
    around[a] = kept;
    for (const w of ring(a)) consider(a, w);
  }
  const map = new Int32Array(n).fill(-1),
    out = { pos: [], tri: [] };
  for (let t = 0; t < T.length; t += 3)
    if (T[t] >= 0)
      for (let e = 0; e < 3; e++) {
        const v = T[t + e];
        if (map[v] < 0) {
          map[v] = out.pos.length / 3;
          out.pos.push(seam[v] ? 0 : P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        }
        out.tri.push(map[v]);
      }
  return out;
}
// Cuts the skin open along side(x, y, z) = 0 wherever open(x, y, z) holds. Both lips
// get their own vertices: `tag` is +1 or -1 on them, `rim` lists the cut edges.
export function slit({ pos, tri }, side, open) {
  const p = [...pos],
    out = [],
    tag = new Array(pos.length / 3).fill(0),
    rim = [],
    made = new Map(),
    at = (v) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]],
    s = tag.map((_, v) => side(...at(v)) || 1e-9);
  const cut = (a, b) => {
    if (s[a] > 0 === s[b] > 0) return null;
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    if (made.has(key)) return made.get(key);
    const k = s[a] / (s[a] - s[b]),
      A = at(a),
      q = at(b).map((v, i) => A[i] + (v - A[i]) * k);
    let ids = null;
    if (open(...q)) {
      ids = [p.length / 3, p.length / 3 + 1];
      p.push(...q, ...q);
      tag.push(1, -1);
    }
    made.set(key, ids);
    return ids;
  };
  for (let i = 0; i < tri.length; i += 3) {
    let [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]];
    const turns = [cut(a, b), cut(b, c), cut(c, a)];
    if (!turns.some(Boolean)) {
      out.push(a, b, c);
      continue;
    }
    // Turn the triangle until its lone corner comes first.
    while (s[b] > 0 !== s[c] > 0) [a, b, c] = [b, c, a];
    const ab = cut(a, b),
      ca = cut(c, a),
      up = s[a] > 0 ? 0 : 1,
      low = 1 - up;
    if (ab && ca) {
      out.push(a, ab[up], ca[up], ab[low], b, c, ab[low], c, ca[low]);
      rim.push(up ? [ca, ab] : [ab, ca]);
    } else if (ab) out.push(a, ab[up], c, ab[low], b, c);
    else out.push(a, b, ca[up], ca[low], b, c);
  }
  return { pos: p, tri: out, tag, rim };
}
export function mirror({ pos, tri, tag, rim }) {
  const n = pos.length / 3,
    p = [...pos],
    t = [...tri],
    twin = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (pos[3 * i] === 0) {
      twin[i] = i;
      continue;
    }
    twin[i] = p.length / 3;
    p.push(-pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
  }
  for (let i = 0; i < tri.length; i += 3) t.push(twin[tri[i]], twin[tri[i + 2]], twin[tri[i + 1]]);
  const tags = tag && [...tag];
  if (tag) for (let i = 0; i < n; i++) tags[twin[i]] = tag[i];
  const edges = rim && [...rim, ...rim.map(([a, b]) => [b.map((v) => twin[v]), a.map((v) => twin[v])])];
  return { pos: p, tri: t, tag: tags, rim: edges };
}
