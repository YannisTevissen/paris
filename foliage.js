import * as THREE from "./vendor/three.module.js";
// Trees grown from nothing: leafy twigs are painted once, then every species grows its own
// skeleton by space colonisation (branches reach for the light until the crown is full).
// The result is one buffer per tree with bark and leaves together, so a tree is one draw.
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.max(0, Math.min(1, t));

// ---- Painted twigs and bark ----------------------------------------------------------------
const SIZE = 512;
const LAYERS = { plane: 0, planeB: 1, chestnut: 2, lime: 3, needle: 4, barkPlane: 5, barkRough: 6 };

// Outline of one leaf, pointing up, about one unit long, as polar points from the stalk's end.
const OUTLINE = {
  // Five toothed lobes, like a maple's but broader.
  plane: [[0, 1], [11, 0.72], [19, 0.74], [29, 0.5], [38, 0.7], [54, 0.92], [66, 0.66], [76, 0.62], [88, 0.4], [104, 0.58], [122, 0.5], [146, 0.3], [180, 0.12]],
  chestnut: [[0, 1], [6, 0.86], [13, 0.62], [17, 0.4], [18, 0.2], [180, 0.02]],
  lime: [[0, 1], [9, 0.78], [24, 0.72], [45, 0.68], [72, 0.6], [104, 0.52], [140, 0.44], [165, 0.32], [180, 0.16]],
};
function trace(g, points, size, wobble, rnd) {
  const at = (deg, r) => [Math.sin((deg * Math.PI) / 180) * r * size, -Math.cos((deg * Math.PI) / 180) * r * size];
  const ring = [...points, ...points.slice(1, -1).reverse().map(([a, r]) => [-a, r])].map(([a, r]) => at(a, r * (1 + (rnd() - 0.5) * wobble)));
  g.beginPath();
  g.moveTo(...ring[0]);
  for (let i = 1; i <= ring.length; i++) {
    const [x, y] = ring[i % ring.length],
      [px, py] = ring[i - 1];
    g.quadraticCurveTo((px + x) / 2 + (rnd() - 0.5) * size * 0.05, (py + y) / 2, x, y);
  }
  g.closePath();
}
const hsl = (h, s, l) => `hsl(${h.toFixed(0)},${s.toFixed(0)}%,${l.toFixed(0)}%)`;
const tilt = (x, y) => `rgb(${Math.round(128 + 127 * x)},${Math.round(128 + 127 * y)},255)`;

// A twig: a stalk with side shoots, leaves drawn from the back to the front. Colour is kept
// pale and yellowish, since each tree and each twig multiplies it by its own autumn tint.
function twig(kind, seed) {
  const rnd = dice(seed),
    [colour, slope] = [0, 1].map(() => {
      const c = document.createElement("canvas");
      c.width = c.height = SIZE;
      return c.getContext("2d");
    });
  slope.fillStyle = tilt(0, 0);
  slope.fillRect(0, 0, SIZE, SIZE);
  const S = SIZE,
    spots = [];
  const shoot = (x, y, angle, length, depth) => {
    const n = depth ? 4 : 7;
    colour.strokeStyle = "#6d5a40";
    colour.lineWidth = depth ? 2.4 : 4.2;
    colour.lineCap = "round";
    colour.beginPath();
    colour.moveTo(x, y);
    for (let i = 1; i <= n; i++) {
      angle += (rnd() - 0.5) * 0.24;
      x += (Math.sin(angle) * length) / n;
      y -= (Math.cos(angle) * length) / n;
      colour.lineTo(x, y);
      const side = i % 2 ? 1 : -1;
      if (!depth && i > 1 && i < n) spots.push([x, y, angle + side * (0.75 + rnd() * 0.35), length * (0.62 - i * 0.045)]);
      else spots.push([x, y, angle + side * (0.6 + rnd() * 0.7), 0], [x, y, angle - side * (0.5 + rnd() * 0.8), 0]);
      if (i === n) spots.push([x, y, angle, 0]);
    }
    colour.stroke();
  };
  shoot(S * 0.5, S * 0.99, 0, S * 0.7, 0);
  for (const [x, y, a, length] of spots.slice()) if (length) shoot(x, y, a, length, 1);
  const leaves = spots.filter((s) => !s[3]).sort((a, b) => a[1] - b[1] + (rnd() - 0.5) * 120);
  const size = { plane: 0.112, chestnut: 0.17, lime: 0.082 }[kind] * S;
  const leaf = (x, y, angle, s) => {
    const nx = (rnd() - 0.5) * 1.1,
      ny = (rnd() - 0.5) * 1.1,
      sx = 0.55 + rnd() * 0.45;
    const hue = 62 + rnd() * 22 - (rnd() < 0.2 ? 18 : 0),
      sat = 21 + rnd() * 17,
      lum = 46 + rnd() * 22;
    const shape = () => {
      const again = dice(Math.floor(x * 7 + y * 131));
      trace(colour, OUTLINE[kind], s, 0.12, again);
    };
    // Shade the leaves already painted underneath, never the gaps between them.
    colour.save();
    colour.translate(x + s * 0.06, y + s * 0.14);
    colour.rotate(angle);
    colour.scale(sx, 1);
    colour.globalCompositeOperation = "source-atop";
    colour.filter = "blur(4px)";
    shape();
    colour.fillStyle = "rgba(20,26,8,.5)";
    colour.fill();
    colour.restore();
    colour.save();
    colour.translate(x, y);
    colour.rotate(angle);
    colour.scale(sx, 1);
    shape();
    const tone = colour.createLinearGradient(-s * 0.7, 0, s * 0.7, 0);
    tone.addColorStop(0, hsl(hue, sat, lum * 0.9));
    tone.addColorStop(0.49, hsl(hue, sat, lum * 1.06));
    tone.addColorStop(0.52, hsl(hue - 4, sat, lum * 0.84));
    tone.addColorStop(1, hsl(hue - 6, sat * 0.95, lum * 0.98));
    colour.fillStyle = tone;
    colour.fill();
    colour.strokeStyle = "rgba(96,70,30,.5)";
    colour.lineWidth = 1.3;
    colour.stroke();
    colour.strokeStyle = "rgba(240,236,170,.42)";
    colour.lineWidth = 1.5;
    colour.beginPath();
    for (const deg of kind === "plane" ? [0, 52, -52, 104, -104] : [0]) {
      const a = (deg * Math.PI) / 180,
        r = s * (deg ? 0.62 : 0.92);
      colour.moveTo(0, 0);
      colour.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
    }
    if (kind !== "plane")
      for (let k = 1; k < 6; k++)
        for (const d of [-1, 1]) {
          colour.moveTo(0, -s * k * 0.13);
          colour.lineTo(d * s * 0.34 * Math.sin((k / 6.5) * 3.1), -s * (k * 0.13 + 0.16));
        }
    colour.stroke();
    colour.restore();
    // Each half of the blade leans its own way from the midrib.
    slope.save();
    slope.translate(x, y);
    slope.rotate(angle);
    slope.scale(sx, 1);
    for (const half of [-1, 1]) {
      slope.save();
      slope.beginPath();
      slope.rect(half < 0 ? -s * 1.2 : 0, -s * 1.2, s * 1.2, s * 1.6);
      slope.clip();
      const again = dice(Math.floor(x * 7 + y * 131));
      trace(slope, OUTLINE[kind], s * 1.03, 0.12, again);
      slope.fillStyle = tilt(clamp((nx + half * 0.34 * Math.cos(angle)) * 0.5 + 0.5) * 2 - 1, clamp((ny + half * 0.34 * Math.sin(angle)) * 0.5 + 0.5) * 2 - 1);
      slope.fill();
      slope.restore();
    }
    slope.restore();
  };
  for (const [x, y, a] of leaves) {
    const s = size * (0.72 + rnd() * 0.5);
    // Horse chestnut: seven leaflets on one stalk, spread like a hand.
    if (kind === "chestnut") for (const k of [-3, 3, -2, 2, -1, 1, 0]) leaf(x, y, a + k * 0.52, s * (1 - Math.abs(k) * 0.12) * 0.86);
    else leaf(x, y, a + (rnd() - 0.5) * 0.5, s);
  }
  return finish(colour, slope, [140, 140, 82]);
}

// Flat sprays of short scales for the evergreen columns.
function needles(seed) {
  const rnd = dice(seed),
    [colour, slope] = [0, 1].map(() => {
      const c = document.createElement("canvas");
      c.width = c.height = SIZE;
      return c.getContext("2d");
    });
  slope.fillStyle = tilt(0, 0);
  slope.fillRect(0, 0, SIZE, SIZE);
  const spray = (x, y, a, length, depth) => {
    const n = Math.ceil(length / 5);
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * 0.12;
      x += Math.sin(a) * 5;
      y -= Math.cos(a) * 5;
      if (depth < 2 && i % 3 === 1 && i < n - 2) spray(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.25), length * (0.44 - (0.26 * i) / n) + 8, depth + 1);
      const w = 4.4 - depth * 0.7,
        l = 24 + rnd() * 30 + depth * 7;
      colour.fillStyle = hsl(74 + rnd() * 34, 9 + rnd() * 11, l);
      colour.beginPath();
      colour.ellipse(x, y, w, w * 1.5, a, 0, 7);
      colour.fill();
      slope.fillStyle = tilt((rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9);
      slope.beginPath();
      slope.ellipse(x, y, w, w * 1.5, a, 0, 7);
      slope.fill();
    }
  };
  for (let k = 0; k < 5; k++) spray(SIZE * (0.4 + rnd() * 0.2), SIZE * 0.99, (k - 2) * 0.24, SIZE * (0.52 + rnd() * 0.24), 0);
  return finish(colour, slope, [120, 130, 90]);
}

// Tiling noise for the bark: `across` cells round the trunk, `up` cells along it.
function tiled(seed, across, up = across) {
  const rnd = dice(seed),
    grid = Float32Array.from({ length: across * up }, rnd);
  return (u, v) => {
    const x = (u - Math.floor(u)) * across,
      y = (v - Math.floor(v)) * up,
      i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a *= a * (3 - 2 * a);
    b *= b * (3 - 2 * b);
    const at = (p, q) => grid[(p % across) + (q % up) * across];
    return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
}
// Plane trees shed their bark in plates: olive, cream and grey patches with sharp edges.
// The others have deep vertical furrows.
function bark(plates, seed) {
  const n = SIZE,
    N = [4, 8, 16, 32, 64].map((p, i) => tiled(seed + i, p)),
    grain = tiled(seed + 9, 200),
    // Furrows wander round each other and close again; fibres run up the ridges.
    wide = tiled(seed + 11, 34, 7),
    narrow = tiled(seed + 12, 58, 17),
    fibre = tiled(seed + 13, 150, 26),
    cross = tiled(seed + 14, 40, 60),
    h = new Float32Array(n * n),
    colour = new Uint8Array(n * n * 4),
    slope = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = i / n,
        v = j / n,
        k = j * n + i,
        warp = N[1](u, v) * 0.08;
      const fine = N[4](u, v),
        mid = N[3](u, v);
      let c;
      if (plates) {
        const f = N[1]((u + warp) % 1, v) * 0.34 + N[2](u, (v + warp) % 1) * 0.42 + mid * 0.24,
          step = f < 0.4 ? 0 : f < 0.52 ? 1 : f < 0.64 ? 2 : 3;
        const edge = Math.min(Math.abs(f - 0.4), Math.abs(f - 0.52), Math.abs(f - 0.64));
        c = [[150, 145, 122], [134, 130, 109], [121, 116, 99], [106, 100, 86]][step].map((q) => q * (0.8 + 0.17 * mid + 0.12 * fine + 0.14 * grain(u, v)));
        h[k] = step * 0.7 + mid * 0.35 + fine * 0.2 + grain(u, v) * 0.16 - 0.5 * (1 - clamp(edge * 40));
      } else {
        const sway = (N[1](u, v) - 0.5) * 0.05 + (N[3](u, v) - 0.5) * 0.016,
          deep = Math.abs(wide(u + sway, v) - 0.5) * 2,
          thin = Math.abs(narrow(u + sway * 1.3, v + sway) - 0.5) * 2,
          ridge = clamp(deep * 1.7 + 0.12) * (0.6 + 0.4 * clamp(thin * 2.2)),
          crack = clamp(Math.abs(cross(u + sway, v) - 0.5) * 9),
          top = ridge * (0.72 + 0.28 * crack),
          hair = fibre(u + sway, v),
          pale = N[0](u, v);
        h[k] = top * 2.3 + hair * 0.45 + grain(u, v) * 0.22;
        const l = (0.55 + 0.45 * top) * (0.78 + 0.2 * hair + 0.14 * grain(u, v) + 0.1 * mid);
        // Weathered grey on the ridges, brown in the furrows, a breath of algae.
        c = [124, 113, 99].map((q, i) => mix([84, 72, 59][i], q + [4, 9, -2][i] * pale, clamp(top * 1.2)) * l * 1.02);
      }
      for (let q = 0; q < 3; q++) colour[k * 4 + q] = c[q];
      colour[k * 4 + 3] = 255;
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        dx = h[j * n + ((i + 1) % n)] - h[j * n + ((i + n - 1) % n)],
        dy = h[((j + 1) % n) * n + i] - h[((j + n - 1) % n) * n + i];
      slope[k * 4] = 128 - 100 * Math.max(-1, Math.min(1, dx * 0.5));
      slope[k * 4 + 1] = 128 - 100 * Math.max(-1, Math.min(1, dy * 0.5));
      slope[k * 4 + 2] = slope[k * 4 + 3] = 255;
    }
  return [colour, slope];
}
// Give the empty pixels the leaves' own colour, so small mip levels have no dark rim.
function finish(colour, slope, fill) {
  const c = colour.getImageData(0, 0, SIZE, SIZE).data,
    s = slope.getImageData(0, 0, SIZE, SIZE).data;
  for (let i = 0; i < c.length; i += 4) if (c[i + 3] < 24) [c[i], c[i + 1], c[i + 2]] = fill;
  return [c, s];
}
function stack(images, colour) {
  const data = new Uint8Array(SIZE * SIZE * 4 * images.length);
  // Canvas rows run downwards, texture rows upwards.
  images.forEach((image, layer) => {
    for (let j = 0; j < SIZE; j++) data.set(image.subarray((SIZE - 1 - j) * SIZE * 4, (SIZE - j) * SIZE * 4), (layer * SIZE + j) * SIZE * 4);
  });
  const t = new THREE.DataArrayTexture(data, SIZE, SIZE, images.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
export function foliageMaps() {
  const all = [twig("plane", 11), twig("plane", 29), twig("chestnut", 5), twig("lime", 17), needles(3), bark(true, 40), bark(false, 60)];
  return { colour: stack(all.map((a) => a[0]), true), slope: stack(all.map((a) => a[1]), false) };
}

// ---- Skeletons -----------------------------------------------------------------------------
// Sizes in metres for a tree of scale 1. `crown(t)` is the crown's radius from its foot to its top.
export const SPECIES = [
  { name: "plane", seed: 7, height: 14.2, clear: 4.1, radius: 4.9, trunk: 0.33, crown: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.74) * 0.93 + 0.12), 0.7), clumps: 17, twig: 1.16, layers: ["plane", "planeB"], bark: "barkPlane", droop: 0.24, cards: 1180 },
  { name: "plane", seed: 23, height: 13.1, clear: 3.6, radius: 5.4, trunk: 0.35, crown: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8) * 0.94 + 0.1), 0.62), clumps: 15, twig: 1.18, layers: ["planeB", "plane"], bark: "barkPlane", droop: 0.26, cards: 1120 },
  { name: "chestnut", seed: 41, height: 12.2, clear: 2.9, radius: 4.8, trunk: 0.34, crown: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.66) * 0.95 + 0.08), 0.5), clumps: 21, twig: 1.2, layers: ["chestnut"], bark: "barkRough", droop: 0.36, cards: 1060 },
  { name: "lime", seed: 58, height: 13.4, clear: 2.7, radius: 3.7, trunk: 0.27, crown: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6) * 0.97 + 0.05), 0.72), clumps: 19, twig: 1.04, layers: ["lime"], bark: "barkRough", droop: 0.2, cards: 1080 },
  { name: "cypress", seed: 77, height: 11.5, clear: 0.5, radius: 1.25, trunk: 0.17, column: true, twig: 0.6, layers: ["needle"], bark: "barkRough", droop: 0.04, cards: 1700 },
];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Foliage hangs in separate billows with air between them. Each is an ellipsoid of light to reach.
function billows(s, rnd) {
  const list = [],
    depth = s.height - s.clear;
  for (let i = 0; i < s.clumps; i++) {
    const t = 0.1 + (0.86 * (i + 0.5)) / s.clumps,
      a = i * 2.39996 + (rnd() - 0.5) * 0.9,
      size = s.radius * mix(0.42, 0.3, t) * (0.8 + rnd() * 0.42),
      out = Math.max(0, s.radius * s.crown(t) * (0.86 + rnd() * 0.28) - size * 0.82);
    list.push({ p: V(Math.sin(a) * out, s.clear + depth * t - size * 0.12, Math.cos(a) * out), size });
  }
  list.push({ p: V(0, s.height - s.radius * 0.36, 0), size: s.radius * 0.34 });
  return list;
}
function grow(s, rnd) {
  const nodes = [],
    add = (p, parent) => nodes.push({ p, parent, kids: 0, r: 0 }) - 1;
  const STEP = 0.42;
  let last = add(V(0, -0.35, 0), -1),
    lean = rnd() * 7;
  const top = s.column ? s.height - 0.5 : s.clear;
  for (let y = 0.05; y < top; y += STEP) last = add(V(Math.sin(lean + y * 0.5) * 0.07 * Math.min(1, y), y, Math.cos(lean * 2 + y * 0.42) * 0.07 * Math.min(1, y)), last);
  if (s.column) return { nodes, clouds: null };
  const clouds = billows(s, rnd),
    goals = [];
  for (const c of clouds)
    for (let i = 0; i < 46; i++) {
      const v = V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
      if (v.lengthSq() > 1) {
        i--;
        continue;
      }
      v.multiplyScalar(c.size);
      v.y *= 0.72;
      goals.push({ p: v.add(c.p), near: -1, d: 1e9 });
    }
  // Every goal pulls the nearest shoot. Only new shoots need comparing, which keeps this quick.
  const see = (from) => {
    for (const g of goals)
      for (let i = from; i < nodes.length; i++) {
        const d = g.p.distanceToSquared(nodes[i].p);
        if (d < g.d) {
          g.d = d;
          g.near = i;
        }
      }
  };
  see(Math.max(0, nodes.length - 4));
  const pull = V();
  for (let round = 0; round < 70 && goals.length; round++) {
    const wants = new Map();
    for (const g of goals) {
      if (!wants.has(g.near)) wants.set(g.near, V());
      wants.get(g.near).add(pull.copy(g.p).sub(nodes[g.near].p).normalize());
    }
    const from = nodes.length;
    for (const [i, dir] of wants) {
      const parent = nodes[i],
        back = nodes[parent.parent];
      dir.normalize();
      if (back) dir.addScaledVector(pull.copy(parent.p).sub(back.p).normalize(), 0.75);
      dir.add(pull.set(rnd() - 0.5, rnd() - 0.32, rnd() - 0.5).multiplyScalar(0.42)).normalize();
      const p = parent.p.clone().addScaledVector(dir, STEP);
      if (p.y > s.clear * 0.8) add(p, i);
    }
    if (nodes.length === from) break;
    see(from);
    for (let k = goals.length - 1; k >= 0; k--) if (goals[k].d < 0.3) goals.splice(k, 1);
  }
  return { nodes, clouds };
}
// A branch is as thick as everything it carries. Straighten the kinks the growth left behind.
function thicken(nodes, s) {
  const tip = 0.012;
  for (const n of nodes) n.load = 0;
  for (let i = nodes.length - 1; i > 0; i--) {
    const n = nodes[i];
    if (!n.load) n.load = Math.pow(tip, 2.2);
    nodes[n.parent].load += n.load;
    nodes[n.parent].kids++;
  }
  const foot = Math.pow(nodes[0].load, 1 / 2.2);
  for (const n of nodes) {
    const r = Math.pow(n.load, 1 / 2.2);
    n.r = s.column ? mix(s.trunk, 0.02, clamp(n.p.y / s.height)) : tip + ((r - tip) * (s.trunk - tip)) / (foot - tip);
  }
  const heir = nodes.map(() => -1);
  nodes.forEach((n, i) => {
    if (n.parent >= 0 && (heir[n.parent] < 0 || n.load > nodes[heir[n.parent]].load)) heir[n.parent] = i;
  });
  const middle = V();
  for (let pass = 0; pass < 3; pass++) {
    const old = nodes.map((n) => n.p.clone());
    nodes.forEach((n, i) => {
      if (n.parent < 0 || heir[i] < 0 || n.p.y < 0.4) return;
      n.p.lerp(middle.copy(old[n.parent]).add(old[heir[i]]).multiplyScalar(0.5), 0.5);
    });
  }
}
// Follow the thickest child from every fork, so that limbs run through and twigs join them.
function limbs(nodes) {
  const kids = nodes.map(() => []);
  nodes.forEach((n, i) => n.parent >= 0 && kids[n.parent].push(i));
  const paths = [],
    open = [[0, -1]];
  while (open.length) {
    let [i, from] = open.pop();
    const path = from >= 0 ? [from] : [];
    while (i !== undefined) {
      path.push(i);
      const [main, ...rest] = kids[i].sort((a, b) => nodes[b].load - nodes[a].load);
      for (const k of rest) open.push([k, i]);
      i = main;
    }
    paths.push(path);
  }
  return paths;
}

// ---- Meshes --------------------------------------------------------------------------------
class Sheet {
  constructor() {
    this.position = [];
    this.normal = [];
    this.uv = [];
    // layer, sky access, how freely it moves, its place in the sway
    this.tree = [];
    this.index = [];
  }
  vertex(p, n, u, v, layer, sky, flex, phase) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.tree.push(layer, sky, flex, phase);
    return this.position.length / 3 - 1;
  }
  build() {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["tree", 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}
function branches(sheet, nodes, paths, s, thinnest, detail) {
  const layer = LAYERS[s.bark],
    tangent = V(),
    side = V(),
    other = V(),
    p = V(),
    n = V();
  for (const path of paths) {
    let list = path.filter((i, k) => k < 2 || nodes[i].r > thinnest);
    if (list.length < 2 || nodes[list[1]].r < thinnest) continue;
    const thick = nodes[list[1]].r,
      skip = thick > 0.1 ? 1 : detail ? 2 : 3;
    list = list.filter((_, k) => k < 2 || k === list.length - 1 || k % skip === 0);
    const round = Math.max(3, Math.round((thick > 0.2 ? 10 : thick > 0.09 ? 6 : thick > 0.035 ? 4 : 3) * (detail ? 1 : 0.7))),
      wraps = Math.max(1, Math.round((thick * 6.28) / 1.1));
    let previous = null,
      along = 0;
    side.set(1, 0, 0.3).normalize();
    list.forEach((i, k) => {
      const node = nodes[i],
        a = nodes[list[Math.max(0, k - 1)]].p,
        b = nodes[list[Math.min(list.length - 1, k + 1)]].p;
      tangent.copy(b).sub(a).normalize();
      side.addScaledVector(tangent, -side.dot(tangent)).normalize();
      other.crossVectors(tangent, side);
      if (k) along += node.p.distanceTo(nodes[list[k - 1]].p);
      const r = k === 0 && node.r > thick * 1.4 ? thick : node.r,
        ring = [];
      for (let q = 0; q <= round; q++) {
        const angle = (q / round) * Math.PI * 2;
        n.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
        // The foot spreads into the roots.
        const flare = node.p.y < 1 && thick > 0.1 ? 1 + 0.62 * Math.exp(-Math.max(0, node.p.y) / 0.26) * (0.72 + 0.28 * Math.sin(angle * 5 + s.seed)) : 1;
        p.copy(node.p).addScaledVector(n, r * flare);
        const flex = clamp((0.09 - node.r) / 0.09);
        const shade = node.p.y > s.clear ? 0.42 + 0.3 * clamp((node.p.y - s.clear) / (s.height - s.clear)) : 0.55 + 0.3 * clamp(node.p.y / 0.7);
        ring.push(sheet.vertex(p, n, (q / round) * wraps, along / 1.1, layer, shade, flex, i * 0.37));
      }
      if (previous) for (let q = 0; q < round; q++) sheet.index.push(previous[q], previous[q + 1], ring[q], ring[q], previous[q + 1], ring[q + 1]);
      previous = ring;
    });
  }
}
// How much sky a point inside the crown can see, through a coarse grid of the leaves around it.
function skyAccess(points, height) {
  const cell = 0.95,
    key = (x, y, z) => (Math.floor(x / cell) + 32) + (Math.floor(y / cell) + 8) * 64 + (Math.floor(z / cell) + 32) * 4096,
    grid = new Map(),
    rays = [];
  for (const p of points) grid.set(key(p.x, p.y, p.z), (grid.get(key(p.x, p.y, p.z)) || 0) + 1);
  for (let i = 0; i < 14; i++) {
    const y = 0.02 + (0.96 * i) / 13,
      a = i * 2.39996,
      r = Math.sqrt(1 - y * y);
    rays.push([Math.sin(a) * r, y, Math.cos(a) * r]);
  }
  return (p) => {
    let sum = 0;
    for (const [x, y, z] of rays) {
      let through = 1;
      for (let t = 0.8; t < 7; t += 0.95) through *= Math.exp(-0.085 * (grid.get(key(p.x + x * t, p.y + y * t, p.z + z * t)) || 0));
      sum += through;
    }
    return clamp(0.16 + (1.02 * sum) / rays.length);
  };
}
function leaves(sheet, spots, s, rnd, sky, size, folds) {
  const up = V(0, 1, 0),
    along = V(),
    face = V(),
    across = V(),
    p = V(),
    n = V(),
    round = V();
  for (const { p: foot, dir, out, phase } of spots) {
    along.copy(dir);
    face.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.5).addScaledVector(up, 0.75).addScaledVector(out, 0.55);
    face.addScaledVector(along, -face.dot(along)).normalize();
    across.crossVectors(along, face);
    const long = size * (0.82 + rnd() * 0.36),
      wide = long * (0.94 + rnd() * 0.12),
      flip = rnd() < 0.5 ? 1 : 0,
      layer = LAYERS[s.layers[Math.floor(rnd() * s.layers.length)]],
      light = sky(p.copy(foot).addScaledVector(along, long * 0.5));
    // Light the crown as billows, not as a pack of flat cards.
    round.copy(out).multiplyScalar(1.15).addScaledVector(up, 0.28).addScaledVector(face, face.dot(out) < 0 ? -0.32 : 0.32).normalize();
    let row = null;
    for (let k = 0; k <= folds; k++) {
      const t = k / folds,
        ends = [];
      for (const w of [-0.5, 0.5]) {
        p.copy(foot).addScaledVector(along, long * (t - 0.06)).addScaledVector(across, wide * w).addScaledVector(up, -s.droop * long * t * t);
        p.addScaledVector(face, -0.12 * long * Math.abs(w) * 2 * t);
        n.copy(round).addScaledVector(across, w * 0.35).normalize();
        ends.push(sheet.vertex(p, n, flip ? 0.5 - w : 0.5 + w, t, layer, light, 0.55 + 0.45 * t, phase));
      }
      if (row) sheet.index.push(row[0], row[1], ends[0], ends[0], row[1], ends[1]);
      row = ends;
    }
  }
}
function shoots(nodes, clouds, s, rnd) {
  const list = [],
    centre = V(0, mix(s.clear, s.height, 0.45), 0);
  if (s.column) {
    // An upright evergreen: short sprays laid like roof tiles round the stem.
    for (let i = 0; i < s.cards; i++) {
      const t = Math.pow(i / s.cards, 0.86),
        a = i * 2.39996 + rnd() * 0.5,
        y = 0.25 + (s.height - 0.95) * t,
        r = s.radius * Math.pow(1 - t, 0.78) * (1 - 0.72 * Math.exp(-t * 7)) * 1.25 * (0.42 + 0.56 * rnd()) * (1 + 0.13 * Math.sin(a * 2 + y * 0.9 + s.seed) + 0.1 * Math.sin(a * 3 - y * 2.3)),
        out = V(Math.sin(a), 0, Math.cos(a));
      list.push({ p: V(out.x * r, y, out.z * r), dir: out.clone().multiplyScalar(0.2 + rnd() * 0.45).add(V((rnd() - 0.5) * 0.5, 1, (rnd() - 0.5) * 0.5)).normalize(), out: out.clone().add(V(0, 0.2 + t * 0.4, 0)).normalize(), phase: rnd() * 6.28 });
    }
    return list;
  }
  nodes.forEach((n, i) => {
    if (n.r > 0.034 || n.parent < 0 || n.p.y < s.clear * 0.8) return;
    const back = nodes[n.parent].p;
    for (let k = 0; k < (n.kids ? 1 : 3); k++) {
      const cloud = clouds.reduce((a, b) => (a.p.distanceToSquared(n.p) / a.size ** 2 < b.p.distanceToSquared(n.p) / b.size ** 2 ? a : b));
      const out = n.p.clone().sub(cloud.p).divideScalar(cloud.size).add(n.p.clone().sub(centre).multiplyScalar(0.62 / s.radius)).normalize();
      const dir = n.p.clone().sub(back).normalize().multiplyScalar(0.6).addScaledVector(out, 0.55).add(V(rnd() - 0.5, rnd() - 0.42, rnd() - 0.5).multiplyScalar(1.25)).normalize();
      list.push({ p: n.p, dir, out, phase: rnd() * 6.28, i });
    }
  });
  return list;
}
const shuffle = (list, rnd) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};
// The outline of a crown, for whoever has to look past it: per half metre from the trunk, where the
// leaves begin and end. A few stray ones below the rest do not count.
function outline(geometry) {
  const { position: p, tree } = geometry.attributes,
    rings = [];
  for (let i = 0; i < p.count; i++) if (tree.getX(i) < LAYERS.barkPlane - 0.5) (rings[Math.floor(Math.hypot(p.getX(i), p.getZ(i)) * 2)] ??= []).push(p.getY(i));
  const at = (share) =>
    Array.from(rings, (list = []) => {
      list.sort((a, b) => a - b);
      return list[Math.floor(list.length * share)] ?? 0;
    });
  return { low: at(0.04), high: at(0.96) };
}
export function growTree(s) {
  const rnd = dice(s.seed),
    { nodes, clouds } = grow(s, rnd);
  thicken(nodes, s);
  const paths = limbs(nodes),
    spots = shuffle(shoots(nodes, clouds, s, rnd), rnd).slice(0, s.cards),
    sky = skyAccess(spots.map((q) => q.p), s.height);
  const near = new Sheet(),
    far = new Sheet();
  branches(near, nodes, paths, s, 0.0125, true);
  leaves(near, spots, s, rnd, sky, s.twig, 2);
  // Further off, fewer and larger twigs on the main limbs only. This one also casts the shadow.
  branches(far, nodes, paths, s, 0.036, false);
  leaves(far, spots.slice(0, Math.round(spots.length * 0.44)), s, rnd, sky, s.twig * 1.42, 1);
  const g = [near.build(), far.build()],
    box = new THREE.Box3().setFromBufferAttribute(g[0].attributes.position);
  return { species: s, shape: outline(g[0]), near: g[0], far: g[1], height: box.max.y, reach: Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) };
}
