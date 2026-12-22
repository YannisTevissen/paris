import * as THREE from "./vendor/three.module.js";
import { pavement } from "./pavement.js";

// A small workshop for the gardens. A Kit gathers shaped parts, each with its
// own colour, finish and surface kind, into one mesh with one material, so a
// whole block of benches, stones and ironwork costs a single draw call.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { lerp } = THREE.MathUtils;
export const KIND = { paint: 0, stone: 1, wood: 2, earth: 3, bark: 4, tinted: 5, bulb: 6, leaves: 7, cloth: 8, print: 10, water: 11 };
const tone = new THREE.Color();
// A finish: colour, roughness, metalness, surface kind.
export const finish = (colour, rough = 0.6, metal = 0, kind = "paint") => {
  tone.set(colour);
  return { c: [tone.r, tone.g, tone.b], rough, metal, kind: KIND[kind] };
};
export const FINISH = {
  green: finish("#1c4a34", 0.42, 0.15),
  greenWorn: finish("#2c5b43", 0.55, 0.1),
  iron: finish("#1d211f", 0.46, 0.6),
  zinc: finish("#7f8688", 0.52, 0.45),
  steel: finish("#9aa0a2", 0.32, 0.85),
  brass: finish("#c79a4b", 0.28, 0.95),
  gilt: finish("#e0ae4c", 0.34, 0.9),
  cream: finish("#efe4c8", 0.38),
  white: finish("#f2efe6", 0.4),
  red: finish("#8f1f22", 0.4),
  blue: finish("#1d3a63", 0.4),
  stone: finish("#b5a88d", 0.86, 0, "stone"),
  pale: finish("#cfc5ae", 0.84, 0, "stone"),
  rock: finish("#928e84", 0.92, 0, "stone"),
  mossy: finish("#5f6a43", 0.95, 0, "stone"),
  oak: finish("#8a6a45", 0.68, 0, "wood"),
  larch: finish("#a7865b", 0.72, 0, "wood"),
  dark: finish("#4a3524", 0.6, 0, "wood"),
  soil: finish("#3a2a1c", 1, 0, "earth"),
  bark: finish("#5d5142", 0.95, 0, "bark"),
};
export const tint = (look, k, r = 1, g = 1, b = 1) => ({ ...look, c: [look.c[0] * k * r, look.c[1] * k * g, look.c[2] * k * b] });

const m4 = new THREE.Matrix4(),
  n3 = new THREE.Matrix3(),
  quat = new THREE.Quaternion(),
  euler = new THREE.Euler(),
  p3 = V(),
  s3 = V();
export class Kit {
  // `ground` tells how high the earth is under parts placed without a frame.
  // Ornament added through `fine` goes to a second kit that is only shown close by.
  constructor(ground = () => 0, small = null) {
    this.ground = ground;
    this.small = small;
    this.parts = [];
    this.frames = [];
    this.vertices = this.indices = 0;
  }
  // A frame places a whole object; its origin is where the object meets the ground.
  push(x, y, z, ry = 0, scale = 1, rx = 0, rz = 0) {
    const f = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(scale, scale, scale)),
      up = this.frames.at(-1);
    if (up) f.premultiply(up);
    f.foot = up?.foot ?? y;
    this.frames.push(f);
    return this;
  }
  pop() {
    this.frames.pop();
    return this;
  }
  add(geometry, look, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    m4.compose(p3.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), s3.set(sx, sy, sz));
    const f = this.frames.at(-1);
    if (f) m4.premultiply(f);
    const to = (this.route && this.small) || this;
    to.parts.push({ geometry, look, matrix: m4.clone(), foot: f?.foot });
    to.vertices += geometry.attributes.position.count;
    to.indices += geometry.index ? geometry.index.count : geometry.attributes.position.count;
    return this;
  }
  fine(draw) {
    this.route = true;
    draw();
    this.route = false;
    return this;
  }
  box(w, h, d, look, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, bevel) {
    return this.add(chamfer(w, h, d, bevel), look, x, y, z, rx, ry, rz);
  }
  rod(a, b, r, look, r1 = r, sides = 7) {
    return this.add(pipe([a, b], [r, r1], sides, 1), look);
  }
  tube(points, r, look, sides = 7, steps = points.length * 4) {
    return this.add(pipe(points, r, sides, steps), look);
  }
  geometry() {
    const pos = new Float32Array(this.vertices * 3),
      nor = new Int8Array(this.vertices * 4),
      col = new Float32Array(this.vertices * 3),
      look = new Uint8Array(this.vertices * 4),
      uv = new Float32Array(this.vertices * 2),
      index = this.vertices > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices);
    let v = 0,
      n = 0;
    const p = V(),
      q = V();
    for (const { geometry: g, look: L, matrix, foot } of this.parts) {
      const { position, normal, color, uv: map } = g.attributes,
        flip = matrix.determinant() < 0;
      n3.getNormalMatrix(matrix);
      for (let i = 0; i < position.count; i++) {
        const o = v + i;
        p.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(pos, o * 3);
        q.fromBufferAttribute(normal, i).applyMatrix3(n3).normalize();
        nor.set([q.x * 127, q.y * 127, q.z * 127], o * 4);
        for (let k = 0; k < 3; k++) col[o * 3 + k] = L.c[k] * (color ? color.getComponent(i, k) : 1);
        look.set([L.rough * 255, L.metal * 255, L.kind * 16, 255 * Math.exp(-Math.max(0, p.y - (foot ?? this.ground(p.x, p.z))) * 5)], o * 4);
        if (map) uv.set([map.getX(i), map.getY(i)], o * 2);
      }
      const count = g.index ? g.index.count : position.count;
      for (let i = 0; i < count; i += 3)
        for (let k = 0; k < 3; k++) {
          const j = i + (flip ? 2 - k : k);
          index[n++] = v + (g.index ? g.index.getX(j) : j);
        }
      v += position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.setAttribute("look", new THREE.BufferAttribute(look, 4, true));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(index, 1));
    out.computeBoundingSphere();
    return out;
  }
  build(parent, material, shadow = true) {
    if (!this.parts.length) return null;
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.userData.static = true;
    parent.add(mesh);
    this.parts = [];
    return mesh;
  }
}

// ---- Shapes ------------------------------------------------------------------
const store = new Map();
const kept = (key, make) => {
  if (!store.has(key)) store.set(key, make());
  return store.get(key);
};
export function shape(pos, nor, uv, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}
// A box whose edges are planed off. The chamfers share the normals of the
// faces beside them, so light rolls round the edge. Grain runs lengthways.
function chamfer(w, h, d, bevel = Math.min(0.012, Math.min(w, h, d) * 0.28)) {
  return kept(`box${w.toFixed(4)},${h.toFixed(4)},${d.toFixed(4)},${bevel}`, () => {
    const half = [w / 2, h / 2, d / 2],
      long = half.indexOf(Math.max(...half)),
      pos = [],
      nor = [],
      uv = [],
      index = [],
      at = new Map();
    for (let axis = 0; axis < 3; axis++)
      for (const s of [-1, 1]) {
        const [u, v] = [(axis + 1) % 3, (axis + 2) % 3],
          ids = [];
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = [0, 0, 0],
            n = [0, 0, 0];
          p[axis] = s * half[axis];
          p[u] = a * (half[u] - bevel);
          p[v] = b * (half[v] - bevel);
          n[axis] = s;
          const id = pos.length / 3;
          const corner = [0, 0, 0];
          corner[axis] = s;
          corner[u] = a;
          corner[v] = b;
          at.set(axis + ":" + corner, id);
          pos.push(...p);
          nor.push(...n);
          const across = [0, 1, 2].filter((k) => k !== long);
          uv.push(p[long] + s * 3.1 * axis, p[across[0]] + p[across[1]] + axis * 1.7 + s);
          ids.push(id);
        }
        const [a, b, c, e] = s > 0 ? ids : [ids[0], ids[3], ids[2], ids[1]];
        index.push(a, b, c, a, c, e);
      }
    const face = (...ids) => {
      // Wind every chamfer outwards.
      const P = ids.map((i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])),
        n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0]));
      if (n.dot(P[0].clone().add(P[1]).add(P[2])) < 0) ids.reverse();
      for (let i = 2; i < ids.length; i++) index.push(ids[0], ids[i - 1], ids[i]);
    };
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const c = [-1, 1].map((e) => {
            const k = [0, 0, 0];
            k[axis] = e;
            k[u] = a;
            k[v] = b;
            return k;
          });
          face(at.get(u + ":" + c[0]), at.get(u + ":" + c[1]), at.get(v + ":" + c[1]), at.get(v + ":" + c[0]));
        }
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) face(...[0, 1, 2].map((k) => at.get(k + ":" + [a, b, c])));
    return shape(pos, nor, uv, index);
  });
}
// A round bar bent through points. Radius is a number, a list or a function of 0..1.
export function pipe(points, radius, sides = 7, steps = 12, closed = false) {
  const P = points.map((p) => (p.isVector3 ? p : V(...p)));
  const c = P.length === 2 ? new THREE.LineCurve3(...P) : new THREE.CatmullRomCurve3(P, closed, "centripetal"),
    frames = c.computeFrenetFrames(steps, closed),
    length = c.getLength(),
    pos = [],
    nor = [],
    uv = [],
    index = [];
  const at = (t) => {
    if (typeof radius === "function") return radius(t);
    if (!Array.isArray(radius)) return radius;
    const f = t * (radius.length - 1),
      i = Math.min(radius.length - 2, Math.floor(f));
    return lerp(radius[i], radius[i + 1], f - i);
  };
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      o = c.getPointAt(t),
      N = frames.normals[i],
      B = frames.binormals[i],
      r = at(t);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2,
        x = Math.cos(a),
        y = Math.sin(a),
        n = [x * N.x + y * B.x, x * N.y + y * B.y, x * N.z + y * B.z];
      pos.push(o.x + n[0] * r, o.y + n[1] * r, o.z + n[2] * r);
      nor.push(...n);
      uv.push(t * length, (j / sides) * Math.max(0.05, r * 6.28));
      if (i < steps && j < sides) {
        const k = i * (sides + 1) + j,
          l = k + sides + 1;
        index.push(k, k + 1, l, l, k + 1, l + 1);
      }
    }
  }
  // Close the ends with a shallow dome.
  if (!closed)
    for (const [i, s] of [[0, -1], [steps, 1]]) {
      const o = c.getPointAt(i / steps),
        T = frames.tangents[i],
        id = pos.length / 3,
        ring = i * (sides + 1),
        r = at(i / steps) * 0.45;
      pos.push(o.x + T.x * s * r, o.y + T.y * s * r, o.z + T.z * s * r);
      nor.push(T.x * s, T.y * s, T.z * s);
      uv.push(0, 0);
      for (let j = 0; j < sides; j++) index.push(...(s > 0 ? [ring + j, ring + j + 1, id] : [ring + j + 1, ring + j, id]));
    }
  return shape(pos, nor, uv, index);
}
// Turned on a lathe from [radius, height] pairs; repeat a point for a crisp arris.
export function turned(profile, sides = 24, sweep = Math.PI * 2) {
  const pos = [],
    nor = [],
    uv = [],
    index = [];
  const rows = [];
  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i],
      dir = (a, b) => (a && b ? [b[1] - a[1], a[0] - b[0]] : [0, 0]);
    const before = dir(profile[i - 1], profile[i]),
      after = dir(profile[i], profile[i + 1]),
      unit = ([a, b]) => {
        const l = Math.hypot(a, b) || 1;
        return [a / l, b / l];
      },
      [ax, ay] = unit(before),
      [bx, by] = unit(after);
    const sharp = i && i < profile.length - 1 && ax * bx + ay * by < 0.55;
    if (sharp) rows.push([r, y, ax, ay], [r, y, bx, by]);
    else rows.push([r, y, ...unit([ax + bx, ay + by])]);
  }
  rows.forEach(([r, y, nx, ny], i) => {
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * sweep,
        c = Math.sin(a),
        s = Math.cos(a);
      pos.push(c * r, y, s * r);
      nor.push(c * nx, ny, s * nx);
      uv.push(a * Math.max(0.05, r), y);
      if (i < rows.length - 1 && j < sides) {
        const k = i * (sides + 1) + j,
          l = k + sides + 1;
        index.push(k, k + 1, l, k + 1, l + 1, l);
      }
    }
  });
  return shape(pos, nor, uv, index);
}
// Cut from a sheet or board: outline in x/y, thickness in z, edges eased.
export function board(outline, thick, bevel = 0.008, curveSegments = 6) {
  const s = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments });
  g.translate(0, 0, -(thick - 2 * bevel) / 2);
  return g;
}

// ---- Modelling clay ------------------------------------------------------------
// Rounded masses melted into each other, then skinned at the wanted fineness.
// Good for anything a sculptor would model: horses, roots, boulders, clipped yew.
export class Clay {
  constructor() {
    this.list = [];
  }
  // A limb between two points, with its own thickness at each end.
  limb(a, b, ra, rb = ra, blend = 0.05) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9;
    return this.mass((x, y, z) => {
      const px = x - a[0],
        py = y - a[1],
        pz = z - a[2],
        t = Math.max(0, Math.min(1, (px * d[0] + py * d[1] + pz * d[2]) / l2));
      return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - ra - (rb - ra) * t;
    }, blend);
  }
  ball(x, y, z, a, b = a, c = a, blend = 0.05, pitch = 0) {
    const cs = Math.cos(pitch),
      sn = Math.sin(pitch),
      least = Math.min(a, b, c);
    return this.mass((X, Y, Z) => {
      const px = X - x,
        py = (Y - y) * cs + (Z - z) * sn,
        pz = (Z - z) * cs - (Y - y) * sn,
        k = Math.hypot(px / a, py / b, pz / c);
      return k < 1e-6 ? -least : ((k - 1) * k) / Math.hypot(px / (a * a), py / (b * b), pz / (c * c));
    }, blend);
  }
  mass(f, blend = 0.05) {
    this.list.push([f, blend, 1]);
    return this;
  }
  hollow(f, blend = 0.03) {
    this.list.push([f, blend, -1]);
    return this;
  }
  // Fine relief over the whole surface: hair, folds, chisel marks.
  relief(f) {
    this.detail = f;
    return this;
  }
  distance = (x, y, z) => {
    let d = 1e3;
    for (const [f, k, s] of this.list) {
      const e = f(x, y, z);
      if (s > 0) {
        const h = Math.max(k - Math.abs(d - e), 0) / k;
        d = Math.min(d, e) - h * h * k * 0.25;
      } else {
        const h = Math.max(k - Math.abs(d + e), 0) / k;
        d = Math.max(d, -e) + h * h * k * 0.25;
      }
    }
    return this.detail ? d + this.detail(x, y, z, d) : d;
  };
  // Surface nets: one vertex in each cell the surface crosses.
  skin([x0, y0, z0, x1, y1, z1], cell, colour) {
    const f = this.distance,
      nx = Math.ceil((x1 - x0) / cell) + 1,
      ny = Math.ceil((y1 - y0) / cell) + 1,
      nz = Math.ceil((z1 - z0) / cell) + 1,
      v = new Float32Array(nx * ny * nz),
      id = new Int32Array(nx * ny * nz).fill(-1),
      pos = [],
      nor = [],
      col = [],
      uv = [],
      index = [];
    const at = (i, j, k) => (k * ny + j) * nx + i;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(x0 + i * cell, y0 + j * cell, z0 + k * cell);
    const e = cell * 0.4;
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let n = 0,
            px = 0,
            py = 0,
            pz = 0;
          for (let c = 0; c < 8; c++)
            for (let axis = 1; axis < 8; axis <<= 1) {
              if (c & axis) continue;
              const o = c | axis,
                a = v[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))],
                b = v[at(i + (o & 1), j + ((o >> 1) & 1), k + (o >> 2))];
              if (a < 0 === b < 0) continue;
              const t = a / (a - b);
              px += (c & 1) + (axis === 1 ? t : 0);
              py += ((c >> 1) & 1) + (axis === 2 ? t : 0);
              pz += (c >> 2) + (axis === 4 ? t : 0);
              n++;
            }
          if (!n) continue;
          let x = x0 + (i + px / n) * cell,
            y = y0 + (j + py / n) * cell,
            z = z0 + (k + pz / n) * cell;
          let gx, gy, gz, l;
          // Pull the vertex onto the true surface.
          for (let pass = 0; pass < 2; pass++) {
            gx = f(x + e, y, z) - f(x - e, y, z);
            gy = f(x, y + e, z) - f(x, y - e, z);
            gz = f(x, y, z + e) - f(x, y, z - e);
            l = 1 / (Math.hypot(gx, gy, gz) || 1);
            if (pass) break;
            const d = Math.max(-cell, Math.min(cell, f(x, y, z)));
            x -= gx * l * d;
            y -= gy * l * d;
            z -= gz * l * d;
          }
          id[at(i, j, k)] = pos.length / 3;
          pos.push(x, y, z);
          nor.push(gx * l, gy * l, gz * l);
          uv.push(x + z, y);
          col.push(...(colour ? colour(x, y, z, gx * l, gy * l, gz * l) : [1, 1, 1]));
        }
    const quad = (a, b, c, d, turn) => {
      if (Math.min(a, b, c, d) < 0) return;
      index.push(...(turn ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
    };
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const a = v[at(i, j, k)] < 0;
          if (a !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
          if (a !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a);
          if (a !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
        }
    const g = shape(pos, nor, uv, index);
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  }
}
// Cheap repeatable value noise for relief.
export function lumps(x, y, z) {
  const h = (i, j, k) => {
    let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    s = (t) => t * t * (3 - 2 * t),
    u = s(x - i),
    v = s(y - j),
    w = s(z - k);
  const q = (c) => lerp(lerp(h(i, j, c), h(i + 1, j, c), u), lerp(h(i, j + 1, c), h(i + 1, j + 1, c), u), v);
  return lerp(q(k), q(k + 1), w) * 2 - 1;
}
export function dice(seed) {
  let s = seed % 2147483647 || 7;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  next();
  next();
  return Object.assign(next, { of: (list) => list[Math.floor(next() * list.length)], between: (a, b) => a + (b - a) * next() });
}

// ---- The one material -------------------------------------------------------------
const DETAIL = `
varying vec4 vLook;varying vec3 vAt,vFace;varying vec2 vGrain;uniform sampler2D prints;uniform float nightLight;uniform sampler2D streetMap;varying vec2 vPlace;
float kHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float kNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(kHash(i),kHash(i+vec2(1,0)),f.x),mix(kHash(i+vec2(0,1)),kHash(i+vec2(1,1)),f.x),f.y);}
// Each octave is turned, so no grid shows through.
float kFbm(vec2 p){float a=kNoise(p);p=mat2(.8,.6,-.6,.8)*p*2.1+7.;float b=kNoise(p);p=mat2(.8,.6,-.6,.8)*p*2.05+3.;return a*.5+b*.3+kNoise(p)*.2;}
float kHeight=0.,kRough=0.,kThin=0.;vec3 kGlow=vec3(0.);`;
export function kitMaterial(prints = null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { prints: { value: prints }, nightLight: pavement.nightLight, streetMap: pavement.streetMap });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 look;varying vec4 vLook;varying vec3 vAt,vFace;varying vec2 vGrain,vPlace;\n#ifdef USE_INSTANCING\nattribute vec3 coat;\n#endif")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
 vLook=look;vAt=position;vFace=normal;vGrain=uv;
 vec4 place=vec4(position,1.);
 #ifdef USE_INSTANCING
 place=instanceMatrix*place;
 #endif
 vPlace=(modelMatrix*place).xz;
 #ifdef USE_INSTANCING
 if(abs(look.z*15.94-5.)<.3)vColor.rgb*=coat;
 vAt+=coat*7.;
 #endif`
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + DETAIL)
      .replace(
        "#include <color_fragment>",
        `
 diffuseColor.rgb*=vColor;
 int kind=int(floor(vLook.z*15.94+.5));
 vec3 N0=abs(normalize(vFace));float top=max(0.,vFace.y);
 vec2 q=N0.y>.62?vAt.xz:N0.x>N0.z?vAt.zy:vAt.xy;
 float away=length(vViewPosition),fine=1.-smoothstep(4.,16.,away);
 float blot=kFbm(q*1.6),grain=mix(.5,kNoise(q*62.),fine);
 if(kind==1){
  float pits=smoothstep(.66,.95,kNoise(q*27.+blot*3.))*fine,lichen=smoothstep(.56,.8,kFbm(q.yx*5.3+q*1.1+blot*2.));
  diffuseColor.rgb*=(.74+.52*blot)*(.9+.2*grain)*(1.-.3*pits);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.31,.2)*(.7+.6*blot),lichen*(.05+.3*top));
  diffuseColor.rgb*=1.-.35*(1.-top)*smoothstep(.55,.9,kNoise(vec2(q.x*5.,q.y*.5)));
  kHeight=(grain*.0016-pits*.004+blot*.01);kRough=(blot-.5)*.12;
 }else if(kind==2){
  float ring=kNoise(vec2(vGrain.x*1.7,vGrain.y*70.+4.*kNoise(vGrain*vec2(1.1,9.)))),wear=kNoise(vGrain*vec2(3.,17.));
  diffuseColor.rgb*=mix(1.,.62+.62*ring,.35+.65*fine)*(.85+.3*wear);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.36,.45,.19)))*vec3(1.05,1.,.93),.35*top*blot+.12);
  kHeight=ring*.0016;kRough=(ring-.5)*.2;
 }else if(kind==3){
  float clod=kFbm(q*7.),crumb=kNoise(q*31.);
  diffuseColor.rgb*=(.5+.75*clod)*(.75+.5*crumb);kHeight=clod*.03+crumb*.008*fine;
 }else if(kind==4){
  float plate=kNoise(vec2(q.x*13.,q.y*3.1)+2.*blot),crack=smoothstep(.5,.2,abs(plate-.5)*2.6);
  diffuseColor.rgb*=(.75+.55*blot)*(1.-.34*crack)*(.86+.28*grain);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.17,.05),smoothstep(.5,.8,blot)*(.08+.26*top));
  kHeight=-crack*.012+grain*.002;
 }else if(kind==6){
  kGlow=diffuseColor.rgb*(.22+7.*nightLight);diffuseColor.rgb*=.8;
 }else if(kind==7){
  // Packed small leaves: the nearest of a scatter of points, each its own tone.
  float best=9.,leaf=0.;vec2 g=q*24.,o=floor(g);
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 c=o+vec2(a,b);float r=kHash(c),d=length((g-c-vec2(r,kHash(c+9.1)))*vec2(1.,.7+r*.7));if(d<best){best=d;leaf=r;}}
  diffuseColor.rgb*=mix(.8,(.45+.9*leaf)*(1.15-.8*best),fine)*(.8+.4*blot);
  kHeight=-best*.012*fine;kThin=.6;
 }else if(kind==8){
  vec2 w=vGrain*900.;diffuseColor.rgb*=1.-.1*fine*(sin(w.x)*sin(w.y)*.5+.5);
  diffuseColor.rgb*=.9+.2*blot;kThin=.55;
 }else if(kind==10){
  vec4 ink=texture2D(prints,vGrain);diffuseColor.rgb*=ink.rgb;kGlow=diffuseColor.rgb*nightLight*.35;
 }else{
  float dust=smoothstep(.35,.8,blot);
  diffuseColor.rgb*=.93+.14*grain*(1.-vLook.y)+.05*(blot-.5);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.3,.25),(.1+.16*dust)*top*top*(1.-.5*vLook.y));
  kRough=(dust-.4)*.16+.1*top*dust;
 }
 // Splash and dust from the ground up.
 float dirt=vLook.w*smoothstep(.2,.8,blot+vLook.w*.5);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.13,.09),dirt*(kind==3?0.:kind==7?.2:.62));kRough+=dirt*.3;
 // What the lamps throw on it, from the same field that lights the ground and the walls.
 kGlow+=diffuseColor.rgb*vec3(1.,.55,.23)*texture2D(streetMap,(vPlace+vFace.xz*1.2)/672.+.5).g*nightLight*.8*(.75-.25*vFace.y);`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(vLook.x+kRough,.06,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=vLook.y;")
      .replace(
        "#include <normal_fragment_maps>",
        `if(kHeight!=0.){
  vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);
  float det=dot(sx,r1),hx=dFdx(kHeight),hy=dFdy(kHeight);
  vec3 g=sign(det)*(hx*r1+hy*r2);
  normal=normalize(abs(det)*normal-g*(1.-smoothstep(9.,28.,away)));
 }`
      )
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=kGlow;")
      .replace(
        "#include <lights_fragment_begin>",
        `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
 if(kThin>0.)reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*diffuseColor.rgb*kThin*max(0.,-dot(geometryNormal,directLight.direction));
#endif`
      );
  };
  m.customProgramCacheKey = () => "park-kit";
  return m;
}
