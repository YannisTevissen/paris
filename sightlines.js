import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";
import { contactAt } from "./contacts.js";

// What the camera knows about the city.
// Once everything stands, the scene itself is turned into a rough model: for
// every 25 cm square of ground one 32 bit word, one bit per slice of height.
// Two such models, really. `mass` holds what stops a camera: walls, kiosks,
// statues, parked cars. `veil`, twice as coarse, holds what only gets in the
// way: leaves, lamp posts, signs. A look along a line is then a few dozen array
// reads, whatever the city is made of and whoever built it.
const CELL = 0.25,
  X0 = -236,
  Z0 = -246,
  WIDE = 1888, // cells
  DEEP = 2248,
  BLOCK = 4, // metres: heights are counted from the lowest ground of a block
  BW = (WIDE * CELL) / BLOCK,
  BD = (DEEP * CELL) / BLOCK,
  LOW = 2, // metres: a camera looks over anything lower than this
  ROUGH = 0.34, // whatever lies lower than this is ground
  TOP = 13, // metres: no lens ever gets this high
  RING = 5, // cells: a slender thing has nothing at this distance round it
  RIM = 0.5; // metres: width of the rings of a tree crown
const VW = WIDE / 2,
  VD = DEEP / 2;
// Slices are 25 cm up to 6 m, where the lens lives, then 1 m up to 14.
const { clamp } = THREE.MathUtils;
const slice = (h) => (h < 0 ? 0 : h < 6 ? h * 4 : h < 14 ? h + 18 : 31);

export class Sightlines {
  constructor() {
    this.mass = new Uint32Array(WIDE * DEEP);
    this.veil = new Uint32Array(VW * VD);
    this.posts = [];
    this.people = [];
    this.floor = new Float32Array(BW * BD);
    this.crest = new Float32Array(BW * BD);
    for (let j = 0; j < BD; j++)
      for (let i = 0; i < BW; i++) {
        let low = Infinity,
          high = -Infinity;
        for (let k = 0; k < 9; k++) {
          const y = groundHeight(X0 + (i + (k % 3) * 0.499) * BLOCK, Z0 + (j + Math.floor(k / 3) * 0.499) * BLOCK);
          low = Math.min(low, y);
          high = Math.max(high, y);
        }
        this.floor[j * BW + i] = low - 0.1;
        this.crest[j * BW + i] = high + 0.5;
      }
  }

  // ---- Looking ----

  // One word for a place: the bit of the layer that holds height y.
  bit(x, y, z) {
    return 1 << slice(y - this.floor[(((z - Z0) / BLOCK) | 0) * BW + (((x - X0) / BLOCK) | 0)]);
  }
  // The ground counts too, where it rises: steps, banks, the metro stairs.
  solid(x, y, z) {
    const i = ((x - X0) / CELL) | 0,
      j = ((z - Z0) / CELL) | 0;
    if (i < 1 || j < 1 || i >= WIDE || j >= DEEP) return false;
    if (y < this.crest[((j * CELL) / BLOCK | 0) * BW + ((i * CELL) / BLOCK | 0)] && y < groundHeight(x, z) + 0.1) return true;
    return (this.mass[j * WIDE + i] & this.bit(x, y, z)) !== 0;
  }
  leafy(x, y, z) {
    const i = ((x - X0) / CELL / 2) | 0,
      j = ((z - Z0) / CELL / 2) | 0;
    return i > 0 && j > 0 && i < VW && j < VD && (this.veil[j * VW + i] & this.bit(x, y, z)) !== 0;
  }
  // Is there a hand's breadth of air all round the lens?
  roomy(x, y, z) {
    const bits = this.bit(x, y - 0.22, z) | this.bit(x, y + 0.22, z),
      i = ((x - X0) / CELL) | 0,
      j = ((z - Z0) / CELL) | 0;
    if (i < 1 || j < 1 || i > WIDE - 2 || j > DEEP - 2) return true;
    const { mass } = this;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (mass[b * WIDE + a] & bits) return false;
    return true;
  }
  // How much of the way from the rider to the lens a camera can go, 0 to 1. A
  // `slim` look asks for no room beside the line.
  reach(a, b, slim) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      step = 0.2 / Math.max(0.2, Math.hypot(dx, dy, dz));
    let t = 0;
    // Something may touch the rider: that is not between him and the lens.
    while (t < 3 * step && this.solid(a.x + dx * t, a.y + dy * t, a.z + dz * t)) t += step;
    while (t < 1 && !this.solid(a.x + dx * t, a.y + dy * t, a.z + dz * t)) t += step;
    const clear = (t = t >= 1 ? 1 : t - step);
    while (!slim && t > 0 && !this.roomy(a.x + dx * t, a.y + dy * t, a.z + dz * t)) t -= step * 0.25;
    // Along a wall that he touches there is no room anywhere: better close to the
    // stone than close to him, if never quite as good as free.
    return t < 3 * step ? Math.max(0, Math.min(clear, 0.96)) : t;
  }
  // The top of what is low enough here to look over: a car, a bench, a hedge.
  // Beside a wall, or with nothing there, that is the ground.
  top(x, z, ground = groundHeight(x, z)) {
    const i = ((x - X0) / CELL) | 0,
      j = ((z - Z0) / CELL) | 0,
      word = i > 0 && j > 0 && i < WIDE && j < DEEP ? this.mass[j * WIDE + i] : 0;
    if (!word) return ground;
    const floor = this.floor[((j * CELL) / BLOCK | 0) * BW + ((i * CELL) / BLOCK | 0)],
      low = slice(ground + LOW - floor) | 0,
      here = word & ((1 << low) - 1);
    return !here || word & (7 << low) ? ground : Math.max(ground, floor + (32 - Math.clz32(here)) * CELL);
  }
  // How far one can go straight up from here, up to `most`.
  headroom(x, y, z, most) {
    let h = 0;
    while (h < most && this.roomy(x, y + h + 0.25, z)) h += 0.25;
    return h;
  }
  // Metres of leaves, signs and the like on the way from a to b.
  thickness(ax, ay, az, bx, by, bz) {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      length = Math.hypot(dx, dy, dz),
      n = Math.max(1, Math.ceil(length / 0.5));
    let met = 0;
    for (let i = 0; i <= n; i++) if (this.leafy(ax + (dx * i) / n, ay + (dy * i) / n, az + (dz * i) / n)) met++;
    return (met * length) / (n + 1);
  }

  // ---- Taking stock ----

  // Walk the finished scene. Merged by material as it is, one mesh may hold
  // every lamp post in town, so what is slender is judged material by material:
  // sketched on a sheet of its own first, then poured into one of the models.
  // Returns the materials that should make way in front of the rider: the slender
  // ones, and all that lives or moves, but not himself.
  survey(scene, obstacles, crowns, rider) {
    const pieces = new Map(),
      maybe = [],
      firm = new Set();
    rider.traverse((o) => o.isMesh && firm.add(o.material));
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (firm.has(o.material) || !standing(o, scene)) return;
      if (!pieces.has(o.material)) pieces.set(o.material, []);
      pieces.get(o.material).push(o);
    });
    for (const [material, meshes] of pieces) {
      for (const o of meshes) this.trace(o);
      // Told so where it was made, or cut out of a sheet: leaves and grilles.
      if (material.userData.seeThrough || material.alphaTest > 0) this.pour(this.veil);
      else if (this.alone(this.sheet)) maybe.push([material, this.lift()]);
      else {
        firm.add(material);
        this.pour(this.mass);
      }
    }
    // A drainpipe is slender too, but it belongs to its wall.
    for (const [material, sketch] of maybe) {
      this.lay(sketch);
      const free = this.alone(this.mass);
      if (!free) firm.add(material);
      this.pour(free ? this.veil : this.mass);
    }
    this.block(obstacles);
    this.people = obstacles.filter((o) => o.actor);
    this.plant(crowns);
    this.sheet = this.cells = null;
    const yielding = new Set();
    scene.traverse((o) => o.isMesh && (opaque(o.material) || (o.material.isMeshStandardMaterial && (o.isSkinnedMesh || o.isBatchedMesh || o.isInstancedMesh))) && !firm.has(o.material) && yielding.add(o.material));
    return yielding;
  }

  // The sheet: like `mass`, with a list of the squares that are in use.
  open() {
    this.sheet = new Uint32Array(WIDE * DEEP);
    this.cells = new Uint32Array(1 << 20);
    this.count = 0;
  }
  // Fill one square of the ground from `low` to `high`, leaving out what lies on
  // the floor.
  mark(x, z, low, high) {
    if (!this.sheet) this.open();
    const i = ((x - X0) / CELL) | 0,
      j = ((z - Z0) / CELL) | 0;
    if (i <= RING || j <= RING || i >= WIDE - RING || j >= DEEP - RING) return;
    const b = (((j * CELL) / BLOCK) | 0) * BW + (((i * CELL) / BLOCK) | 0),
      floor = this.floor[b];
    if (low < this.crest[b] + ROUGH) low = Math.max(low, this.earth(x, z) + ROUGH);
    if (high < low || low > floor + TOP) return;
    const c = j * WIDE + i;
    if (!this.sheet[c]) {
      if (this.count === this.cells.length) {
        const more = new Uint32Array(this.count * 2);
        more.set(this.cells);
        this.cells = more;
      }
      this.cells[this.count++] = c;
    }
    this.sheet[c] |= ((2 << slice(high - floor)) - 1) & -(1 << slice(low - floor));
  }
  pour(grid) {
    const { sheet, cells, count, veil } = this;
    for (let n = 0; n < count; n++) {
      const c = cells[n];
      grid[grid === veil ? (((c / WIDE) | 0) >> 1) * VW + ((c % WIDE) >> 1) : c] |= sheet[c];
      sheet[c] = 0;
    }
    this.count = 0;
  }
  // Take a sketch off the sheet, and lay it back on.
  lift() {
    const cells = this.cells.slice(0, this.count),
      bits = cells.map((c) => this.sheet[c]);
    for (const c of cells) this.sheet[c] = 0;
    this.count = 0;
    return { cells, bits };
  }
  lay({ cells, bits }) {
    this.cells.set(cells);
    this.count = cells.length;
    cells.forEach((c, n) => (this.sheet[c] = bits[n]));
  }
  // Does what is on the sheet mostly stand alone, with nothing of that grid at
  // the same height a step away?
  alone(grid) {
    const { sheet, cells, count } = this;
    let free = 0,
      joined = 0;
    for (let n = 0; n < count; n += Math.ceil(count / 900)) {
      const c = cells[n],
        x = X0 + ((c % WIDE) + 0.5) * CELL,
        z = Z0 + (((c / WIDE) | 0) + 0.5) * CELL,
        bits = sheet[c] & -(this.bit(x, this.earth(x, z) + 0.6, z) << 1);
      let round = 0;
      for (let k = -RING; k <= RING; k++) round |= grid[c + k - RING * WIDE] | grid[c + k + RING * WIDE] | grid[c + k * WIDE - RING] | grid[c + k * WIDE + RING];
      free += ones(bits & ~round);
      joined += ones(bits & round);
    }
    return free > joined * 3;
  }

  // Parked cars and the like, known only by their outline on the ground. Trunks
  // and posts make a list of their own: the lens steps round those.
  block(obstacles) {
    for (const o of obstacles) {
      const low = o.minY ?? this.earth(o.x, o.z);
      if (o.actor || o.loose || o.soft || o.vx !== undefined || o.h - low < 0.7) continue;
      if (o.radius < 0.5 && o.ax === undefined && o.h - low > 1.2) this.posts.push(o);
      if (Math.min(o.w, o.d) < 0.9 || !(o.radius || o.pts || o.yaw)) continue;
      for (let x = o.x - o.w / 2; x <= o.x + o.w / 2; x += CELL)
        for (let z = o.z - o.d / 2; z <= o.z + o.d / 2; z += CELL) if (contactAt(x, z, 0.02, o)) this.mark(x, z, low + ROUGH, o.h);
    }
    this.pour(this.mass);
  }
  // Trees: a trunk, and a crown as rings half a metre wide with a lowest and a
  // highest leaf.
  plant(crowns) {
    for (const { x, y, z, scale, shape } of crowns) {
      for (const u of [-0.3, 0.3]) for (const w of [-0.3, 0.3]) this.mark(x + u, z + w, y, y + shape.low[0] * scale);
      const reach = shape.low.length * RIM * scale;
      for (let u = -reach; u <= reach; u += CELL * 2)
        for (let w = -reach; w <= reach; w += CELL * 2) {
          const ring = Math.floor(Math.hypot(u, w) / RIM / scale);
          if (shape.high[ring] > shape.low[ring]) this.mark(x + u, z + w, y + shape.low[ring] * scale, y + shape.high[ring] * scale);
        }
    }
    this.pour(this.veil);
  }
  // Ground height, remembered: the same squares are asked for over and over.
  earth(x, z) {
    this.ground ??= new Float32Array(VW * VD).fill(NaN);
    const i = clamp(((x - X0) / CELL / 2) | 0, 0, VW - 1),
      j = clamp(((z - Z0) / CELL / 2) | 0, 0, VD - 1),
      k = j * VW + i;
    if (Number.isNaN(this.ground[k])) this.ground[k] = groundHeight(x, z);
    return this.ground[k];
  }

  // Every surface of a mesh.
  trace(mesh) {
    const { index, attributes } = mesh.geometry,
      { array: p, itemSize } = attributes.position,
      corners = index ? index.count : attributes.position.count,
      M = new THREE.Matrix4(),
      v = new Float64Array(9);
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      if (mesh.isInstancedMesh) M.fromArray(mesh.instanceMatrix.array, k * 16);
      const e = M.elements,
        crumb = 0.08 ** 2 / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2);
      for (let t = 0; t < corners; t += 3) {
        const a = (index ? index.array[t] : t) * itemSize,
          b = (index ? index.array[t + 1] : t + 1) * itemSize,
          c = (index ? index.array[t + 2] : t + 2) * itemSize;
        // Of the crumbs a fine casting is made of, one in eight fills a square.
        if (t % 24 && (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2 < crumb && (p[a] - p[c]) ** 2 + (p[a + 1] - p[c + 1]) ** 2 + (p[a + 2] - p[c + 2]) ** 2 < crumb) continue;
        for (let n = 0; n < 3; n++) {
          const o = n ? (n < 2 ? b : c) : a,
            x = p[o],
            y = p[o + 1],
            z = p[o + 2];
          v[n * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
          v[n * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          v[n * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        this.fill(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8]);
      }
    }
  }
  // One triangle. A large one is cut in four until what lies outside the
  // playground, on the ground or higher than any lens will go can be left out.
  fill(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const x = (ax + bx + cx) / 3,
      y = (ay + by + cy) / 3,
      z = (az + bz + cz) / 3,
      size = Math.sqrt(Math.max((ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2, (bx - cx) ** 2 + (by - cy) ** 2 + (bz - cz) ** 2, (cx - ax) ** 2 + (cy - ay) ** 2 + (cz - az) ** 2)),
      low = Math.min(ay, by, cy),
      high = Math.max(ay, by, cy);
    if (x < X0 - size || x > X0 + WIDE * CELL + size || z < Z0 - size || z > Z0 + DEEP * CELL + size) return;
    if (size < 0.22) return this.mark(x, z, low, high);
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay),
      ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az),
      nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (size < 60 && ny * ny < 0.02 * (nx * nx + nz * nz)) return this.curtain(ax, ay, az, bx, by, bz, cx, cy, cz, low, high);
    if (size < 24) {
      const b = clamp(((z - Z0) / BLOCK) | 0, 0, BD - 1) * BW + clamp(((x - X0) / BLOCK) | 0, 0, BW - 1);
      if (low > this.floor[b] + TOP + 4) return;
      if (size < 5 && high < this.crest[b] + 1 && high < this.earth(x, z) + ROUGH / 2) return;
    }
    if (size > 5) {
      const px = (ax + bx) / 2,
        py = (ay + by) / 2,
        pz = (az + bz) / 2,
        qx = (bx + cx) / 2,
        qy = (by + cy) / 2,
        qz = (bz + cz) / 2,
        rx = (cx + ax) / 2,
        ry = (cy + ay) / 2,
        rz = (cz + az) / 2;
      this.fill(ax, ay, az, px, py, pz, rx, ry, rz);
      this.fill(px, py, pz, bx, by, bz, qx, qy, qz);
      this.fill(rx, ry, rz, qx, qy, qz, cx, cy, cz);
      this.fill(px, py, pz, qx, qy, qz, rx, ry, rz);
      return;
    }
    const n = Math.ceil(size / 0.22);
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const h = ay + ((by - ay) * i + (cy - ay) * j) / n;
        this.mark(ax + ((bx - ax) * i + (cx - ax) * j) / n, az + ((bz - az) * i + (cz - az) * j) / n, h, h);
      }
  }
  // An upright one hangs over a line on the ground: walk along that, and fill
  // from its lower edge to its upper one.
  curtain(ax, ay, az, bx, by, bz, cx, cy, cz, low, high) {
    const wide = Math.max(ax, bx, cx) - Math.min(ax, bx, cx),
      deep = Math.max(az, bz, cz) - Math.min(az, bz, cz),
      alongX = wide > deep,
      from = alongX ? Math.min(ax, bx, cx) : Math.min(az, bz, cz),
      length = Math.max(wide, deep),
      n = Math.ceil(length / 0.2);
    if (n < 2) return this.mark((ax + bx + cx) / 3, (az + bz + cz) / 3, low, high);
    for (let k = 0; k <= n; k++) {
      const at = from + (length * k) / n;
      this.lower = Infinity;
      this.upper = -Infinity;
      this.across(at, alongX, ax, ay, az, bx, by, bz);
      this.across(at, alongX, bx, by, bz, cx, cy, cz);
      this.across(at, alongX, cx, cy, cz, ax, ay, az);
      if (this.upper >= this.lower) this.mark(alongX ? at : this.beside, alongX ? this.beside : at, this.lower, this.upper);
    }
  }
  // Where an edge crosses that step of the walk.
  across(at, alongX, ax, ay, az, bx, by, bz) {
    const a = alongX ? ax : az,
      b = alongX ? bx : bz,
      t = Math.abs(b - a) < 1e-4 ? 0 : (at - a) / (b - a);
    if (t < -0.001 || t > 1.001 || Math.abs(a + (b - a) * t - at) > 0.01) return;
    const y = ay + (by - ay) * t;
    this.lower = Math.min(this.lower, y);
    this.upper = Math.max(this.upper, y);
    this.beside = alongX ? az + (bz - az) * t : ax + (bx - ax) * t;
  }
}

function ones(n) {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
const opaque = (m) => m.isMeshStandardMaterial && !m.userData.ground && (m.depthWrite || !m.transparent);
// Part of the city, and not of its life: it never moves. What is never culled
// finds its place in its own shader, like the boats.
function standing(o, scene) {
  if (!o.isMesh || !o.frustumCulled || o.isSkinnedMesh || o.isBatchedMesh || o.userData.canopy || !o.visible || !opaque(o.material)) return false;
  if (o.isInstancedMesh && o.instanceMatrix.usage !== THREE.StaticDrawUsage) return false;
  for (let p = o; p !== scene; p = p.parent) if (!p || !p.matrix.equals(UNMOVED)) return false;
  return true;
}
const UNMOVED = new THREE.Matrix4();

// The outline of a crown from its leaves: per ring round the trunk, where they
// begin and end. A few stray leaves below the rest do not count.
export function crownShape(leaves, matrix = UNMOVED) {
  const p = leaves.attributes.position,
    v = new THREE.Vector3(),
    rings = [];
  for (let i = 0; i < p.count; i += 2) {
    v.fromBufferAttribute(p, i).applyMatrix4(matrix);
    (rings[Math.floor(Math.hypot(v.x, v.z) / RIM)] ??= []).push(v.y);
  }
  const low = [],
    high = [];
  for (let r = 0; r < rings.length; r++) {
    const list = (rings[r] ?? []).sort((a, b) => a - b);
    low.push(list[Math.floor(list.length * 0.04)] ?? 0);
    high.push(list[Math.floor(list.length * 0.96)] ?? 0);
  }
  return { low, high };
}
