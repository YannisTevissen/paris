import * as THREE from "./vendor/three.module.js";
// The ray-traced photo mode copies the scene, and knows nothing of instances, texture layers or
// shaders of our own. Things that use those say here what a plain copy of them is made of. It is
// put together only when a picture is taken.
export function sitsAs(mesh, make) {
  mesh.clone = () => {
    const plain = new THREE.Group(),
      sheets = new Sheets();
    make(sheets);
    plain.add(...sheets.build());
    return plain;
  };
}

// Too small to miss, or already part of someone else's copy.
export function sitsOut(mesh) {
  mesh.clone = () => new THREE.Object3D();
}

// Triangles sorted by the material they need.
class Sheets {
  constructor() {
    this.lists = new Map();
  }
  // `of(i)` gives a corner its place, normal, texture position and colour.
  triangle(material, corners, of) {
    let list = this.lists.get(material);
    if (!list) this.lists.set(material, (list = { position: [], normal: [], uv: [], color: [] }));
    for (const i of corners) {
      const [p, n, uv, c] = of(i);
      list.position.push(...p);
      list.normal.push(...n);
      list.uv.push(...uv);
      list.color.push(...c);
    }
  }
  geometry(source, material, of) {
    const index = source.index.array;
    for (let t = 0; t < index.length; t += 3) this.triangle(material(index[t]), [index[t], index[t + 1], index[t + 2]], of);
  }
  build() {
    return [...this.lists].map(([material, list]) => {
      const g = new THREE.BufferGeometry();
      for (const [name, values] of Object.entries(list)) g.setAttribute(name, new THREE.Float32BufferAttribute(values, name === "uv" ? 2 : 3));
      return new THREE.Mesh(g, material);
    });
  }
}

// One layer of a texture stack as a picture of its own. `ink` keeps only its outline.
export function layerOf(stack, layer, ink = false) {
  const { data, width, height } = stack.image,
    size = width * height * 4,
    own = data.slice(layer * size, (layer + 1) * size);
  if (ink) for (let i = 0; i < size; i += 4) own.fill(255, i, i + 3);
  const t = new THREE.DataTexture(own, width, height);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.colorSpace = ink ? THREE.NoColorSpace : stack.colorSpace;
  t.needsUpdate = true;
  return t;
}
export function cutOut(map, roughness) {
  return new THREE.MeshStandardMaterial({ map, roughness, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true });
}

// A house front as the eye sums it up from across the river: one window to a bay.
export function windowMap() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 96;
  const g = c.getContext("2d"),
    fill = (colour, x, y, w, h) => {
      g.fillStyle = colour;
      g.fillRect(x, y, w, h);
    };
  fill("#fff", 0, 0, 64, 96);
  fill("#cfccc6", 0, 0, 64, 5);
  fill("#3a3f43", 20, 19, 24, 68);
  fill("#c9c6bd", 31, 19, 2, 68);
  fill("#24272a", 17, 66, 30, 3);
  fill("#4a4e50", 17, 69, 30, 18);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// There is no haze in the photo, so far things carry theirs with them.
const AIR = [0.5, 0.58, 0.66];
export const aired = (colour, distance) => {
  const k = 1 - Math.exp(-distance * 0.00045);
  return colour.map((v, i) => v * (1 - k) + AIR[i] * k);
};
