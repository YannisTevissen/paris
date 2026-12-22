import * as THREE from "./vendor/three.module.js";

// Sheet metal. A body is one smooth field, negative inside; a sheet is a net of
// triangles pulled onto its zero level. Windows, lamps and doors are then cut
// out of that sheet along exact curves, so every panel keeps the curvature,
// and the reflections, of its neighbour.
export const smax = (a, b, r) => {
  const h = Math.max(r - Math.abs(a - b), 0) / r;
  return Math.max(a, b) + (h * h * h * r) / 6;
};
export const smin = (a, b, r) => -smax(-a, -b, r);
export const ramp = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const all = (r, ...s) => s.reduce((a, b) => smax(a, b, r));

// Natural cubic spline: no jump in curvature, so no kink in a highlight.
export function spline(points) {
  const n = points.length - 1,
    x = points.map((p) => p[0]),
    y = points.map((p) => p[1]),
    m = new Float64Array(n + 1),
    c = new Float64Array(n + 1),
    d = new Float64Array(n + 1);
  for (let i = 1; i < n; i++) {
    const h0 = x[i] - x[i - 1],
      h1 = x[i + 1] - x[i],
      p = 2 * (h0 + h1) - h0 * c[i - 1];
    c[i] = h1 / p;
    d[i] = (6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0) - h0 * d[i - 1]) / p;
  }
  for (let i = n - 1; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
  const curve = (v) => {
    let i = 0;
    while (i < n - 1 && v > x[i + 1]) i++;
    const h = x[i + 1] - x[i],
      b = (v - x[i]) / h,
      a = 1 - b;
    // Straight on beyond the ends.
    if (a > 1 || b > 1) {
      const e = a > 1 ? 0 : n,
        s = (y[i + 1] - y[i]) / h + ((e ? 1 : -1) * (h * (m[i] * (e ? 1 : 2) + m[i + 1] * (e ? 2 : 1)))) / 6;
      return y[e] + s * (v - x[e]);
    }
    return a * y[i] + b * y[i + 1] + (((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h * h) / 6;
  };
  // These are asked for millions of times: read them off a fine table.
  const from = x[0] - 0.3,
    step = (x[n] - x[0] + 0.6) / 1023,
    table = Float64Array.from({ length: 1024 }, (_, i) => curve(from + i * step));
  return (v) => {
    const u = (v - from) / step,
      i = Math.floor(u);
    return i >= 0 && i < 1023 ? table[i] + (table[i + 1] - table[i]) * (u - i) : curve(v);
  };
}
// Signed distance to a closed outline with rounded corners.
export function outline(points, r = 0) {
  const n = points.length;
  return (x, y) => {
    let best = Infinity,
      inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = points[j],
        [bx, by] = points[i],
        ux = bx - ax,
        uy = by - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)));
      best = Math.min(best, (x - ax - ux * t) ** 2 + (y - ay - uy * t) ** 2);
      if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
    }
    return (inside ? -1 : 1) * Math.sqrt(best) - r;
  };
}

let ids = 0;
const vertex = (x, y, z, nx = 0, ny = 1, nz = 0) => ({ id: ids++, x, y, z, nx, ny, nz, rim: 0, asked: 0, answer: 0 });
function normal(f, v) {
  const e = 0.0015,
    a = f(v.x + e, v.y - e, v.z - e),
    b = f(v.x - e, v.y - e, v.z + e),
    c = f(v.x - e, v.y + e, v.z - e),
    d = f(v.x + e, v.y + e, v.z + e);
  const x = a - b - c + d,
    y = -a - b + c + d,
    z = -a + b - c + d,
    l = Math.hypot(x, y, z) || 1;
  v.nx = x / l;
  v.ny = y / l;
  v.nz = z / l;
  return l / (4 * e);
}
// From inside the body along a ray to its skin.
function skin(f, o, d) {
  let lo = 0,
    hi = 1;
  while (f(o[0] + d[0] * hi, o[1] + d[1] * hi, d[2] * hi) < 0 && hi < 6) {
    lo = hi;
    hi *= 1.12;
  }
  for (let i = 0; i < 26; i++) {
    const s = (lo + hi) / 2;
    if (f(o[0] + d[0] * s, o[1] + d[1] * s, d[2] * s) < 0) lo = s;
    else hi = s;
  }
  const v = vertex(o[0] + d[0] * hi, o[1] + d[1] * hi, d[2] * hi);
  normal(f, v);
  return v;
}
// Half a body, z >= 0. `ring(x)` is a rough cage section from sill to centre
// line, `xs` the stations along the car, `cap` how many rows close each end.
export function sheet(f, { xs, ring, cap, core, height = 0.52 }) {
  const at = (x, [y, z]) => {
    const o = [Math.max(-core, Math.min(core, x)), height, 0];
    return skin(f, o, [x - o[0], y - o[1], z]);
  };
  const tris = [],
    quad = (a, b, c, d) => tris.push([a, b, c], [a, c, d]);
  const rows = xs.map((x) => ring(x).map((p) => at(x, p)));
  const n = rows[0].length;
  for (let i = 1; i < rows.length; i++)
    for (let j = 1; j < n; j++) quad(rows[i - 1][j - 1], rows[i][j - 1], rows[i][j], rows[i - 1][j]);
  // Each end is a grid of its own that shares its border with the last station.
  for (const end of [0, rows.length - 1]) {
    const x = xs[end],
      edge = ring(x),
      up = n - cap - 1;
    let prev = rows[end].slice(0, up + 1);
    for (let k = 1; k <= cap; k++) {
      const s = 1 - k / cap,
        col = [];
      for (let j = 0; j <= up; j++)
        col.push(j === up ? rows[end][up + k] : at(x, [edge[j][0] + (edge[up + k][0] - edge[up][0]) * (j / up) ** 3, edge[j][1] * s]));
      for (let j = 1; j <= up; j++)
        end ? quad(prev[j - 1], col[j - 1], col[j], prev[j]) : quad(col[j - 1], prev[j - 1], prev[j], col[j]);
      prev = col;
    }
  }
  return tris;
}

const pair = (a, b) => (a.id < b.id ? a.id * 67108864 + b.id : b.id * 67108864 + a.id);
function between(a, b, t, f) {
  if (a.id > b.id) {
    [a, b] = [b, a];
    t = 1 - t;
  }
  const m = (k) => a[k] + (b[k] - a[k]) * t,
    v = vertex(m("x"), m("y"), m("z"), m("nx"), m("ny"), m("nz"));
  if (f) {
    const g = normal(f, v),
      d = f(v.x, v.y, v.z) / g;
    if (Math.abs(d) < 0.02) {
      v.x -= v.nx * d;
      v.y -= v.ny * d;
      v.z -= v.nz * d;
    }
  } else {
    const l = Math.hypot(v.nx, v.ny, v.nz) || 1;
    v.nx /= l;
    v.ny /= l;
    v.nz /= l;
  }
  return v;
}
// One value per vertex, kept on the vertex itself until the next question.
let question = 0;
const measured = (s) => {
  const mine = ++question;
  return (v) => {
    if (v.asked !== mine) {
      v.asked = mine;
      v.answer = s(v.x, v.y, v.z);
    }
    return v.answer;
  };
};
// Halve the edges that miss the curve by more than `tol`. The test only looks
// at an edge's own ends, so neighbours always agree and the sheet never tears.
export function refine(tris, s, f, tol = 0.0012, least = 0.014) {
  const at = measured(s),
    span = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  for (let pass = 0; pass < 6; pass++) {
    const mids = new Map();
    const middle = (a, b) => {
      const key = pair(a, b);
      if (mids.has(key)) return mids.get(key);
      const l = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
        p = at(a),
        q = at(b);
      let v = null;
      if (l > least && Math.min(Math.abs(p), Math.abs(q)) < l * 1.2) {
        const m = s((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        if (Math.abs(m - (p + q) / 2) > tol && Math.min(Math.abs(p), Math.abs(q), Math.abs(m)) < l * 0.6) v = between(a, b, 0.5, f);
      }
      mids.set(key, v);
      return v;
    };
    const out = [];
    let count = 0;
    for (const t of tris) {
      const [a, b, c] = t;
      // Nowhere near the curve: none of its edges can need a cut.
      if (Math.min(Math.abs(at(a)), Math.abs(at(b)), Math.abs(at(c))) ** 2 > 1.5 * Math.max(span(a, b), span(b, c), span(c, a))) {
        out.push(t);
        continue;
      }
      const p = middle(a, b),
        q = middle(b, c),
        r = middle(c, a);
      if (!p && !q && !r) out.push([a, b, c]);
      else {
        count++;
        if (p && q && r) out.push([a, p, r], [p, b, q], [r, q, c], [p, q, r]);
        else if (p && q) out.push([p, b, q], [a, p, q], [a, q, c]);
        else if (q && r) out.push([q, c, r], [b, q, r], [b, r, a]);
        else if (r && p) out.push([r, a, p], [c, r, p], [c, p, b]);
        else if (p) out.push([a, p, c], [p, b, c]);
        else if (q) out.push([b, q, a], [q, c, a]);
        else out.push([c, r, b], [r, a, b]);
      }
    }
    tris = out;
    if (!count) break;
  }
  return tris;
}
// Part a sheet along s = level: [inside, outside]. Crossings are found on the
// true curve and remembered per edge.
let cuts = 0;
export function part(tris, s, level = 0) {
  const at = measured(s),
    cross = new Map(),
    inside = [],
    outside = [],
    mark = ++cuts;
  const meet = (a, b) => {
    const key = pair(a, b);
    let v = cross.get(key);
    if (v) return v;
    let lo = 0,
      hi = 1;
    const low = at(a) < level;
    for (let i = 0; i < 12; i++) {
      const t = (lo + hi) / 2;
      if (s(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t) < level === low) lo = t;
      else hi = t;
    }
    v = between(a, b, (lo + hi) / 2);
    v.rim = mark;
    cross.set(key, v);
    return v;
  };
  for (const t of tris) {
    const side = t.map((v) => at(v) < level);
    if (side[0] === side[1] && side[1] === side[2]) {
      (side[0] ? inside : outside).push(t);
      continue;
    }
    // One corner stands alone on its side of the line.
    const k = side[0] === side[1] ? 2 : side[1] === side[2] ? 0 : 1,
      a = t[k],
      b = t[(k + 1) % 3],
      c = t[(k + 2) % 3],
      p = meet(a, b),
      q = meet(c, a);
    (side[k] ? inside : outside).push([a, p, q]);
    (side[k] ? outside : inside).push([p, b, c], [p, c, q]);
  }
  inside.mark = outside.mark = mark;
  return [inside, outside];
}
// Edges used once: the rim left behind by a cut.
function rim(tris, mark) {
  const seen = new Map();
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      const a = t[k],
        b = t[(k + 1) % 3];
      if (mark ? a.rim !== mark || b.rim !== mark : !a.rim || !b.rim) continue;
      const key = pair(a, b);
      seen.has(key) ? seen.set(key, null) : seen.set(key, [a, b, t[(k + 2) % 3]]);
    }
  return [...seen.values()].filter(Boolean);
}
// Fold the metal inwards along a rim, with a hair of radius that catches light.
export function fold(tris, depth, { mark, radius = 0.0014 } = {}) {
  const edges = rim(tris, mark),
    out = new Map(),
    walls = [];
  for (const [a, b, c] of edges) {
    const ex = b.x - a.x,
      ey = b.y - a.y,
      ez = b.z - a.z;
    let x = ey * a.nz - ez * a.ny,
      y = ez * a.nx - ex * a.nz,
      z = ex * a.ny - ey * a.nx;
    const l = Math.hypot(x, y, z) || 1,
      w = (x * (c.x - a.x) + y * (c.y - a.y) + z * (c.z - a.z) > 0 ? -1 : 1) / l;
    for (const v of [a, b]) {
      if (!out.has(v)) out.set(v, [0, 0, 0]);
      const o = out.get(v);
      o[0] += x * w;
      o[1] += y * w;
      o[2] += z * w;
    }
  }
  const rows = new Map();
  for (const [v, [x, y, z]] of out) {
    const l = Math.hypot(x, y, z) || 1,
      ox = x / l,
      oy = y / l,
      oz = z / l,
      k = Math.SQRT1_2;
    const r = radius,
      soft = vertex(v.x - v.nx * r + ox * r * 0.4, v.y - v.ny * r + oy * r * 0.4, v.z - v.nz * r + oz * r * 0.4, (v.nx + ox) * k, (v.ny + oy) * k, (v.nz + oz) * k),
      deep = vertex(v.x - v.nx * depth, v.y - v.ny * depth, v.z - v.nz * depth, ox, oy, oz);
    rows.set(v, [soft, deep]);
  }
  for (const [a, b] of edges) {
    const [p, q] = rows.get(a),
      [r, s] = rows.get(b);
    if (radius) walls.push([a, p, r], [a, r, b]);
    walls.push([p, q, s], [p, s, r]);
  }
  return walls;
}
// The same sheet, moved along its normals and optionally turned inside out.
export function shift(tris, d, flip = false, squash) {
  const to = new Map(),
    k = flip ? -1 : 1;
  const move = (v) => {
    let w = to.get(v);
    if (!w) {
      w = vertex(v.x + v.nx * d, v.y + v.ny * d, v.z + v.nz * d, v.nx * k, v.ny * k, v.nz * k);
      w.rim = v.rim;
      squash?.(w);
      to.set(v, w);
    }
    return w;
  };
  const out = tris.map(([a, b, c]) => (flip ? [move(a), move(c), move(b)] : [move(a), move(b), move(c)]));
  out.mark = tris.mark;
  return out;
}
export const mirrored = (tris) => {
  const to = new Map();
  const over = (v) => {
    let w = to.get(v);
    if (!w) to.set(v, (w = { ...v, id: ids++, z: -v.z, nz: -v.nz }));
    return w;
  };
  return tris.map(([a, b, c]) => [over(a), over(c), over(b)]);
};
// Any three geometry as loose triangles, so it can join a sheet's batch.
export function loose(g, matrix) {
  const { position: p, normal: n } = g.attributes,
    q = new THREE.Vector3(),
    m = new THREE.Vector3(),
    turn = matrix && new THREE.Matrix3().getNormalMatrix(matrix),
    list = [];
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    m.fromBufferAttribute(n, i);
    if (matrix) {
      q.applyMatrix4(matrix);
      m.applyMatrix3(turn).normalize();
    }
    list.push(vertex(q.x, q.y, q.z, m.x, m.y, m.z));
  }
  const out = [],
    ix = g.index,
    count = ix ? ix.count : p.count,
    at = (i) => list[ix ? ix.getX(i) : i],
    turned = matrix && matrix.determinant() < 0;
  for (let i = 0; i < count; i += 3) out.push(turned ? [at(i), at(i + 2), at(i + 1)] : [at(i), at(i + 1), at(i + 2)]);
  return out;
}

// Drop the vertices a sheet can do without. One goes when the triangles that
// close over it pass within `tol` metres and turn the normal by less than
// `bend`, so flat doors get coarse and tight corners stay fine. A cut edge may
// only slide along itself.
export function thin(tris, { tol = 0.0005, bend = 0.02, reach = 0.24 } = {}) {
  const round = new Map(),
    faces = new Set();
  for (const t of tris) {
    faces.add(t);
    for (const v of t) round.has(v) ? round.get(v).add(t) : round.set(v, new Set([t]));
  }
  const least = Math.cos(Math.sqrt(2 * bend) * 0.75);
  const has = (t, v) => t[0] === v || t[1] === v || t[2] === v;
  // How far off would the surface be at v if its corner of the net went to u?
  const cost = (v, u, open) => {
    let worst = open ? 0 : Infinity;
    for (const t of round.get(v)) {
      if (has(t, u)) continue;
      const [a, b, c] = t.map((w) => (w === v ? u : w));
      const ux = b.x - a.x,
        uy = b.y - a.y,
        uz = b.z - a.z,
        vx = c.x - a.x,
        vy = c.y - a.y,
        vz = c.z - a.z;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = Math.hypot(nx, ny, nz);
      const edge = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z));
      if (l < edge * edge * 0.035 || edge > reach) return Infinity;
      for (const w of [a, b, c]) if ((nx * w.nx + ny * w.ny + nz * w.nz) / l < least) return Infinity;
      const wx = v.x - a.x,
        wy = v.y - a.y,
        wz = v.z - a.z,
        off = Math.abs(nx * wx + ny * wy + nz * wz) / l,
        q = (nx * (wy * vz - wz * vy) + ny * (wz * vx - wx * vz) + nz * (wx * vy - wy * vx)) / (l * l),
        r = (nx * (uy * wz - uz * wy) + ny * (uz * wx - ux * wz) + nz * (ux * wy - uy * wx)) / (l * l);
      if (open) worst = Math.max(worst, off);
      else if (q >= -0.001 && r >= -0.001 && q + r <= 1.001) {
        const p = 1 - q - r,
          m = Math.hypot(a.nx * p + b.nx * q + c.nx * r, a.ny * p + b.ny * q + c.ny * r, a.nz * p + b.nz * q + c.nz * r);
        const turn = 1 - (v.nx * (a.nx * p + b.nx * q + c.nx * r) + v.ny * (a.ny * p + b.ny * q + c.ny * r) + v.nz * (a.nz * p + b.nz * q + c.nz * r)) / m;
        if (turn > (bend * bend) / 2) return Infinity;
        worst = off;
      }
    }
    return worst;
  };
  // Later passes only return to corners whose surroundings have changed.
  let queue = new Set(round.keys());
  for (let pass = 0; pass < 5; pass++) {
    const again = new Set();
    let count = 0;
    for (const v of queue) {
      const own = round.get(v);
      if (!own.size) continue;
      const uses = new Map();
      for (const t of own) for (const w of t) if (w !== v) uses.set(w, (uses.get(w) || 0) + 1);
      const border = [...uses].filter(([, n]) => n === 1).map(([w]) => w);
      let best = null,
        least = tol;
      if (!border.length)
        for (const u of uses.keys()) {
          const c = cost(v, u, false);
          if (c < least) [best, least] = [u, c];
        }
      else if (border.length === 2 && border.every((w) => w.rim === v.rim)) {
        const [p, q] = border,
          x = q.x - p.x,
          y = q.y - p.y,
          z = q.z - p.z,
          t = ((v.x - p.x) * x + (v.y - p.y) * y + (v.z - p.z) * z) / (x * x + y * y + z * z);
        if (t > 0 && t < 1 && Math.hypot(p.x + x * t - v.x, p.y + y * t - v.y, p.z + z * t - v.z) < tol)
          for (const u of border) {
            const c = cost(v, u, true) * 0.5;
            if (c < least) [best, least] = [u, c];
          }
      }
      if (!best) continue;
      count++;
      for (const t of own) {
        faces.delete(t);
        for (const w of t)
          if (w !== v) {
            round.get(w).delete(t);
            again.add(w);
          }
        if (has(t, best)) continue;
        const s = t.map((w) => (w === v ? best : w));
        faces.add(s);
        for (const w of s) round.get(w).add(s);
      }
      own.clear();
    }
    if (count < 12) break;
    queue = again;
  }
  const out = [...faces];
  out.mark = tris.mark;
  return out;
}
