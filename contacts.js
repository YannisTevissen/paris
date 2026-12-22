// Planar contacts in metres. A contact shape is one of these, seen from above:
//   disc     { x, z, radius }
//   capsule  segment(o, ax, az, bx, bz, radius)
//   box      { x, z, w, d }, turned about y like a mesh when it has a `yaw`
//   polygon  polygon(o, [[x, z], ...]), convex
// w and d always bound the shape: that is all the broad phases look at.
// Normals point from the obstacle towards the moving body, `depth` is overlap.

// The chair and its rider from above, in four slabs: tyres and footplate, seat
// and knees, elbows and hands, shoulders and head. +z is forward. Each slab is
// a convex outline drawn just inside the real one, then swelled by its radius.
const mirrored = (half) => [...half, ...half.map(([x, z]) => [-x, z]).reverse()];
const band = (low, high, radius, half) => {
  const pts = mirrored(half).map(([x, z]) => [x - Math.sign(x) * radius, z - Math.sign(z) * radius]);
  return { low, high, radius, pts, reach: Math.max(...pts.map((p) => Math.hypot(...p))) + radius };
};
export const BODY = [
  band(0.1, 0.35, 0.03, [[0.18, -0.49], [0.31, -0.46], [0.408, 0], [0.408, 0.41], [0.195, 0.705]]),
  band(0.35, 0.8, 0.05, [[0.16, -0.41], [0.3, -0.25], [0.31, 0.3], [0.18, 0.5]]),
  band(0.8, 1.1, 0.06, [[0.18, -0.32], [0.35, -0.1], [0.35, 0.1], [0.29, 0.32]]),
  band(1.1, 1.5, 0.06, [[0.14, -0.31], [0.255, -0.1], [0.255, 0.04], [0.09, 0.12]]),
];
export const halfTrack = 0.408;
const REACH = Math.max(...BODY.map((b) => b.reach));

const orient = (o) => {
  const c = Math.cos(o.yaw),
    s = Math.sin(o.yaw),
    a = o.w / 2,
    b = o.d / 2;
  return polygon(o, [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, z]) => [o.x + c * x + s * z, o.z - s * x + c * z]));
};
export function polygon(o, pts) {
  let area = 0,
    left = Infinity,
    right = -Infinity,
    back = Infinity,
    front = -Infinity;
  pts.forEach(([x, z], i) => {
    const [u, v] = pts[(i + 1) % pts.length];
    area += x * v - u * z;
    left = Math.min(left, x);
    right = Math.max(right, x);
    back = Math.min(back, z);
    front = Math.max(front, z);
  });
  o.pts = area > 0 ? pts : [...pts].reverse();
  o.x = (left + right) / 2;
  o.z = (back + front) / 2;
  o.w = right - left;
  o.d = front - back;
  return o;
}

// Every shape is a point, a line or a convex outline with a radius round it.
const other = { pts: [[0, 0], [0, 0], [0, 0], [0, 0]], n: 0, radius: 0 };
const box = other.pts;
const set = (i, x, z) => ((box[i][0] = x), (box[i][1] = z));
function core(o) {
  if (o.yaw && !o.pts && !o.radius) orient(o);
  other.pts = o.pts ?? box;
  other.n = other.pts.length;
  other.radius = o.radius ?? 0;
  if (o.pts) return other;
  if (o.ax !== undefined) {
    other.n = 2;
    set(0, o.ax, o.az);
    set(1, o.bx, o.bz);
  } else if (o.radius) {
    other.n = 1;
    set(0, o.x, o.z);
  } else {
    set(0, o.x - o.w / 2, o.z - o.d / 2);
    set(1, o.x + o.w / 2, o.z - o.d / 2);
    set(2, o.x + o.w / 2, o.z + o.d / 2);
    set(3, o.x - o.w / 2, o.z + o.d / 2);
  }
  return other;
}

export function contactAt(x, z, r, o) {
  if (o.yaw && !o.pts && !o.radius) orient(o);
  const reach = r + (o.pts ? o.radius ?? 0 : 0);
  if (Math.abs(x - o.x) >= o.w / 2 + reach || Math.abs(z - o.z) >= o.d / 2 + reach) return;
  const { pts, n, radius } = core(o),
    far = r + radius;
  let near = Infinity,
    nx = 1,
    nz = 0,
    face = -Infinity,
    fx = 1,
    fz = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      px = x - a[0],
      pz = z - a[1],
      L = ex * ex + ez * ez;
    const t = L ? Math.max(0, Math.min(1, (px * ex + pz * ez) / L)) : 0,
      dx = px - ex * t,
      dz = pz - ez * t,
      d = Math.hypot(dx, dz);
    if (d < near) {
      near = d;
      if (d > 1e-9) {
        nx = dx / d;
        nz = dz / d;
      } else if (L) {
        nx = ez / Math.sqrt(L);
        nz = -ex / Math.sqrt(L);
      }
    }
    if (n < 3 || !L) continue;
    const k = 1 / Math.sqrt(L),
      out = (px * ez - pz * ex) * k;
    if (out > face) {
      face = out;
      fx = ez * k;
      fz = -ex * k;
    }
  }
  if (n > 2 && face <= 0) return { nx: fx, nz: fz, depth: far - face };
  if (near < far) return { nx, nz, depth: far - near };
}

// ---- The chair ----

// Its slabs as they stand in the world, relative to the chair's origin. A
// leaning or tumbling chair casts a different outline than an upright one.
const slabs = BODY.map((b) => ({ pts: b.pts.map(() => [0, 0]), n: b.pts.length, radius: b.radius, low: 0, high: 0 }));
function stand(s, fx, fz) {
  const m = s.ax,
    up = m ? m[4] : 1;
  BODY.forEach((b, i) => {
    const slab = slabs[i];
    if (up > 0.5) {
      const lean = ((b.low + b.high) / 2) * (up < 0.999),
        ox = lean && m[3] * lean,
        oz = lean && m[5] * lean;
      slab.n = b.pts.length;
      slab.pts.length = slab.n;
      b.pts.forEach(([x, z], k) => {
        const p = (slab.pts[k] ??= [0, 0]);
        p[0] = x * fz + z * fx + ox;
        p[1] = z * fz - x * fx + oz;
      });
      slab.low = s.y + b.low * up;
      slab.high = s.y + b.high * up;
      return;
    }
    const all = [];
    slab.low = Infinity;
    slab.high = -Infinity;
    for (const [x, z] of b.pts)
      for (const y of [b.low, b.high]) {
        all.push([m[0] * x + m[3] * y + m[6] * z, m[2] * x + m[5] * y + m[8] * z]);
        const h = s.y + m[1] * x + m[4] * y + m[7] * z;
        slab.low = Math.min(slab.low, h);
        slab.high = Math.max(slab.high, h);
      }
    slab.pts = hull(all);
    slab.n = slab.pts.length;
  });
}
function hull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...side(points), ...side(points.reverse())];
}

// Overlap of two convex outlines, the first one shifted by (x, z).
const found = { nx: 0, nz: 0, depth: 0 };
function overlap(A, x, z, B) {
  const far = A.radius + B.radius;
  let sep = -Infinity,
    nx = 0,
    nz = 0;
  // Faces of either outline: the best separating line, or the way out.
  for (let i = 0; i < A.n; i++) {
    const a = A.pts[i],
      b = A.pts[(i + 1) % A.n],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      k = 1 / Math.hypot(ex, ez);
    let low = Infinity;
    for (let j = 0; j < B.n; j++) low = Math.min(low, ((B.pts[j][0] - a[0] - x) * ez - (B.pts[j][1] - a[1] - z) * ex) * k);
    if (low > far) return;
    if (low > sep) (sep = low), (nx = -ez * k), (nz = ex * k);
  }
  for (let i = 0; i < (B.n > 1 ? B.n : 0); i++) {
    const a = B.pts[i],
      b = B.pts[(i + 1) % B.n],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      L = Math.hypot(ex, ez);
    if (L < 1e-6) continue;
    let low = Infinity;
    for (let j = 0; j < A.n; j++) low = Math.min(low, ((A.pts[j][0] + x - a[0]) * ez - (A.pts[j][1] + z - a[1]) * ex) / L);
    if (low > far) return;
    if (low > sep) (sep = low), (nx = ez / L), (nz = -ex / L);
  }
  if (sep > 0) {
    // Apart but within reach of their radii: measure corner to edge.
    let near = far;
    sep = Infinity;
    const corner = (px, pz, a, b, ox, oz, sign) => {
      const ex = b[0] - a[0],
        ez = b[1] - a[1],
        qx = px - a[0] - ox,
        qz = pz - a[1] - oz,
        t = Math.max(0, Math.min(1, (qx * ex + qz * ez) / (ex * ex + ez * ez || 1))),
        dx = qx - ex * t,
        dz = qz - ez * t,
        d = Math.hypot(dx, dz);
      if (d < near) {
        near = sep = d;
        if (d < 1e-6) return;
        nx = (sign * dx) / d;
        nz = (sign * dz) / d;
      }
    };
    for (let i = 0; i < A.n; i++) for (let j = 0; j < B.n; j++) corner(B.pts[j][0], B.pts[j][1], A.pts[i], A.pts[(i + 1) % A.n], x, z, -1);
    for (let i = 0; i < B.n; i++) for (let j = 0; j < A.n; j++) corner(A.pts[j][0] + x, A.pts[j][1] + z, B.pts[i], B.pts[(i + 1) % B.n], 0, 0, 1);
    if (sep === Infinity) return;
  }
  found.nx = nx;
  found.nz = nz;
  found.depth = far - sep;
  return found;
}

// Where along the shared tangent two outlines lean on each other. A flush
// face counts along its whole length, so square hits do not turn the chair.
const FLUSH = 0.02;
const span = [0, 0];
function touchSpan({ pts, n }, x, z, nx, nz) {
  let low = Infinity;
  for (let i = 0; i < n; i++) low = Math.min(low, pts[i][0] * nx + pts[i][1] * nz);
  span[0] = Infinity;
  span[1] = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n],
      u = a[0] * nx + a[1] * nz - low,
      v = b[0] * nx + b[1] * nz - low;
    if (u > FLUSH) continue;
    const ta = (a[0] + x) * nz - (a[1] + z) * nx,
      tb = (b[0] + x) * nz - (b[1] + z) * nx;
    for (const q of [b, pts[(i + n - 1) % n]]) {
      const w = q === b ? v : q[0] * nx + q[1] * nz - low,
        tq = q === b ? tb : (q[0] + x) * nz - (q[1] + z) * nx,
        t = w > FLUSH ? ta + ((tq - ta) * (FLUSH - u)) / (w - u) : ta;
      span[0] = Math.min(span[0], t, ta);
      span[1] = Math.max(span[1], t, ta);
    }
  }
  return low + x * nx + z * nz;
}

// Deepest contact between the chair and an obstacle, with the point where
// they touch relative to the chair. `top` overrides the obstacle's height.
export function chairContact(s, o, fx, fz, top = o.h ?? 35) {
  if (o.yaw && !o.pts && !o.radius) orient(o);
  if (Math.abs(s.x - o.x) > o.w / 2 + REACH + 0.6 || Math.abs(s.z - o.z) > o.d / 2 + REACH + 0.6) return;
  const bottom = o.minY ?? (o.loose ? top - 2 * o.radius : -35),
    B = core(o);
  stand(s, fx, fz);
  let best, slab;
  for (const A of slabs) {
    if (A.low >= top || A.high <= bottom) continue;
    const c = overlap(A, s.x, s.z, B);
    if (c && (!best || c.depth > best.depth)) {
      best = { ...c, x: 0, z: 0 };
      slab = A;
    }
  }
  if (!best) return;
  const { nx, nz } = best,
    face = touchSpan(slab, 0, 0, nx, nz) - slab.radius,
    from = span[0],
    to = span[1];
  touchSpan(B, -s.x, -s.z, -nx, -nz);
  // The second span is measured along the opposite tangent.
  const t = (Math.max(from, -span[1]) + Math.min(to, -span[0])) / 2,
    along = Math.max(from, Math.min(to, t));
  best.x = nx * face + nz * along;
  best.z = nz * face - nx * along;
  return best;
}

// Constraint projection for horizontal bodies (fallen pedestrians, bikes,
// bins). Check more than the pivot so the upper end cannot swing into a wall.
export function projectBody(p, r, tx, tz, obstacles) {
  let hit = false;
  for (const o of obstacles) {
    if (
      o.soft ||
      o === p.ob ||
      o.h < (p.floor ?? 0) + 0.1 ||
      o.minY > (p.floor ?? 0) + 1.8 ||
      Math.abs(o.x - p.x) > o.w * 0.5 + r + Math.abs(tx) ||
      Math.abs(o.z - p.z) > o.d * 0.5 + r + Math.abs(tz)
    )
      continue;
    const count = Math.ceil(Math.hypot(tx, tz) / r);
    let best;
    for (let i = 0; i <= count; i++) {
      const t = count ? i / count : 0;
      const c = contactAt(p.x + tx * t, p.z + tz * t, r, o);
      if (c && (!best || c.depth > best.depth)) best = c;
    }
    if (!best) continue;
    const { nx, nz, depth } = best;
    p.x += nx * (depth + 0.0001);
    p.z += nz * (depth + 0.0001);
    if (p.vx !== undefined) {
      const vn = (p.vx - (o.vx || 0)) * nx + (p.vz - (o.vz || 0)) * nz;
      if (vn < 0) {
        p.vx -= 1.17 * vn * nx;
        p.vz -= 1.17 * vn * nz;
      }
    }
    hit = true;
  }
  return hit;
}

// Both endpoints are world positions. Keep the broad phase in sync when a
// person falls, or when a car steers through a curve.
export function segment(o, ax, az, bx, bz, radius) {
  Object.assign(o, {
    ax,
    az,
    bx,
    bz,
    radius,
    x: (ax + bx) / 2,
    z: (az + bz) / 2,
    w: Math.abs(ax - bx) + 2 * radius,
    d: Math.abs(az - bz) + 2 * radius,
  });
  return o;
}

// How far a camera can travel from `start` along `delta` before it comes
// within `margin` of an obstacle: 1 is all the way.
export function segmentClearance(o, start, delta, margin = 0.18) {
  const { pts, n, radius } = core(o),
    r = radius + margin;
  let enter = 0,
    leave = 1;
  // Keep the part of the path where p + v t is not positive.
  const cut = (p, v) => {
    if (Math.abs(v) < 1e-9) return p <= 0;
    if (v > 0) leave = Math.min(leave, -p / v);
    else enter = Math.max(enter, -p / v);
    return enter <= leave;
  };
  if (!cut(start[1] - (o.h ?? 35) - margin / 2, delta[1]) || !cut((o.minY ?? -35) - start[1], -delta[1])) return 1;
  const flat = Math.hypot(delta[0], delta[2]);
  if (n === 1) {
    const x = start[0] - pts[0][0],
      z = start[2] - pts[0][1],
      b = (x * delta[0] + z * delta[2]) / (flat || 1),
      root = r * r - x * x - z * z + b * b;
    if (root <= 0) return 1;
    enter = Math.max(enter, (-b - Math.sqrt(root)) / (flat || 1));
    leave = Math.min(leave, (-b + Math.sqrt(root)) / (flat || 1));
    return enter > 0 && enter <= leave ? enter : 1;
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / L,
      nz = (a[0] - b[0]) / L;
    if (!cut((start[0] - a[0]) * nx + (start[2] - a[1]) * nz - r, delta[0] * nx + delta[2] * nz)) return 1;
    // A line also ends at its two tips.
    if (n === 2 && !cut((start[0] - a[0]) * nz - (start[2] - a[1]) * nx - r, delta[0] * nz - delta[2] * nx)) return 1;
  }
  return enter > 0 ? enter : 1;
}

// Broad phase for the fixed 120 Hz step. Moving actors and traffic stay live
// in each queried cell. Only permanent obstacles are spatially partitioned.
export function nearbyObstacles(obstacles) {
  const cell = (x) => Math.floor(x / 12);
  const key = (a, b) => a * 65536 + b;
  const fixed = new Map(),
    moving = obstacles.filter((o) => o.actor || o.loose || o.vx !== undefined);
  const dynamic = new Set(moving);
  for (const o of obstacles) {
    if (dynamic.has(o)) continue;
    if (o.yaw && !o.pts && !o.radius) orient(o);
    for (let a = cell(o.x - o.w / 2 - 3); a <= cell(o.x + o.w / 2 + 3); a++)
      for (let b = cell(o.z - o.d / 2 - 3); b <= cell(o.z + o.d / 2 + 3); b++) {
        const k = key(a, b);
        if (!fixed.has(k)) fixed.set(k, []);
        fixed.get(k).push(o);
      }
  }
  let last, active;
  return (x, z) => {
    const k = key(cell(x), cell(z));
    if (k !== last) {
      active = (fixed.get(k) ?? []).concat(moving);
      last = k;
    }
    return active;
  };
}
