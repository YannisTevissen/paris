import * as THREE from "./vendor/three.module.js";
import { grade } from "./terrain.js";

// Clip sidewalk polygons and long kerbs on the same lattice as the road.
// Splitting at grid planes rather than by edge length handles thin triangles
// from the street outlines without a dense mesh down their entire length.
export function drape(g) {
  const { position: p, normal: n, uv } = g.attributes;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  if (min.x >= -72 && max.x <= 72 && min.z >= -50 && max.z <= 12) return g;
  if (max.x - min.x < 1.6 && max.z - min.z < 1.6) {
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + grade(p.getX(i), p.getZ(i)));
    g.boundingBox = null;
    return g;
  }
  const pos = [],
    norm = [],
    tex = [],
    idx = [];
  function append(poly) {
    const first = pos.length / 3;
    for (const [x, y, z, u, v, a, b, c] of poly) {
      pos.push(x, y + grade(x, z), z);
      tex.push(u, v);
      const nx = a - (b * (grade(x + 0.8, z) - grade(x - 0.8, z))) / 1.6;
      const nz = c - (b * (grade(x, z + 0.8) - grade(x, z - 0.8))) / 1.6;
      const k = 1 / (Math.sqrt(nx * nx + b * b + nz * nz) || 1);
      norm.push(nx * k, b * k, nz * k);
    }
    for (let i = 2; i < poly.length; i++) idx.push(first, first + i - 1, first + i);
  }
  function split(poly, axis) {
    let lo = Infinity,
      hi = -Infinity;
    for (const v of poly) {
      const f = axis === 1 ? v[0] + v[2] : v[axis];
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
    }
    const cut = Math.round((lo + hi) / 4) * 2;
    if (lo + 1e-5 >= cut || hi - 1e-5 <= cut) {
      if (axis === 1) append(poly);
      else split(poly, axis === 0 ? 2 : 1);
      return;
    }
    const left = [],
      right = [];
    let a = poly.at(-1),
      d = (axis === 1 ? a[0] + a[2] : a[axis]) - cut;
    for (const b of poly) {
      const e = (axis === 1 ? b[0] + b[2] : b[axis]) - cut;
      if (d * e < 0) {
        const t = d / (d - e),
          q = a.map((val, i) => val + t * (b[i] - val));
        left.push(q);
        right.push(q);
      }
      if (e <= 0) left.push(b);
      if (e >= 0) right.push(b);
      a = b;
      d = e;
    }
    split(left, axis);
    split(right, axis);
  }
  function point(i) {
    const j = g.index ? g.index.getX(i) : i;
    return [p.getX(j), p.getY(j), p.getZ(j), uv.getX(j), uv.getY(j), n.getX(j), n.getY(j), n.getZ(j)];
  }
  for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
    const a = point(i);
    if (a[6] < -0.99 && max.y - min.y > 0.05) continue;
    split([a, point(i + 1), point(i + 2)], 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
  geo.setIndex(idx);
  g.dispose();
  return geo;
}
