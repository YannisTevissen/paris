import * as THREE from "./vendor/three.module.js";
import { RoundedBoxGeometry } from "./vendor/render-addons.js";
import { mergeGeometries } from "./vendor/jsm/utils/BufferGeometryUtils.js";
import { uvOf } from "./looseprint.js";

// Shapes for the loose things. Every part carries its own colour, sheen and
// wear on its vertices, so one material draws them all in one call.
const V = (p) => (p.isVector3 ? p : new THREE.Vector3(...p));
const colour = new THREE.Color();
const FULL = [0, 0, 1, 1];

export class Kit {
  // fine: the copy seen up close. Otherwise the one for across the street.
  constructor(fine) {
    this.fine = fine;
    this.parts = [];
  }
  // look: c colour, rough, metal, tint (takes the copy's own colour), print
  // (cell of the sheet), edge (how much the corners wear), shade(x, y, z).
  add(geometry, look = {}, { at, turn, scale } = {}) {
    const g = geometry.index ? geometry : geometry.setIndex([...Array(geometry.attributes.position.count).keys()]);
    if (at || turn || scale)
      g.applyMatrix4(
        new THREE.Matrix4().compose(
          V(at ?? [0, 0, 0]),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0]))),
          V(scale ?? [1, 1, 1])
        )
      );
    const { position: p, normal: n, uv } = g.attributes,
      count = p.count,
      tones = new Uint8Array(count * 4),
      surf = new Uint8Array(count * 4),
      map = new Float32Array(count * 2);
    const { c = "#ffffff", rough = 0.6, metal = 0, tint = 0, print, part = FULL, edge = 0, shade } = look;
    colour.set(c);
    // Plain parts point at a solid patch of the sheet: shadows read it too.
    const [u, v, w, h] = uvOf(print ?? "marble");
    for (let i = 0; i < count; i++) {
      const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)) : 1,
        round = 1 - Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)));
      // Stored as square roots: eight bits are then enough in the dark.
      tones.set([colour.r, colour.g, colour.b].map((t) => Math.min(255, Math.sqrt(t * Math.max(0, k)) * 255)), i * 4);
      tones[i * 4 + 3] = print ? 255 : 0;
      surf.set([rough * 255, metal * 255, tint * 255, Math.min(1, edge * (edge > 1 ? 0.5 : Math.min(1, round * 5))) * 255], i * 4);
      if (print) {
        map[i * 2] = u + w * (part[0] + (part[2] - part[0]) * uv.getX(i));
        map[i * 2 + 1] = v + h * (part[1] + (part[3] - part[1]) * uv.getY(i));
      } else map.set([u + w / 2, v + h / 2], i * 2);
    }
    const out = new THREE.BufferGeometry();
    out.setIndex([...g.index.array]);
    out.setAttribute("position", p);
    out.setAttribute("normal", n);
    out.setAttribute("uv", new THREE.BufferAttribute(map, 2));
    out.setAttribute("tone", new THREE.BufferAttribute(tones, 4, true));
    out.setAttribute("surf", new THREE.BufferAttribute(surf, 4, true));
    this.parts.push(out);
    return this;
  }
  build() {
    const g = mergeGeometries(this.parts);
    g.computeBoundingSphere();
    return g;
  }

  // --- Solids ---------------------------------------------------------------
  slab(w, h, d, r, look, place, seg = 1) {
    return this.add(new RoundedBoxGeometry(w, h, d, this.fine ? seg : 1, r), { edge: 0.7, ...look }, place);
  }
  // A bent rod. radius may change along the way.
  tube(points, radius, look, { sides = this.fine ? 8 : 5, steps, closed = false, straight = false, flat = 1 } = {}) {
    const list = points.map(V),
      n = steps ?? (straight || list.length < 3 ? list.length - 1 : (closed ? list.length : list.length - 1) * (this.fine ? 5 : 2));
    const curve = list.length < 3 || straight ? null : new THREE.CatmullRomCurve3(list, closed, "centripetal");
    const point = (t) => {
      if (curve) return curve.getPoint(t);
      const s = Math.min(t * (list.length - 1), list.length - 1.0001),
        i = Math.floor(s);
      return list[i].clone().lerp(list[i + 1], s - i);
    };
    const path = Array.from({ length: n + 1 }, (_, i) => point(i / n));
    const position = [],
      normal = [],
      uv = [],
      index = [];
    let side = null;
    const width = (t) => (typeof radius === "function" ? radius(t) : radius);
    path.forEach((p, i) => {
      const a = closed ? path[(i - 1 + n) % n] : path[Math.max(0, i - 1)],
        b = closed ? path[(i + 1) % n] : path[Math.min(n, i + 1)],
        dir = b.clone().sub(a).normalize();
      side ??= new THREE.Vector3(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0);
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      const up = dir.clone().cross(side);
      for (let k = 0; k <= sides; k++) {
        const s = (k / sides) * Math.PI * 2,
          d = side.clone().multiplyScalar(Math.cos(s)).addScaledVector(up, Math.sin(s) * flat);
        position.push(...p.clone().addScaledVector(d, width(i / n)));
        normal.push(...d.normalize());
        uv.push(k / sides, i / n);
      }
    });
    const row = sides + 1;
    for (let i = 0; i < n; i++)
      for (let k = 0; k < sides; k++) {
        const q = i * row + k;
        index.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
      }
    if (!closed)
      for (const end of [0, n]) {
        const c = position.length / 3,
          p = path[end],
          d = path[end ? n : 1].clone().sub(path[end ? n - 1 : 0]).normalize().multiplyScalar(end ? 1 : -1);
        position.push(...p.clone().addScaledVector(d, width(end / n) * 0.45));
        normal.push(...d);
        uv.push(0.5, end / n);
        for (let k = 0; k < sides; k++) end ? index.push(c, end * row + k + 1, end * row + k) : index.push(c, k, k + 1);
      }
    return this.add(raw(position, normal, uv, index), look);
  }
  // Turned on a lathe. Corners in the profile stay crisp when given twice.
  turn(profile, look, place, seg = this.fine ? 22 : 10) {
    const g = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y)),
      seg
    );
    return this.add(g, look, place);
  }
  // A skin over u, v in 0..1. both: seen from either side.
  skin(at, nu, nv, look, { both = false, gap = 0 } = {}) {
    const faces = both ? [1, -1] : [1];
    for (const s of faces) {
      const position = [],
        normal = [],
        uv = [],
        index = [];
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const u = i / nu,
            v = j / nv,
            e = 0.01;
          // At a pole the rows shrink to a point: take the slope just beside it.
          const p = V(at(u, v)),
            w = Math.min(0.97, Math.max(0.03, v)),
            a = V(at(Math.min(1, u + e), w)).sub(V(at(Math.max(0, u - e), w))),
            b = V(at(u, Math.min(1, v + e))).sub(V(at(u, Math.max(0, v - e)))),
            n = a.cross(b).normalize().multiplyScalar(s);
          position.push(...p.addScaledVector(n, gap));
          normal.push(...n);
          uv.push(u, v);
        }
      const row = nu + 1;
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const q = j * row + i;
          if (s > 0) index.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
          else index.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
        }
      this.add(raw(position, normal, uv, index), look);
    }
    return this;
  }
  // A flat outline given some thickness, with soft edges.
  plate(outline, depth, look, place, bevel = 0.004) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      curveSegments: this.fine ? 6 : 3,
    }).translate(0, 0, -depth / 2);
    return this.add(g, { edge: 0.7, ...look }, place);
  }
  ball(r, look, place, w = this.fine ? 18 : 8, h = this.fine ? 12 : 6) {
    return this.add(new THREE.SphereGeometry(r, w, h), look, place);
  }
}
function raw(position, normal, uv, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g.setIndex(index);
}
