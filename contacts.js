// Planar contacts in metres. The normal points from the obstacle towards
// the moving disc. A negative signed distance means the centre is inside.
export const halfTrack = 0.405;
export const axles = [0, 0.28, -0.19];
export function contactAt(x, z, r, o) {
  let dx = x - o.x,
    dz = z - o.z;
  if (o.radius) {
    if (o.ax !== undefined) {
      const vx = o.bx - o.ax,
        vz = o.bz - o.az;
      const t = Math.max(0, Math.min(1, ((x - o.ax) * vx + (z - o.az) * vz) / (vx * vx + vz * vz || 1)));
      dx = x - o.ax - vx * t;
      dz = z - o.az - vz * t;
    }
    const reach = r + o.radius;
    if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) return;
    const d = Math.hypot(dx, dz);
    if (d < reach) return { nx: d ? dx / d : 1, nz: d ? dz / d : 0, depth: reach - d };
    return;
  }
  const hw = o.w * 0.5,
    hd = o.d * 0.5;
  if (Math.abs(dx) >= hw + r || Math.abs(dz) >= hd + r) return;
  const px = Math.abs(dx) - hw,
    pz = Math.abs(dz) - hd;
  if (px <= 0 && pz <= 0)
    return px > pz
      ? { nx: Math.sign(dx) || 1, nz: 0, depth: r - px }
      : { nx: 0, nz: Math.sign(dz) || 1, depth: r - pz };
  dx = Math.sign(dx) * Math.max(0, px);
  dz = Math.sign(dz) * Math.max(0, pz);
  const d = Math.hypot(dx, dz);
  if (d < r) return { nx: dx / d, nz: dz / d, depth: r - d };
}

export function chairContact(s, o, fx, fz) {
  let best;
  for (const arm of axles) {
    const hit = contactAt(s.x + fx * arm, s.z + fz * arm, halfTrack, o);
    if (hit && (!best || hit.depth > best.depth)) best = { ...hit, arm };
  }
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

export function segmentClearance(o, start, delta) {
  const dx = o.bx - o.ax,
    dz = o.bz - o.az,
    L = Math.hypot(dx, dz) || 1;
  const a = dx / L,
    b = dz / L,
    x = start[0] - o.x,
    z = start[2] - o.z,
    r = o.radius + 0.18;
  let t = 0,
    end = 1;
  for (const [p, v, low, high] of [
    [a * x + b * z, a * delta[0] + b * delta[2], -L / 2 - r, L / 2 + r],
    [-b * x + a * z, -b * delta[0] + a * delta[2], -r, r],
    [start[1], delta[1], o.minY ?? -30, o.h],
  ]) {
    if (Math.abs(v) < 1e-8) {
      if (p < low || p > high) return 1;
      continue;
    }
    let l = (low - p) / v,
      h = (high - p) / v;
    if (v < 0) [l, h] = [h, l];
    t = Math.max(t, l);
    end = Math.min(end, h);
    if (t > end) return 1;
  }
  return t > 0 ? t : 1;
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
