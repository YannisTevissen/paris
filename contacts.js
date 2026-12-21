// Planar contacts in metres. The normal points from the obstacle towards
// the moving disc. A negative signed distance means the centre is inside.
export const halfTrack = 0.405;
export const axles = [0, 0.28, -0.19];
export function contactAt(x, z, r, o) {
  let dx = x - o.x,
    dz = z - o.z;
  if (o.radius) {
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
      o.h < 0.2 ||
      o.minY > 1.8 ||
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
