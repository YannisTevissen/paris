import * as THREE from "./vendor/three.module.js";
import { mirrored, loose } from "./carsurf.js";

// What a part is made of. Colours are stored as square roots in eight bits, so
// near-black plastics keep their differences.
const look = (hex, rough, metal = 0) => ({ c: new THREE.Color(hex), rough, metal, kind: 0 });
export const FINISH = {
  plastic: look("#17181a", 0.62),
  gloss: look("#07080a", 0.1),
  glazing: look("#1b242a", 0.07),
  rubber: look("#121314", 0.8),
  tyre: look("#1a1a1b", 0.86),
  void: look("#030303", 1),
  tub: look("#141517", 0.92),
  cloth: look("#25272b", 0.93),
  chrome: look("#cfd3d6", 0.14, 1),
  satin: look("#8d9296", 0.36, 1),
  alloy: look("#b4b8bb", 0.3, 0.9),
  graphite: look("#5a5e62", 0.34, 0.85),
  steel: look("#6d6a66", 0.42, 1),
  cast: look("#4b4643", 0.7, 0.5),
  bowl: look("#5c6166", 0.2, 0.9),
  mirror: look("#e6eaee", 0.03, 1),
  skin: look("#b98468", 0.6),
  hair: look("#1d1511", 0.8),
  coat: look("#2c3440", 0.95),
  white: look("#d8d8d4", 0.4),
  seat: look("#2d4a63", 0.9),
  brass: look("#c89a2a", 0.4),
  jade: look("#5a8f86", 0.26),
};
// Printed plates read the picture atlas: `row` 255 is the car's own number.
export const printed = (row, rough = 0.38) => ({ kind: 1, row, rough, metal: 0 });
export const OWN_NUMBER = 255;

// Lens colours, and which circuit lights them: head, tail, brake, indicator.
const lens = (hex, head, tail, brake, turn) => ({ c: new THREE.Color(hex), wires: [head, tail, brake, turn] });
export const LENS = {
  day: lens("#c9ced2", 1, 0, 0, 0),
  beam: lens("#cfd8de", 0.8, 0, 0, 0),
  tail: lens("#b01210", 0, 1, 0.75, 0),
  brake: lens("#7d0a0a", 0, 0.12, 1, 0),
  turn: lens("#c96a12", 0, 0, 0, 1),
  free: lens("#27a552", 1, 0, 0, 0),
  frost: lens("#a3705c", 0, 0, 0, 0.9),
};
const tint = (hex, a) => ({ c: new THREE.Color(hex), a });
export const TINT = {
  window: tint("#0d1412", 0.52),
  privacy: tint("#07090a", 0.82),
  coach: tint("#0a100f", 0.7),
  cover: tint("#101418", 0.06),
};

// Collects a car's pieces per material and turns each pile into one geometry.
export class Kit {
  constructor() {
    this.piles = { paint: [], trim: [], glass: [], lens: [] };
    this.half = true;
  }
  put(name, tris, finish) {
    if (tris instanceof THREE.BufferGeometry) tris = loose(tris);
    this.piles[name].push([tris, finish]);
    if (this.half) this.piles[name].push([mirrored(tris), finish]);
    return this;
  }
  paint(tris) {
    return this.put("paint", tris);
  }
  trim(tris, finish) {
    return this.put("trim", tris, finish);
  }
  glass(tris, finish) {
    return this.put("glass", tris, finish);
  }
  lens(tris, finish) {
    return this.put("lens", tris, finish);
  }
  // Pieces that sit on one side only, or across the middle.
  once(fn) {
    this.half = false;
    fn();
    this.half = true;
  }
  copy() {
    const kit = new Kit();
    for (const name in this.piles) kit.piles[name] = [...this.piles[name]];
    return kit;
  }
  done() {
    const out = {};
    for (const [name, pile] of Object.entries(this.piles)) out[name] = geometry(pile, name);
    return out;
  }
}
const byte = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));
const root = (c) => [byte(Math.sqrt(c.r)), byte(Math.sqrt(c.g)), byte(Math.sqrt(c.b))];
const encode = {
  paint: () => [[], []],
  trim: (f, v) => (f.kind ? [[byte(v.u), byte(v.v), f.row, 255], [byte(f.rough), 0, 255, 0]] : [[...root(f.c), 255], [byte(f.rough), byte(f.metal), 0, 0]]),
  glass: (f) => [[...root(f.c), byte(f.a)], []],
  lens: (f) => [[...root(f.c), 255], f.wires.map(byte)],
};
function geometry(pile, name) {
  const pos = [],
    nor = [],
    tints = [],
    mats = [],
    index = [];
  for (const [tris, finish] of pile) {
    const seen = new Map();
    const put = (v) => {
      let i = seen.get(v);
      if (i === undefined) {
        seen.set(v, (i = pos.length / 3));
        pos.push(v.x, v.y, v.z);
        nor.push(v.nx, v.ny, v.nz);
        const [t, m] = encode[name](finish, v);
        tints.push(...t);
        mats.push(...m);
      }
      return i;
    };
    for (const [a, b, c] of tris) {
      const ux = b.x - a.x,
        uy = b.y - a.y,
        uz = b.z - a.z,
        vx = c.x - a.x,
        vy = c.y - a.y,
        vz = c.z - a.z;
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      if (x * x + y * y + z * z < 1e-14) continue;
      // Wind every triangle to face the way its normals do.
      const out = x * (a.nx + b.nx + c.nx) + y * (a.ny + b.ny + c.ny) + z * (a.nz + b.nz + c.nz) >= 0;
      index.push(put(a), ...(out ? [put(b), put(c)] : [put(c), put(b)]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(Int16Array.from(nor, (v) => Math.round(v * 32767)), 3, true));
  if (tints.length) g.setAttribute("tint", new THREE.BufferAttribute(Uint8Array.from(tints), 4, true));
  if (mats.length) g.setAttribute("mat", new THREE.BufferAttribute(Uint8Array.from(mats), 4, true));
  g.setIndex(index);
  return g;
}

// ---- small shapes -------------------------------------------------------
const pow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
// A cushion: half sizes along x, y, z; `n` squares it off.
export function pillow(hx, hy, hz, { n = 3, around = 12, rings = 8, bend } = {}) {
  const pos = [],
    index = [];
  for (let j = 0; j <= rings; j++) {
    const p = (j / rings) * Math.PI,
      r = pow(Math.sin(p), 2 / n);
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2,
        v = [hx * r * pow(Math.cos(a), 2 / n), hy * pow(Math.cos(p), 2 / n), hz * r * pow(Math.sin(a), 2 / n)];
      bend?.(v);
      pos.push(...v);
      if (j < rings) {
        const k = j * around + i,
          l = j * around + ((i + 1) % around);
        index.push(k, l, k + around, l, l + around, k + around);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
export const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
// Lathe about the axle (z) from [radius, z] pairs.
export const turned = (points, seg) =>
  new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), seg).rotateX(Math.PI / 2);
// A strip of metal through points, w wide and h high.
export function rod(points, r, sides = 5) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(path, Math.max(1, points.length * 2 - 2), r, sides, false);
}
// A flat printed panel facing +x, w wide and h high, its picture upright.
export function panel(x, y, z, w, h, facing = 1, lean = 0) {
  const v = (u, t) => {
    const s = (t - 0.5) * h;
    return { x: x + s * lean, y: y + s, z: z - facing * (u - 0.5) * w, nx: facing, ny: 0, nz: 0, u, v: t };
  };
  const [a, b, c, d] = [v(0, 0), v(1, 0), v(1, 1), v(0, 1)];
  return [
    [a, b, c],
    [a, c, d],
  ];
}
