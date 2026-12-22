import * as THREE from "./vendor/three.module.js";
import { toCreasedNormals } from "./vendor/jsm/utils/BufferGeometryUtils.js";
import { pavement } from "./pavement.js";
import { print, WHITE } from "./prints.js";

// Shapes and finish for everything cast, turned, sawn or enamelled in the street.
// All of it shares one material: colour, roughness, metal, wear and light are written
// on the vertices, and the shader adds chips on the edges, rust, dirt at the foot and
// dust on top. So a whole block of furniture is a single draw call.
export const KIND = { paint: 0, metal: 1, wood: 2, stone: 3, cloth: 4, enamel: 5, relief: 6, leaf: 7, tile: 8 };
const lin = new THREE.Color();
export function look(color, o = {}) {
  lin.set(color);
  return {
    c: [lin.r, lin.g, lin.b],
    f: [o.rough ?? 0.5, o.metal ?? 0, o.wear ?? 0.4, (KIND[o.kind ?? "paint"] + 0.5) / 16],
    glow: o.glow ?? 0,
    lamp: o.lamp ?? 0,
    print: o.print ?? null,
  };
}

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const { PI, sin, cos, hypot, abs, max, min, round } = Math;

export class Part {
  // q is the level of detail: 1 close by, less for the copy seen from afar.
  constructor(q = 1) {
    this.q = q;
    this.near = q > 0.7;
    this.pos = [];
    this.nor = [];
    this.tex = [];
    this.col = [];
    this.fin = [];
    this.ext = [];
    this.idx = [];
    this.m = new THREE.Matrix4();
    this.nm = new THREE.Matrix3();
    this.stack = [];
  }
  get triangles() {
    return this.idx.length / 3;
  }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone());
    const k = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ"));
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, k));
    this.nm.getNormalMatrix(this.m);
    return this;
  }
  pop() {
    this.m = this.stack.pop();
    this.nm.getNormalMatrix(this.m);
    return this;
  }
  segments(n, least = 3) {
    return max(least, round(n * this.q));
  }
  vertex(k, x, y, z, a, b, c, u, v) {
    const p = P.set(x, y, z).applyMatrix4(this.m),
      n = N.set(a, b, c).applyMatrix3(this.nm).normalize();
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    if (k.print) {
      const r = k.print;
      this.tex.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v);
    } else if (k.f[3] > 0.15 && k.f[3] < 0.2) this.tex.push(u, v);
    else this.tex.push(WHITE[0], WHITE[1]);
    this.col.push(...k.c);
    this.fin.push(...k.f);
    this.ext.push(p.y, k.glow, k.lamp, 0);
    return this.pos.length / 3 - 1;
  }
  // A smooth skin over a grid: fn(i / nu, j / nv) gives a point. Seams are welded for shading.
  skin(k, nu, nv, fn, o = {}) {
    const pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(fn(i / nu, j / nv));
    const at = (i, j) => {
      if (o.loopU) i = ((i % nu) + nu) % nu;
      else i = max(0, min(nu, i));
      if (o.loopV) j = ((j % nv) + nv) % nv;
      else j = max(0, min(nv, j));
      return pts[j * (nu + 1) + i];
    };
    const base = this.pos.length / 3,
      s = o.flip ? -1 : 1,
      len = [0, 0];
    if (k.f[3] > 0.15 && k.f[3] < 0.2) {
      len[0] = dist(at(0, 0), at(nu, 0)) || 1;
      len[1] = dist(at(0, 0), at(0, nv)) || 1;
    } else len[0] = len[1] = 1;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = at(i - 1, j),
          b = at(i + 1, j),
          c = at(i, j - 1),
          d = at(i, j + 1);
        let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2],
          vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
        // At a pole the ring closes to a point: borrow the next ring's direction.
        if (hypot(ux, uy, uz) < 1e-6) {
          const e = at(i - 1, j ? j - 1 : 1),
            f = at(i + 1, j ? j - 1 : 1);
          ux = f[0] - e[0]; uy = f[1] - e[1]; uz = f[2] - e[2];
        }
        const p = pts[j * (nu + 1) + i];
        this.vertex(k, p[0], p[1], p[2], s * (uy * vz - uz * vy), s * (uz * vx - ux * vz), s * (ux * vy - uy * vx), (i / nu) * len[0], (j / nv) * len[1]);
        // A fourth number darkens hollows the light does not reach.
        if (p[3] !== undefined) for (let n = this.col.length - 3; n < this.col.length; n++) this.col[n] *= p[3];
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i,
          b = a + 1,
          c = a + nu + 1,
          d = c + 1;
        if (o.flip) this.idx.push(a, c, b, b, c, d);
        else this.idx.push(a, b, c, b, d, c);
      }
    return this;
  }
  // A bar bent through points. r is a radius, [half width, half depth] or a function of t.
  rod(k, points, r, o = {}) {
    const n = o.straight ? points.length - 1 : this.segments(o.seg ?? (points.length > 2 ? points.length * 3 : 1), points.length > 2 ? 3 : 1),
      sides = this.near ? (o.sides ?? 6) : max(3, min(4, o.sides ?? 4)),
      curve = o.straight ? null : new THREE.CatmullRomCurve3(points.map(V), !!o.closed, "centripetal"),
      P0 = [],
      T = [];
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      if (curve) {
        P0.push(points.length === 2 ? V(points[0]).lerp(V(points[1]), t) : curve.getPoint(t));
        T.push(points.length === 2 ? V(points[1]).sub(V(points[0])).normalize() : curve.getTangent(t));
      } else {
        P0.push(V(points[j]));
        const a = V(points[max(0, j - 1)]),
          b = V(points[min(n, j + 1)]);
        T.push(b.sub(a).normalize());
      }
    }
    // Carry one side vector along the bend so flat bars do not twist.
    let side = o.up ? V(o.up) : abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const frames = T.map((t) => {
      side = side.clone().addScaledVector(t, -side.dot(t));
      if (side.lengthSq() < 1e-6) side.set(t.y, -t.x, 0.01);
      side.normalize();
      return [side.clone(), t.clone().cross(side)];
    });
    const size = (t) => {
      const v = typeof r === "function" ? r(t) : r;
      return Array.isArray(v) ? v : [v, v];
    };
    let L = 0;
    const run = P0.map((p, j) => (L += j ? p.distanceTo(P0[j - 1]) : 0));
    const base = this.pos.length / 3,
      box = o.square ? 0.32 : 1;
    for (let j = 0; j <= n; j++) {
      const [a, b] = size(j / n),
        [u, v] = frames[j];
      const [a2, b2] = size(min(1, j / n + 0.02)),
        slope = -(a2 + b2 - a - b) / (2 * 0.02 * (L || 1));
      for (let i = 0; i <= sides; i++) {
        const w = (i / sides) * 2 * PI + (o.turn ?? 0),
          c = cos(w),
          s = sin(w),
          cu = box === 1 ? c : Math.sign(c) * abs(c) ** box,
          su = box === 1 ? s : Math.sign(s) * abs(s) ** box;
        const nx = u.x * c * b + v.x * s * a,
          ny = u.y * c * b + v.y * s * a,
          nz = u.z * c * b + v.z * s * a,
          l = hypot(nx, ny, nz) || 1;
        this.vertex(
          k,
          P0[j].x + u.x * cu * a + v.x * su * b,
          P0[j].y + u.y * cu * a + v.y * su * b,
          P0[j].z + u.z * cu * a + v.z * su * b,
          nx / l + T[j].x * slope,
          ny / l + T[j].y * slope,
          nz / l + T[j].z * slope,
          run[j],
          (i / sides) * 0.2
        );
      }
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < sides; i++) {
        const a = base + j * (sides + 1) + i,
          c = a + sides + 1;
        this.idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
    if (o.caps !== false && !o.closed)
      for (const j of this.near ? [0, n] : []) {
        const s = j ? 1 : -1,
          t = T[j],
          f = this.pos.length / 3;
        const ring = base + j * (sides + 1);
        INV.copy(this.m).invert();
        for (let i = 0; i < sides; i++) {
          const p = P.fromArray(this.pos, 3 * (ring + i)).applyMatrix4(INV);
          this.vertex(k, p.x, p.y, p.z, t.x * s, t.y * s, t.z * s, 0, 0);
        }
        for (let i = 2; i < sides; i++) this.idx.push(...(j ? [f, f + i - 1, f + i] : [f, f + i, f + i - 1]));
      }
    return this;
  }
  // A pillar with flat faces: the outline [x, z] is offset outwards by the first number of each
  // profile entry, whose second number is the height.
  pillar(k, outline, profile) {
    const n = outline.length,
      ring = profile.map(([out, y]) =>
        outline.map((c, i) => {
          const a = outline[(i + n - 1) % n],
            b = outline[(i + 1) % n];
          const e = unit(a[1] - c[1], c[0] - a[0]),
            f = unit(c[1] - b[1], b[0] - c[0]),
            m = out / max(0.3, 1 + e[0] * f[0] + e[1] * f[1]);
          return [c[0] + (e[0] + f[0]) * m, y, c[1] + (e[1] + f[1]) * m];
        })
      );
    for (let j = 1; j < ring.length; j++)
      for (let i = 0; i < n; i++) {
        const h = (i + 1) % n;
        if (dist(ring[j][i], ring[j - 1][i]) > 1e-5) this.quad(k, ring[j - 1][i], ring[j - 1][h], ring[j][h], ring[j][i]);
      }
    const top = ring.at(-1);
    for (let i = 1; i < n - 2; i += 2) this.quad(k, top[0], top[i], top[i + 1], top[i + 2]);
    return this;
  }
  // Turned on a lathe: [radius, height] from bottom to top. Sharp corners stay sharp.
  turned(k, profile, seg = 16, o = {}) {
    const n = o.exact ? seg : this.segments(seg, 5),
      crease = cos(o.crease ?? 0.6),
      norm = [];
    for (let i = 1; i < profile.length; i++) {
      const dr = profile[i][0] - profile[i - 1][0],
        dy = profile[i][1] - profile[i - 1][1],
        l = hypot(dr, dy) || 1;
      norm.push([dy / l, -dr / l]);
    }
    const blend = (a, b) => (b && a[0] * b[0] + a[1] * b[1] > crease ? [a[0] + b[0], a[1] + b[1]] : a);
    const arc = o.arc ?? 2 * PI;
    const top = profile.at(-1)[1],
      low = profile[0][1];
    norm.forEach((m, i) => {
      const base = this.pos.length / 3;
      for (const [q, w] of [
        [profile[i], blend(m, norm[i - 1])],
        [profile[i + 1], blend(m, norm[i + 1])],
      ])
        for (let j = 0; j <= n; j++) {
          const a = (j / n) * arc + (o.turn ?? 0),
            s = sin(a),
            c = cos(a),
            f = o.flute ? 1 - o.flute[1] * abs(sin((a * o.flute[0]) / 2)) * (q[1] > o.flute[2] && q[1] < o.flute[3] ? 1 : 0) : 1;
          this.vertex(k, s * q[0] * f, q[1], c * q[0] * f, s * w[0], w[1], c * w[0], j / n, (q[1] - low) / (top - low || 1));
        }
      for (let j = 0; j < n; j++) {
        const a = base + j,
          c = a + n + 1;
        if (profile[i][0] > 1e-5) this.idx.push(a, a + 1, c + 1);
        if (profile[i + 1][0] > 1e-5) this.idx.push(a, c + 1, c);
      }
    });
    return this;
  }
  // A block with eased edges. The flat faces keep flat normals and the bevels roll between them.
  block(k, w, h, d, x = 0, y = 0, z = 0, o = {}) {
    const b = this.near ? min(o.b ?? 0.006, w / 2.2, h / 2.2, d / 2.2) : 0;
    this.push(x, y, z, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0);
    const H = [w / 2, h / 2, d / 2],
      id = {};
    // Long axis for the grain of sawn wood.
    for (let ax = 0; ax < 3; ax++)
      for (const s of [-1, 1])
        for (const p of [-1, 1])
          for (const q of [-1, 1]) {
            const u = (ax + 1) % 3,
              v = (ax + 2) % 3,
              c = [0, 0, 0],
              n = [0, 0, 0];
            c[ax] = s * H[ax];
            c[u] = p * (H[u] - b);
            c[v] = q * (H[v] - b);
            n[ax] = s;
            let tu, tv;
            if (k.print) {
              // Print reads upright on the front and back, unless the caller wants the top.
              tu = ax === 2 ? 0.5 + (s * c[0]) / w : ax === 0 ? 0.5 - (s * c[2]) / d : 0.5 + c[0] / w;
              tv = ax === 1 ? 0.5 - (s * c[2]) / d : 0.5 + c[1] / h;
            } else {
              const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
              tu = c[long];
              tv = c[(long + 1) % 3] + c[(long + 2) % 3];
            }
            id[[ax, s, p, q]] = this.vertex(k, ...c, ...n, tu, tv);
          }
    const g = (ax, s, p, q) => id[[ax, s, p, q]];
    for (let ax = 0; ax < 3; ax++)
      for (const s of [-1, 1]) {
        const a = g(ax, s, -1, -1),
          c = g(ax, s, 1, -1),
          e = g(ax, s, 1, 1),
          f = g(ax, s, -1, 1);
        this.idx.push(...(s > 0 ? [a, c, e, a, e, f] : [a, e, c, a, f, e]));
      }
    if (b)
      for (let ax = 0; ax < 3; ax++) {
        // Edges parallel to axis ax join faces u and v.
        const u = (ax + 1) % 3,
          v = (ax + 2) % 3;
        for (const p of [-1, 1])
          for (const q of [-1, 1]) {
            // face u=p: its own (v, ax) order; face v=q: its (ax, u) order.
            const a = g(u, p, q, -1),
              c = g(u, p, q, 1),
              e = g(v, q, -1, p),
              f = g(v, q, 1, p);
            this.idx.push(...(p * q > 0 ? [a, e, c, c, e, f] : [a, c, e, c, f, e]));
          }
      }
    if (b)
      for (const p of [-1, 1])
        for (const q of [-1, 1])
          for (const r of [-1, 1]) {
            const a = g(0, p, q, r),
              c = g(1, q, r, p),
              e = g(2, r, p, q);
            this.idx.push(...(p * q * r > 0 ? [a, c, e] : [a, e, c]));
          }
    return this.pop();
  }
  // A flat casting: an outline in x and y with thickness along z, centred on z = 0.
  plate(k, outline, thick, o = {}) {
    const shape = outline.isShape ? outline : new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))),
      b = this.near ? (o.b ?? 0.006) : 0;
    if (o.holes) shape.holes = o.holes.map((h) => (h.isPath ? h : new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
    let g = new THREE.ExtrudeGeometry(shape, {
      depth: thick - 2 * b,
      bevelEnabled: b > 0,
      bevelSize: b,
      bevelOffset: -b,
      bevelThickness: b,
      bevelSegments: 1,
      curveSegments: this.segments(o.curve ?? 8, 2),
    });
    g.translate(0, 0, b - thick / 2);
    if (this.near) g = toCreasedNormals(g, o.crease ?? 0.7);
    return this.take(k, g, o.wrap);
  }
  // Any three.js geometry, given our finish.
  take(k, g, wrap) {
    const p = g.attributes.position,
      n = g.attributes.normal,
      t = g.attributes.uv,
      base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const uv = wrap ? wrap(p.getX(i), p.getY(i), p.getZ(i)) : k.print && t ? [t.getX(i), t.getY(i)] : [p.getY(i), p.getX(i) + p.getZ(i)];
      this.vertex(k, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), uv[0], uv[1]);
    }
    const count = g.index ? g.index.count : p.count;
    for (let i = 0; i < count; i++) this.idx.push(base + (g.index ? g.index.getX(i) : i));
    g.dispose();
    return this;
  }
  // Four corners, counter-clockwise from the front, bottom left first.
  quad(k, a, b, c, d) {
    const n = V(b).sub(V(a)).cross(V(d).sub(V(a))).normalize(),
      f = this.pos.length / 3,
      wood = k.f[3] > 0.15 && k.f[3] < 0.2,
      w = wood ? dist(a, b) : 1,
      h = wood ? dist(a, d) : 1;
    for (const [p, u, v] of [
      [a, 0, 0],
      [b, w, 0],
      [c, w, h],
      [d, 0, h],
    ])
      this.vertex(k, ...p, n.x, n.y, n.z, u, v);
    this.idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
    return this;
  }
  // Same part again elsewhere. tint warms or darkens one copy so no two match.
  stamp(part, matrix, tint = 1, lamp = 0) {
    const base = this.pos.length / 3,
      n = part.pos.length / 3;
    this.nm.getNormalMatrix(matrix);
    const t = Array.isArray(tint) ? tint : [tint, tint, tint];
    for (let i = 0; i < n; i++) {
      P.fromArray(part.pos, 3 * i).applyMatrix4(matrix);
      N.fromArray(part.nor, 3 * i).applyMatrix3(this.nm).normalize();
      this.pos.push(P.x, P.y, P.z);
      this.nor.push(N.x, N.y, N.z);
      this.col.push(part.col[3 * i] * t[0], part.col[3 * i + 1] * t[1], part.col[3 * i + 2] * t[2]);
    }
    append(this.tex, part.tex);
    append(this.fin, part.fin);
    if (lamp) for (let i = 0; i < part.ext.length; i += 4) this.ext.push(part.ext[i], part.ext[i + 1], part.ext[i + 2] ? part.ext[i + 2] + lamp : 0, 0);
    else append(this.ext, part.ext);
    for (const i of part.idx) this.idx.push(base + i);
    return this;
  }
  // Both faces of something thin: leaves, canvas, paper. Foliage keeps the outward shading.
  twoSided(from, foliage) {
    const base = this.pos.length / 3 - from;
    for (const a of [this.pos, this.tex, this.col, this.fin, this.ext]) {
      const s = a === this.tex ? 2 : a === this.fin || a === this.ext ? 4 : 3;
      append(a, a.slice(from * s));
    }
    for (const v of this.nor.slice(from * 3)) this.nor.push(foliage ? v : -v);
    const old = this.idx.length;
    for (let i = this.idx.findIndex((v) => v >= from); i < old; i += 3)
      this.idx.push(this.idx[i] + base, this.idx[i + 2] + base, this.idx[i + 1] + base);
    return this;
  }
  get count() {
    return this.pos.length / 3;
  }
  geometry(cx = 0, cz = 0) {
    const g = new THREE.BufferGeometry(),
      n = this.count;
    const pos = new Float32Array(this.pos);
    if (cx || cz)
      for (let i = 0; i < n; i++) {
        pos[3 * i] -= cx;
        pos[3 * i + 2] -= cz;
      }
    const bytes = (a) => Uint8Array.from(a, (v) => max(0, min(255, round(v * 255))));
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.tex), 2));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute("finish", new THREE.BufferAttribute(bytes(this.fin), 4, true));
    const ext = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      ext[4 * i] = max(0, min(255, round((this.ext[4 * i] + 1) * 51)));
      ext[4 * i + 1] = round(min(1, this.ext[4 * i + 1]) * 255);
      ext[4 * i + 2] = this.ext[4 * i + 2];
    }
    g.setAttribute("extra", new THREE.BufferAttribute(ext, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
const P = new THREE.Vector3(),
  N = new THREE.Vector3(),
  INV = new THREE.Matrix4();
const unit = (x, y) => {
  const l = hypot(x, y) || 1;
  return [x / l, y / l];
};
const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function append(to, from) {
  for (let i = 0; i < from.length; i++) to.push(from[i]);
}

// Brightness of the numbered lamps; fittings.js says which is which.
export const lamps = { value: new Float32Array(17) };

const NOISE = `
float fdHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float fdNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(fdHash(i),fdHash(i+vec3(1,0,0)),f.x),mix(fdHash(i+vec3(0,1,0)),fdHash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(fdHash(i+vec3(0,0,1)),fdHash(i+vec3(1,0,1)),f.x),mix(fdHash(i+vec3(0,1,1)),fdHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
let shared;
export function streetMaterial() {
  if (shared) return shared;
  const m = (shared = new THREE.MeshStandardMaterial({ map: print(), vertexColors: true, roughness: 1, metalness: 1 }));
  m.name = "street furniture";
  m.userData.scanned = false;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fdNight = pavement.nightLight;
    shader.uniforms.fdFilm = pavement.weatherFilm;
    shader.uniforms.fdLamps = lamps;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 finish,extra;flat varying float vKind;varying vec3 vFinish,vPlace,vUp;varying vec2 vLight;
uniform float fdLamps[17];uniform float fdNight;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
 vKind=floor(finish.w*16.);vFinish=finish.xyz;vec4 fdWorld=modelMatrix*vec4(transformed,1.);vPlace=fdWorld.xyz;
 vUp=mat3(modelMatrix)*objectNormal;
 vLight=vec2(extra.x/51.-1.,extra.y/255.*(extra.z>.5?fdLamps[int(extra.z)]:1.));`
      );
    const f = shader.fragmentShader;
    shader.fragmentShader = f
      .replace(
        "#include <common>",
        `#include <common>
flat varying float vKind;varying vec3 vFinish,vPlace,vUp;varying vec2 vLight;uniform float fdNight;uniform vec3 fdFilm;
${NOISE}
float fdRough=0.,fdMetal=0.,fdBump=0.,fdNear=1.;`
      )
      .replace(
        "#include <map_fragment>",
        `vec4 fdPrint=texture2D(map,vMapUv);
 bool fdWood=vKind==2.,fdStone=vKind==3.,fdCloth=vKind==4.,fdEnamel=vKind==5.,fdRelief=vKind==6.,fdLeaf=vKind==7.,fdTile=vKind==8.;
 if(fdLeaf&&fdPrint.a<.45)discard;
 if(!fdWood)diffuseColor.rgb*=fdPrint.rgb;`
      )
      .replace(
        "#include <color_fragment>",
        `diffuseColor.rgb*=vColor;
{
 float far=length(vViewPosition);fdNear=1.-smoothstep(5.,16.,far);
 vec3 up=normalize(vUp);
 float wear=vFinish.z,broad=fdNoise(vPlace*2.3),patchy=fdNoise(vPlace*11.),fine=fdNear>0.?fdNoise(vPlace*62.):.5;
 fdRough=vFinish.x;fdMetal=vFinish.y;
 if(fdLeaf){
  diffuseColor.rgb*=(.72+.5*patchy)*(.55+.45*smoothstep(-.6,.7,up.y));fdRough+=.2*(patchy-.5);
 }else if(fdWood){
  // Grain runs along the plank. Old paint opens along it and greys where it wears through.
  float plank=dot(vPlace,vec3(3.1,17.,3.7));
  float grain=fdNoise(vec3(vMapUv.x*2.2,vMapUv.y*110.,plank)),pore=fdNear>0.?fdNoise(vec3(vMapUv.x*9.,vMapUv.y*430.,plank)):.5;
  float bare=smoothstep(.6,.86,wear*.3+.3*fdNoise(vec3(vMapUv.x*5.,vMapUv.y*46.,plank))+.34*grain+.2*(broad-.5)+.16*(pore-.5))*step(.05,wear);
  vec3 grey=vec3(.2,.175,.14)*(.55+.8*grain);
  diffuseColor.rgb=mix(diffuseColor.rgb*(.7+.3*grain+.22*patchy),grey,bare*.75);
  fdRough+=.22*bare+.12*(grain-.5);fdBump=(grain*.7+pore*.45*fdNear)*.0013-bare*.0005;
 }else if(fdStone){
  diffuseColor.rgb*=.74+.32*broad+.22*(patchy-.5)+.26*(fine-.5);
  fdBump=(patchy*.5+fine*.5)*.0016;
 }else if(fdCloth){
  diffuseColor.rgb*=.86+.22*patchy;fdBump=fine*.0007;
 }else if(fdRelief){
  // Cast covers and grates: the pattern is drawn, its height comes from the drawing.
  float level=dot(fdPrint.rgb,vec3(.333));fdBump=level*.009;
  diffuseColor.rgb*=.8+.3*patchy;
  float rust=smoothstep(.5,.8,broad*.35+patchy*.4+fine*.25);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.052,.024)*(.5+level),rust*wear);
  fdRough=mix(fdRough,.92,rust*wear)+.2*(1.-level)-.12*smoothstep(.6,.9,level);
 }else if(!fdTile){
  // Tight bends in the surface are its edges: that is where paint goes first.
  vec3 dn=fwidth(vUp),dp=fwidth(vPlace);
  float edge=fdNear*smoothstep(55.,170.,length(dn)/max(length(dp),1e-4));
  float chip=smoothstep(.64,.72,.36*patchy+.34*fine+.22*broad+edge*.34*wear+(wear-.5)*.16)*step(.05,wear);
  vec3 under=mix(vec3(.16,.066,.028),vec3(.09,.08,.075),smoothstep(.35,.7,broad));
  if(!fdEnamel||edge>.4){diffuseColor.rgb=mix(diffuseColor.rgb,under*(.6+.8*fine),chip*wear);fdRough=mix(fdRough,.86,chip*wear);fdMetal*=1.-chip*.6;}
  // Sun-bleached, brushed by hands and sleeves, never one flat tone.
  diffuseColor.rgb*=.87+.2*broad+.1*(patchy-.5);
  fdRough+=.13*(patchy-.5)+.09*(broad-.5);
  fdBump=(fdEnamel?.00012:.00045)*patchy+.00016*fine-chip*wear*.0004;
 }
 float foot=max(vLight.x,0.);
 if(!fdTile&&!fdLeaf){
  // Splashed dirt climbs the first hand's width, dust settles on whatever faces up.
  float splash=(1.-smoothstep(0.,.13+.3*patchy,foot))*(fdRelief?.3:1.);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.062,.056,.048)*(.7+.5*fine),splash*.55);
  fdRough=mix(fdRough,.93,splash*.75);fdMetal*=1.-splash*.7;
  float dust=smoothstep(.55,.98,up.y)*(.35+.65*patchy)*(fdRelief?.35:1.);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.215,.19,.155),dust*.2*(fdEnamel?.4:1.));
  fdRough=mix(fdRough,.85,dust*.4);
  // Runs below a ledge.
  float run=(1.-abs(up.y))*smoothstep(.6,.9,fdNoise(vec3(vPlace.x*31.,vPlace.y*1.7,vPlace.z*31.)));
  diffuseColor.rgb*=1.-.3*run*(.4+wear);
 }
 // A shower leaves the tops slick.
 float damp=fdFilm.y*smoothstep(.5,.95,up.y);
 diffuseColor.rgb*=1.-.3*damp;fdRough=mix(fdRough,.16,damp*.8*(fdCloth||fdLeaf?.3:1.));
}`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(fdRough,.05,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=clamp(fdMetal,0.,1.);")
      .replace(
        "#include <normal_fragment_maps>",
        `{
 vec3 px=dFdx(vViewPosition),py=dFdy(vViewPosition);
 vec2 dh=vec2(dFdx(fdBump),dFdy(fdBump))*(fdRelief?1.-smoothstep(9.,24.,length(vViewPosition)):fdNear);
 vec3 r1=cross(py,normal),r2=cross(normal,px);float det=dot(px,r1);
 vec3 bend=sign(det)*(dh.x*r1+dh.y*r2);
 normal=normalize(abs(det)*normal+clamp(bend,-abs(det)*.8,abs(det)*.8));
}`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `totalEmissiveRadiance+=(vKind==5.||vKind==8.?fdPrint.rgb*vColor:vColor)*vLight.y*8.;
 // A little night sky on dark ironwork, so it keeps its shape after sunset.
 totalEmissiveRadiance+=vec3(.012,.02,.036)*fdNight*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);`
      );
  };
  m.customProgramCacheKey = () => "street-furniture";
  return m;
}

// Glass, bin liners and water. In this second finish "metal" is how opaque it is and
// "wear" how much it ripples; a wear above 0.9 runs like water.
let see;
export function clearMaterial() {
  if (see) return see;
  const m = (see = new THREE.MeshStandardMaterial({ map: print(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, metalness: 0 }));
  m.name = "street glass";
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fdClock = pavement.waterClock;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 finish,extra;varying vec3 vFinish,vPlace;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vFinish=finish.xyz;vPlace=(modelMatrix*vec4(transformed,1.)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vFinish,vPlace;uniform float fdClock;float fdBump=0.;${NOISE}`)
      .replace(
        "#include <color_fragment>",
        `diffuseColor.rgb*=vColor;
 bool runs=vFinish.z>.9;
 vec3 at=runs?vPlace*vec3(90.,16.,90.)+vec3(0.,fdClock*46.,0.):vPlace*vec3(24.,13.,24.);
 float ripple=vFinish.z>0.?fdNoise(at)+.5*fdNoise(at*2.3):.7;
 fdBump=ripple*vFinish.z*(runs?.004:.009);
 float rim=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));
 diffuseColor.a=clamp(vFinish.y+(1.-vFinish.y)*rim*rim*.75+(ripple-.7)*vFinish.z*.35,0.,1.);`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=vFinish.x;")
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 px=dFdx(vViewPosition),py=dFdy(vViewPosition),r1=cross(py,normal),r2=cross(normal,px);float det=dot(px,r1);
 vec3 bend=sign(det)*(dFdx(fdBump)*r1+dFdy(fdBump)*r2);normal=normalize(abs(det)*normal+clamp(bend,-abs(det),abs(det)));}`
      );
  };
  m.customProgramCacheKey = () => "street-glass";
  return m;
}
