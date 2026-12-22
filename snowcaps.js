import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";

// Snow with a thickness. Rails, benches, parapets, plinths, bins and counters are
// all flat tops somewhere in the merged city. Find each one, lay a pillow on it
// with a rounded rim, and let the shader raise it as the snow comes down.
const TALLEST = 3.4, // metres above the ground: higher tops are never seen from the chair
  DEEP = 0.06,
  STEP = 0.45, // longest edge, so that rims can waver
  BLOCK = 48,
  SEEN = 75;
const mix = (a, b, t) => a + (b - a) * t;
const dice = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, z) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = (x - i) ** 2 * (3 - 2 * (x - i)),
    v = (z - j) ** 2 * (3 - 2 * (z - j));
  return mix(mix(dice(i, j), dice(i + 1, j), u), mix(dice(i, j + 1), dice(i + 1, j + 1), u), v);
}

// Corners of every triangle of a mesh that lies flat, low enough and off the ground.
function* tops(mesh) {
  const { index, attributes } = mesh.geometry,
    p = attributes.position,
    m = mesh.matrixWorld.elements,
    n = index?.count ?? p.count,
    out = [],
    v = new Float64Array(9);
  for (let i = 0; i < n; i += 3) {
    if (i % 9000 === 0) yield;
    for (let k = 0; k < 3; k++) {
      const a = index ? index.getX(i + k) : i + k,
        x = p.getX(a),
        y = p.getY(a),
        z = p.getZ(a);
      v[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      v[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      v[k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    const ax = v[3] - v[0], ay = v[4] - v[1], az = v[5] - v[2],
      bx = v[6] - v[0], by = v[7] - v[1], bz = v[8] - v[2],
      ny = az * bx - ax * bz;
    if (ny < 2e-5) continue;
    const nx = ay * bz - az * by,
      nz = ax * by - ay * bx;
    if (ny < 0.93 * Math.hypot(nx, ny, nz) || Math.abs(v[0]) > 226 || v[2] < -236 || v[2] > 306) continue;
    const high = v[1] - groundHeight(v[0], v[2]);
    if (high > 0.16 && high < TALLEST) out.push(...v);
  }
  return out;
}

// Shared corners make neighbours of triangles, and neighbours make one patch.
function* weld(soup) {
  const known = new Map(),
    points = [],
    faces = [];
  for (let i = 0; i < soup.length; i += 3) {
    if (i % 6000 === 0) yield;
    const key = Math.round(soup[i] * 400) + "," + Math.round(soup[i + 1] * 400) + "," + Math.round(soup[i + 2] * 400);
    let at = known.get(key);
    if (at === undefined) known.set(key, (at = points.push([soup[i], soup[i + 1], soup[i + 2]]) - 1));
    faces.push(at);
  }
  const root = points.map((_, i) => i),
    find = (i) => {
      while (root[i] !== i) i = root[i] = root[root[i]];
      return i;
    };
  for (let i = 0; i < faces.length; i += 3) {
    if (i % 9000 === 0) yield;
    root[find(faces[i])] = find(faces[i + 1]);
    root[find(faces[i + 1])] = find(faces[i + 2]);
  }
  const patches = new Map();
  for (let i = 0; i < faces.length; i += 3) {
    if (i % 9000 === 0) yield;
    const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]];
    if (a === b || b === c || c === a) continue;
    const r = find(a);
    if (!patches.has(r)) patches.set(r, []);
    patches.get(r).push([a, b, c]);
  }
  return { points, patches: [...patches.values()] };
}
// Halve long edges. Whether an edge is cut depends on the edge alone, so both sides agree.
function refine(points, faces) {
  for (let pass = 0; pass < 7; pass++) {
    const mids = new Map(),
      next = [];
    const cut = (a, b) => {
      const p = points[a],
        q = points[b];
      if (Math.hypot(p[0] - q[0], p[2] - q[2]) <= STEP) return -1;
      const key = a < b ? a + "," + b : b + "," + a;
      if (!mids.has(key)) mids.set(key, points.push(p.map((v, k) => (v + q[k]) / 2)) - 1);
      return mids.get(key);
    };
    for (let [a, b, c] of faces) {
      let ab = cut(a, b), bc = cut(b, c), ca = cut(c, a);
      const cuts = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!cuts) next.push([a, b, c]);
      else if (cuts === 3) next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
      else {
        // Turn it until the first edge is cut, and with two cuts the last one is not.
        while (ab < 0 || (cuts === 2 && ca >= 0)) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
        if (cuts === 1) next.push([a, ab, c], [ab, b, c]);
        else next.push([ab, b, bc], [a, ab, bc], [a, bc, c]);
      }
    }
    faces = next;
    if (!mids.size) break;
  }
  return faces;
}

// Seen from above. Whole roofs and terraces are out of sight or underfoot, and
// would take most of a second to cut up.
const spread = (points, faces) =>
  faces.reduce((sum, f) => {
    const [p, q, r] = f.map((i) => points[i]);
    return sum + Math.abs((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) / 2;
  }, 0);

// `out` collects position, normal and rise of one block.
function pillow(points, faces, out) {
  let area = 0,
    rim = 0;
  const edges = new Map(),
    ways = new Map();
  for (const f of faces) {
    const [p, q, r] = f.map((i) => points[i]);
    area += ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) / 2;
    for (let k = 0; k < 3; k++) edges.set(f[k] + "," + f[(k + 1) % 3], [f[k], f[(k + 1) % 3]]);
  }
  for (const [key, [a, b]] of edges) {
    if (edges.has(b + "," + a)) {
      edges.delete(key);
      edges.delete(b + "," + a);
    }
  }
  for (const [a, b] of edges.values()) rim += Math.hypot(points[a][0] - points[b][0], points[a][2] - points[b][2]);
  // Slivers hold nothing.
  const half = area / Math.max(0.01, rim);
  if (half < 0.035) return;
  const inset = Math.min(0.075, half * 0.8),
    rise = Math.min(DEEP, 0.012 + inset * 0.8);
  for (const [a, b] of edges.values()) {
    const p = points[a], q = points[b],
      l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1,
      n = [-(q[2] - p[2]) / l, (q[0] - p[0]) / l];
    for (const i of [a, b]) {
      const w = ways.get(i) ?? [0, 0];
      w[0] += n[0];
      w[1] += n[1];
      ways.set(i, w);
    }
  }
  const ring = (i, level) => {
    const p = points[i],
      w = ways.get(i),
      waver = noise(p[0] * 3.1 + 7, p[2] * 3.1) * 0.65 + noise(p[0] * 9, p[2] * 9) * 0.35,
      lump = rise * (0.6 + 0.8 * waver);
    let x = p[0], z = p[2], nx = 0, ny = 1, nz = 0;
    if (w) {
      const l = Math.hypot(...w) || 1,
        ox = w[0] / l, oz = w[1] / l,
        back = [-0.006, 0.3, 1][level] * inset * (level ? 0.65 + 0.7 * waver : 1),
        tilt = [0.95, 0.6, 0.12][level];
      x -= ox * back;
      z -= oz * back;
      nx = ox * tilt;
      nz = oz * tilt;
      ny = Math.sqrt(1 - tilt * tilt);
    }
    out.position.push(x, p[1], z);
    out.normal.push(nx, ny, nz);
    out.rise.push(lump * (w ? [0, 0.68, 1][level] : 1.08));
    return out.count++;
  };
  const rings = [new Map(), new Map(), new Map()],
    at = (i, level) => {
      if (!ways.has(i)) level = 2;
      if (!rings[level].has(i)) rings[level].set(i, ring(i, level));
      return rings[level].get(i);
    };
  for (const f of faces) out.index.push(...f.map((i) => at(i, 2)));
  for (const [a, b] of edges.values())
    for (let k = 0; k < 2; k++) out.index.push(at(a, k), at(b, k), at(b, k + 1), at(a, k), at(b, k + 1), at(a, k + 1));
}

export function capMaterial(raised, { glsl: reach, ...roofs }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.93, name: "snow caps" });
  m.defines = { ...m.defines, SNOW_CAP: "" };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { snowRaised: raised, ...roofs });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float rise;uniform float snowRaised;uniform highp sampler2D snowRoof;uniform vec4 snowPlot;\n" + reach.replace("snowReach(", "snowReachAt("))
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed=position;
 float fill=smoothstep(.12,1.,snowRaised*snowReachAt(position));
 transformed.y+=rise*fill-.016*(1.-smoothstep(0.,.2,fill));`
      );
  };
  m.customProgramCacheKey = () => "snow-caps";
  return m;
}

// Work through the city a little at a time. `sources` are meshes that stand still.
export function* buildCaps(sources, material, parent) {
  const blocks = new Map();
  for (const mesh of sources) {
    const soup = yield* tops(mesh);
    if (!soup.length) continue;
    const { points, patches } = yield* weld(soup);
    yield;
    let n = 0;
    for (const patch of patches) {
      // Carved and rounded tops are fine enough as they are: paint does them.
      if (patch.length > 40 || spread(points, patch) > 70) continue;
      const [x, , z] = points[patch[0][0]],
        key = Math.floor(x / BLOCK) + "," + Math.floor(z / BLOCK);
      if (!blocks.has(key)) blocks.set(key, { position: [], normal: [], rise: [], index: [], count: 0 });
      pillow(points, refine(points, patch), blocks.get(key));
      if (++n % 8 === 0) yield;
    }
  }
  for (const b of blocks.values()) {
    if (!b.count) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(b.normal, 3));
    g.setAttribute("rise", new THREE.Float32BufferAttribute(b.rise, 1));
    g.setIndex(b.index);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.name = "snow caps";
    parent.add(mesh);
    yield;
  }
}
// Far caps are thinner than a pixel: the white paint below them is enough.
export function showCaps(parent, eye, any) {
  for (const mesh of parent.children) {
    const { center, radius } = mesh.geometry.boundingSphere;
    mesh.visible = any && Math.hypot(center.x - eye.x, center.z - eye.z) < SEEN + radius;
  }
}
