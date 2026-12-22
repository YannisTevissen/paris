import * as THREE from "./vendor/three.module.js";
import { KIND } from "./masonry.js";
import { ROOM } from "./glass.js";
import { shopRooms } from "./shops.js";
import { pavement } from "./pavement.js";

// Photo mode traces rays with the standard materials only, so the houses' own shaders
// do not run there. For the picture each mesh is sorted into plain materials, with
// painted joints, seams and sashes in place of the computed ones.
const PX = 512;
const paint = (metres, draw) => {
  const c = document.createElement("canvas");
  c.width = c.height = PX;
  const g = c.getContext("2d");
  let seed = 7;
  draw(g, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metres[0], 1 / metres[1]);
  return t;
};
const grey = (v) => `rgb(${v},${v},${v})`;
// Staggered courses of w by h metres; `joint` is the width of the gap in metres.
const courses = (cols, rows, w, h, joint, vary, dark = 120) =>
  paint([cols * w, rows * h], (g, rnd) => {
    g.fillStyle = grey(dark);
    g.fillRect(0, 0, PX, PX);
    const W = PX / cols,
      H = PX / rows,
      jx = Math.max(1, (joint / w) * W),
      jy = Math.max(1, (joint / h) * H);
    for (let r = 0; r < rows; r++)
      for (let c = -1; c < cols; c++) {
        g.fillStyle = grey(Math.round(250 - vary * rnd()));
        const x = (c + (r % 2) / 2) * W;
        g.fillRect(x + jx / 2, r * H + jy / 2, W - jx, H - jy);
        if (c < 0) g.fillRect(x + PX + jx / 2, r * H + jy / 2, W - jx, H - jy);
      }
    weather(g, rnd);
  });
const weather = (g, rnd) => {
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(70,60,45,${0.05 * rnd()})`;
    g.fillRect(rnd() * PX, rnd() * PX, 4 + 40 * rnd(), 4 + 26 * rnd());
  }
};
const plain = () =>
  paint([3, 3], (g, rnd) => {
    g.fillStyle = grey(245);
    g.fillRect(0, 0, PX, PX);
    weather(g, rnd);
  });
const seams = () =>
  paint([2.08, 2.08], (g, rnd) => {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = grey(Math.round(215 + 35 * rnd()));
      g.fillRect((i * PX) / 4, 0, PX / 4, PX);
      g.fillStyle = grey(110);
      g.fillRect((i * PX) / 4, 0, 5, PX);
    }
  });
// One window: glass, curtains at the sides, and white joinery the paint then tints.
const sash = (cols, rows, curtains) =>
  paint([1, 1], (g) => {
    g.fillStyle = "#20262b";
    g.fillRect(0, 0, PX, PX);
    if (curtains)
      for (let i = 0; i < 22; i++) {
        const v = 120 + 50 * Math.sin(i * 2.1);
        g.fillStyle = grey(Math.round(v));
        for (const x of [i * 8, PX - 8 - i * 8]) g.fillRect(x, 0, 8, PX);
      }
    g.fillStyle = "#ffffff";
    const bar = (x, y, w, h) => g.fillRect(x * PX, y * PX, w * PX, h * PX);
    for (const [x, y, w, h] of [[0, 0, 0.06, 1], [0.94, 0, 0.06, 1], [0, 0, 1, 0.035], [0, 0.94, 1, 0.06]]) bar(x, y, w, h);
    for (let i = 1; i < cols; i++) bar(i / cols - 0.03, 0, 0.06, 1);
    for (let i = 1; i < rows; i++) bar(0, i / rows - 0.011, 1, 0.022);
  });
let looks = null;
function materials() {
  const m = (map, more) => new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.9, ...more }),
    warm = { emissive: new THREE.Color("#ffb468") };
  const even = plain(),
    rooms = shopRooms();
  return {
    [KIND.wall]: m(courses(4, 10, 0.98, 0.385, 0.009, 34)),
    [KIND.bossage]: m(courses(3, 6, 1.18, 0.52, 0.034, 20, 95)),
    [KIND.panel]: m(courses(2, 4, 2.02, 1.35, 0.008, 16)),
    [KIND.brick]: m(courses(8, 24, 0.226, 0.067, 0.011, 90, 190)),
    [KIND.slate]: m(courses(10, 16, 0.21, 0.125, 0.006, 90, 60), { roughness: 0.55 }),
    [KIND.zinc]: m(seams(), { roughness: 0.5, metalness: 0.35 }),
    [KIND.paint]: m(even, { roughness: 0.45 }),
    [KIND.bronze]: m(even, { roughness: 0.4 }),
    [KIND.iron]: m(even, { roughness: 0.6, metalness: 0.35 }),
    [KIND.brass]: m(even, { roughness: 0.35, metalness: 1 }),
    stone: m(even),
    window: m(sash(2, 3, true), { roughness: 0.08 }),
    lit: m(sash(2, 3, true), { roughness: 0.08, ...warm }),
    hall: m(sash(3, 4, false), { roughness: 0.08 }),
    shop: m(rooms, { roughness: 0.08, emissive: new THREE.Color("#ffd9a8"), emissiveMap: rooms }),
  };
}
// The ray tracer pours every mesh of the scene into one set of buffers and trusts them
// to be laid out alike; one that is not spoils the picture or stops it.
const PARTS = { position: 3, normal: 3, uv: 2, color: 4 };
export function even(geometry) {
  const odd = Object.keys(PARTS).filter((name) => {
    const a = geometry.attributes[name];
    return a && (a.itemSize !== PARTS[name] || a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array));
  });
  if (!odd.length) return geometry;
  const g = new THREE.BufferGeometry();
  Object.assign(g, { index: geometry.index, groups: geometry.groups, morphAttributes: geometry.morphAttributes, drawRange: geometry.drawRange });
  Object.assign(g.attributes, geometry.attributes);
  for (const name of odd) {
    const from = geometry.attributes[name],
      n = PARTS[name],
      to = new Float32Array(from.count * n);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < n; k++) to[i * n + k] = k < from.itemSize ? from.getComponent(i, k) : 1;
    g.setAttribute(name, new THREE.BufferAttribute(to, n));
  }
  return g;
}
// Collects whole quads for one material.
class Pile {
  constructor() {
    this.data = { position: [], normal: [], color: [], uv: [] };
  }
  take(from, v, rgb, uv) {
    const { position, normal, color } = this.data;
    for (let i = v; i < v + 4; i++) {
      position.push(from.position.getX(i), from.position.getY(i), from.position.getZ(i));
      normal.push(from.normal.getX(i), from.normal.getY(i), from.normal.getZ(i));
      // The shaders store colours as square roots.
      if (rgb) color.push(rgb.getX(i) ** 2, rgb.getY(i) ** 2, rgb.getZ(i) ** 2, 1);
      else color.push(1, 1, 1, 1);
      this.data.uv.push(...uv(i));
    }
  }
  mesh(material) {
    const g = new THREE.BufferGeometry(),
      quads = this.data.position.length / 12,
      index = new Uint32Array(quads * 6);
    for (const [name, list] of Object.entries(this.data)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, PARTS[name]));
    for (let q = 0; q < quads; q++) index.set([0, 1, 2, 0, 2, 3].map((c) => q * 4 + c), q * 6);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return new THREE.Mesh(g, material);
  }
}
// The still version of one mesh of houses: only what is drawn at the moment, since the
// ray tracer reads whole buffers.
export function still(mesh) {
  const { attributes: a, index, drawRange } = mesh.geometry;
  if (!a.kind && !a.pane) {
    const copy = mesh.clone();
    copy.geometry = even(mesh.geometry);
    copy.geometry.setIndex(new THREE.BufferAttribute(index.array.slice(0, Math.min(index.count, drawRange.count)), 1));
    copy.geometry.setDrawRange(0, Infinity);
    return [copy];
  }
  looks ??= materials();
  const night = pavement.nightLight.value;
  looks.lit.emissiveIntensity = 0.7 * night;
  looks.shop.emissiveIntensity = 0.35 + 0.5 * night;
  // The back wall of each trade, from the sheet the glass shader reads: four by four cells.
  const backdrop = (k) => {
      const type = Math.round(a.lit.getZ(k) * 255),
        u = (a.uv.getX(k) + a.pane.getX(k)) / Math.max(3.6, a.room.getY(k)),
        v = (a.uv.getY(k) + a.pane.getY(k)) / Math.max(2.9, a.room.getZ(k));
      return [((type % 4) + Math.min(0.996, Math.max(0.004, u))) / 4, (3 - 2 * Math.floor(type / 4) + Math.min(0.99, Math.max(0.01, v))) / 4];
    },
    metres = (k) => [a.uv.getX(k), a.uv.getY(k)],
    share = (k) => [a.uv.getX(k) / a.pane.getZ(k), a.uv.getY(k) / a.pane.getW(k)];
  const piles = new Map(),
    end = Math.min(index.count, drawRange.count);
  for (let i = 0; i < end; i += 6) {
    const v = index.getX(i);
    let look;
    if (a.kind) {
      const kind = Math.round(a.kind.getX(v) * 255);
      look = looks[kind] ? kind : "stone";
    } else {
      const room = a.room.getW(v);
      look = room === ROOM.shop ? "shop" : room === ROOM.hall ? "hall" : a.lit.getX(v) > 0.5 ? "lit" : "window";
    }
    if (!piles.has(look)) piles.set(look, new Pile());
    piles.get(look).take(a, v, look === "shop" ? null : a.kind ? a.color : a.paint, look === "shop" ? backdrop : a.kind ? metres : share);
  }
  return [...piles].map(([look, pile]) => pile.mesh(looks[look]));
}
