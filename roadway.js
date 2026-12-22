import * as THREE from "./vendor/three.module.js";
import { pave } from "./paving.js";
import { map } from "./geodata.js";
import { avenues, at, crossings, cut } from "./avenues.js";
import { carriageway, ramps, rampFall, dropped, openings } from "./terrain.js";
import { lanes, between, straight, spot, bays, clearOfZebra, zebraDistance } from "./lanes.js";
import { sheet } from "./sheets.js";
const { PI } = Math;
let seed = 5150;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

function shape([outline, ...holes]) {
  const path = (p) => p.map(([x, z]) => new THREE.Vector2(x, -z));
  const s = new THREE.Shape(path(outline));
  s.holes = holes.map((p) => new THREE.Path(path(p)));
  return new THREE.ShapeGeometry(s);
}

// Cut the slope of a dropped kerb out of a pavement outline.
const HALF = 2.4,
  DEEP = 1.35;
function notch(ring, r) {
  const uv = ([x, z]) => [(x - r.x) * r.tx + (z - r.z) * r.tz, (x - r.x) * r.nx + (z - r.z) * r.nz];
  const world = (u, v) => [r.x + r.tx * u + r.nx * v, r.z + r.tz * u + r.nz * v];
  const pts = ring.map(uv),
    n = ring.length,
    hits = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = pts[i],
      [c, d] = pts[(i + 1) % n];
    const on = [];
    for (const edge of [-HALF, HALF]) {
      if (a > edge === c > edge) continue;
      const t = (edge - a) / (c - a),
        v = b + (d - b) * t;
      if (Math.abs(v) < 1) on.push({ i, t, u: edge, v });
    }
    hits.push(...on.sort((p, q) => p.t - q.t));
  }
  if (hits.length !== 2) return ring;
  // Walk from the end of the notch round to its start.
  let [p, q] = hits;
  const middle = (h) => {
    const [a, b] = pts[h.i],
      [c, d] = pts[(h.i + 1) % n];
    return Math.abs(a + (c - a) * (h.t + 1e-3)) < HALF && Math.abs(b + (d - b) * h.t) < 1;
  };
  if (!middle(p)) [p, q] = [q, p];
  const out = [world(q.u, q.v)];
  for (let k = q.i + 1, end = p.i + (p.i < q.i || (p.i === q.i && p.t < q.t) ? n : 0); k <= end; k++) out.push(ring[k % n]);
  out.push(world(p.u, p.v), world(p.u, DEEP), world(q.u, DEEP));
  return out;
}
function slope(B, material, r) {
  const at = (u, v) => [r.x + r.tx * u + r.nx * v, r.z + r.tz * u + r.nz * v];
  const us = [-HALF, -1.9, -0.95, 0, 0.95, 1.9, HALF],
    pos = [],
    idx = [];
  for (const u of us) {
    let edge = 0.9;
    while (edge > -0.9 && !carriageway(...at(u, edge))) edge -= 0.02;
    for (const v of [edge, 0.15, 0.55, 0.95, DEEP]) {
      const [x, z] = at(u, v);
      pos.push(x, -rampFall(u, v), z);
    }
  }
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 5 + j;
      idx.push(a, a + 5, a + 1, a + 5, a + 6, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(8) < 0) {
    g.setIndex(idx.reverse());
    g.computeVertexNormals();
  }
  B.add(g, material, 0, 0, 0, 0, 0, 0, 1, 1, 1, true);
}

// Kerbstones and gutter in one strip of texture: along it four stones of
// different length and colour, across it the top, the worn arris, the face,
// then the paved channel where the water runs.
function kerbMaterial() {
  const P = sheet(1024, 256);
  P.fill(0, 0, 1024, 256, "#a7a196", 0.5, 0.82);
  let x = 0;
  for (const [w, c] of [[210, "#aaa498"], [280, "#9c978d"], [246, "#b3ab9c"], [288, "#a19c94"]]) {
    P.fill(x + 3, 0, w - 6, 158, c, 0.62, 0.78);
    P.speckle(x, 0, w, 158, 900, ["#6f6a62", "#cfc8ba", "#8a857c"], 0.5);
    P.fill(x, 0, 4, 158, "#4f4a43", 0.2, 0.95);
    x += w;
  }
  // Rubbed by tyres and by ten thousand soles.
  for (let i = 0; i < 26; i++) P.smear(rand() * 1024, 96 + rand() * 46, 30 + rand() * 90, 5, "#2b2927", 0.1 + rand() * 0.16);
  P.fill(0, 158, 1024, 98, "#55524c", 0.3, 0.7);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 34; i++) {
      const tone = 84 + rand() * 34;
      P.fill(i * 30.1 + (j % 2) * 15 + 1.5, 160 + j * 24, 27, 21, `rgb(${tone + 6},${tone + 2},${tone - 5})`, 0.52 + rand() * 0.14, 0.62);
    }
  P.smear(512, 176, 1100, 20, "#1d1b18", 0.35);
  const { map, normalMap, roughnessMap } = P.textures(1.4);
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, roughness: 1 });
  Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  Object.assign(m.userData, { ground: true, castShadow: false });
  return pave(m, { pave: "SHEET" });
}
// The section from the pavement out to the road, y above each surface.
const TOP = [
    [-0.27, 0.004, 0],
    [-0.05, 0.007, 0.42],
    [-0.012, -0.004, 0.52],
    [0.004, -0.028, 0.57],
  ],
  CHANNEL = [
    [0.012, -0.12, 0.62],
    [0.2, -0.1265, 0.8],
    [0.4, -0.1275, 1],
  ];
function kerbs(B, material) {
  for (const polygon of map.paving)
    for (const ring of polygon) {
      // Chains of consecutive edges that really border a road.
      const n = ring.length,
        edge = ring.map(([x, z], i) => {
          const [u, v] = ring[(i + 1) % n],
            L = Math.hypot(u - x, v - z);
          if (L < 0.02 || cut(x, z, u, v)) return null;
          const px = (v - z) / L,
            pz = -(u - x) / L,
            side = [1, -1].find((s) => [0.25, 0.75].some((t) => carriageway(x + (u - x) * t + s * 0.4 * px, z + (v - z) * t + s * 0.4 * pz)));
          return side ? { x, z, u, v, L, px: px * side, pz: pz * side, side } : null;
        });
      const from = edge.findIndex((e, i) => e && !edge[(i + n - 1) % n]);
      if (from < 0 && !edge[0]) continue;
      let chain = [];
      for (let k = 0; k <= n; k++) {
        const e = k < n ? edge[(Math.max(from, 0) + k) % n] : null;
        if (e) chain.push(e);
        else if (chain.length) {
          sweep(B, material, chain, from < 0);
          chain = [];
        }
      }
    }
}
function sweep(B, material, chain, closed) {
  const stations = [];
  let run = 0;
  chain.forEach((e, i) => {
    const before = chain[i - 1] ?? (closed ? chain.at(-1) : e);
    const count = Math.max(1, Math.ceil(e.L / 1.5));
    for (let k = 0; k <= count; k++) {
      if (k === count && i < chain.length - 1) break;
      const t = k / count;
      let px = e.px,
        pz = e.pz;
      if (k === 0) [px, pz] = [px + before.px, pz + before.pz];
      if (k === count && closed) [px, pz] = [px + chain[0].px, pz + chain[0].pz];
      const l = Math.hypot(px, pz) || 1,
        miter = Math.min(1.6, 1 / Math.max(0.4, (px * e.px + pz * e.pz) / l));
      stations.push([e.x + (e.u - e.x) * t, e.z + (e.v - e.z) * t, (px / l) * miter, (pz / l) * miter, run + e.L * t]);
    }
    run += e.L;
  });
  const flip = chain[0].side < 0;
  for (const profile of [[...TOP, [0.012, -0.125, 0.62]], CHANNEL]) {
    const pos = [],
      uv = [],
      idx = [],
      w = profile.length;
    for (const [x, z, px, pz, s] of stations) {
      const fall = dropped(x - px * 0.1, z - pz * 0.1);
      for (const [d, y, v] of profile) {
        pos.push(x + px * d, y > -0.1 ? Math.max(y - fall, -0.122) : y, z + pz * d);
        uv.push(s / 5.4, 1 - v);
      }
    }
    for (let i = 0; i < stations.length - 1; i++)
      for (let j = 0; j < w - 1; j++) {
        const a = i * w + j,
          b = a + w;
        idx.push(...(flip ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    B.add(g, material, 0, 0, 0, 0, 0, 0, 1, 1, 1, true);
  }
}

// Everything drawn on the road: worn thermoplastic, repairs, covers.
const CELLS = {
  band: [0, 0, 1024, 96],
  arrow: [0, 128, 192, 512],
  fork: [192, 128, 256, 512],
  bus: [448, 128, 256, 384],
  bike: [704, 128, 320, 320],
  cover: [448, 512, 192, 192],
  chamber: [640, 512, 192, 192],
  valve: [832, 512, 96, 96],
  gully: [832, 608, 192, 96],
  grate: [832, 704, 192, 192],
  patch: [0, 704, 448, 192],
  crack: [448, 704, 384, 192],
  trench: [0, 904, 1024, 112],
};
function markingMaterial() {
  const P = sheet(1024),
    g = P.colour,
    white = "#dedbd0";
  P.fill(0, 0, 1024, 1024, undefined, 0.5, 0.72);
  // Thermoplastic crazes, and tyres lift it off the high grains first.
  const wear = ([x, y, w, h], n, big) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.25 + rand() * 0.7;
      g.beginPath();
      g.ellipse(x + rand() * w, y + rand() * h, 0.7 + rand() * rand() * big, 0.6 + rand() * 2, rand() * 3, 0, 7);
      g.fill();
    }
    for (let i = 0; i < w / 26; i++) {
      g.globalAlpha = 0.5;
      g.lineWidth = 0.7 + rand();
      g.beginPath();
      let u = x + rand() * w,
        v = y;
      g.moveTo(u, v);
      while (v < y + h) g.lineTo((u += (rand() - 0.5) * 12), (v += 6 + rand() * 12));
      g.stroke();
    }
    g.restore();
  };
  P.fill(...CELLS.band, white, 0.56);
  const [ax, ay] = CELLS.arrow;
  const head = (x, y, a, size) =>
    P.draw(
      (c) => {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        c.beginPath();
        c.moveTo(0, -size * 1.7);
        c.lineTo(size, size * 0.5);
        c.lineTo(-size, size * 0.5);
        c.fill();
        c.restore();
      },
      white,
      0.56
    );
  P.fill(ax + 80, ay + 180, 32, 320, white, 0.56);
  head(ax + 96, ay + 120, 0, 62);
  const [fx, fy] = CELLS.fork;
  P.fill(fx + 64, fy + 180, 32, 320, white, 0.56);
  head(fx + 80, fy + 120, 0, 58);
  P.line([[fx + 84, fy + 380], [fx + 120, fy + 320], [fx + 170, fy + 296]], 30, white, 0.56);
  head(fx + 188, fy + 292, 1.35, 46);
  const [bx, by] = CELLS.bus;
  P.draw(
    (c) => {
      c.save();
      c.translate(bx + 128, by + 200);
      c.scale(1, 3.1);
      c.font = "800 108px 'Arial Narrow', Arial, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("BUS", 0, 0, 236);
      c.restore();
    },
    white,
    0.56
  );
  const [kx, ky] = CELLS.bike;
  for (const x of [84, 236])
    P.draw((c) => ((c.lineWidth = 15), c.beginPath(), c.arc(kx + x, ky + 206, 56, 0, 7), c.stroke()), white, 0.56);
  for (const run of [
    [[84, 206], [128, 118], [204, 118], [158, 206], [84, 206]],
    [[158, 206], [122, 100]],
    [[104, 98], [142, 98]],
    [[236, 206], [196, 84], [230, 80]],
  ])
    P.line(run.map(([x, y]) => [kx + x, ky + y]), 14, white, 0.56);
  wear(CELLS.band, 11000, 3);
  for (const c of ["arrow", "fork", "bus", "bike"]) wear(CELLS[c], 5200, 3);

  // Repairs: darker, tighter asphalt with a poured bitumen edge.
  for (const name of ["patch", "trench"]) {
    const [x, y, w, h] = CELLS[name],
      edge = [];
    const side = (u0, v0, u1, v1) => {
      const n = Math.ceil(Math.hypot(u1 - u0, v1 - v0) / 22);
      for (let i = 0; i < n; i++)
        edge.push([x + u0 + ((u1 - u0) * i) / n + rand() * 5, y + v0 + ((v1 - v0) * i) / n + rand() * 5]);
    };
    side(12, 12, w - 14, 12);
    side(w - 14, 12, w - 14, h - 14);
    side(w - 14, h - 14, 12, h - 14);
    side(12, h - 14, 12, 12);
    P.draw((c) => (c.beginPath(), edge.forEach((p) => c.lineTo(...p)), c.fill()), "rgba(44,44,45,.42)", 0.52, 0.86);
    P.line([...edge, edge[0]], 9, "rgba(20,20,21,.7)", 0.6, 0.42);
    g.save();
    g.beginPath();
    edge.forEach((p) => g.lineTo(...p));
    g.clip();
    P.speckle(x, y, w, h, 5200, ["#77746c", "#0e0e0f", "#5c5a55"], 0.75, 1.6);
    g.restore();
  }
  const [cx, cy, cw, ch] = CELLS.crack;
  for (let k = 0; k < 3; k++) {
    const run = [];
    for (let x = 6, y = 30 + k * 62; x < cw; x += 14) run.push([cx + x, cy + (y += (rand() - 0.5) * 17)]);
    P.line(run, 7, "rgba(16,16,17,.9)", 0.58, 0.4);
  }
  g.clearRect(cx, cy, cw, 3);
  g.clearRect(cx, cy + ch - 3, cw, 3);

  // Cast iron: a frame, a raised pattern rubbed bright, dirt in the grooves.
  const iron = (x, y, r, round, pattern) => {
    const body = (inset, c, up, matt) =>
      round ? P.disc(x, y, r - inset, c, up, matt) : P.fill(x - r + inset, y - r + inset, 2 * (r - inset), 2 * (r - inset), c, up, matt);
    body(0, "#1c1b1a", 0.46, 0.9);
    body(4, "#57534c", 0.56, 0.48);
    body(11, "#151413", 0.3, 0.95);
    body(14, "#3a3733", 0.47, 0.62);
    pattern();
  };
  let [x, y] = CELLS.cover;
  iron(x + 96, y + 96, 92, true, () => {
    for (let u = -72; u <= 72; u += 12)
      for (let v = -72; v <= 72; v += 12)
        if (Math.hypot(u, v) < 72 && Math.hypot(u, v) > 22) P.fill(x + 93 + u, y + 93 + v, 7, 7, "#6d675d", 0.62, 0.4);
    P.disc(x + 96, y + 96, 17, "#645f56", 0.6, 0.45);
  });
  [x, y] = CELLS.chamber;
  iron(x + 96, y + 96, 92, false, () => {
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 10; j++) {
        const u = x + 28 + i * 15,
          v = y + 28 + j * 15,
          s = (i + j) % 2 ? 4 : -4;
        P.line([[u - 4, v - s], [u + 4, v + s]], 3.4, "#6d675d", 0.62, 0.42);
      }
    P.fill(x + 94, y + 16, 4, 160, "#121110", 0.3, 0.95);
  });
  [x, y] = CELLS.valve;
  iron(x + 48, y + 48, 44, true, () => P.fill(x + 42, y + 24, 12, 48, "#736d62", 0.62, 0.42));
  [x, y] = CELLS.gully;
  P.fill(x + 3, y + 3, 186, 90, "#4b4741", 0.56, 0.52);
  P.fill(x + 13, y + 12, 166, 72, "#0b0b0b", 0.2, 0.95);
  for (let i = 0; i < 11; i++) P.fill(x + 16 + i * 15, y + 12, 7, 72, "#5a554d", 0.6, 0.45);
  P.fill(x + 13, y + 45, 166, 6, "#5a554d", 0.6, 0.45);
  [x, y] = CELLS.grate;
  P.fill(x + 2, y + 2, 188, 188, "#35322d", 0.58, 0.55);
  for (let k = 0; k < 4; k++) {
    const r = k * 22;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * PI,
        run = [34 + r * 0.8, 48 + r * 0.8].map((d) => [x + 96 + d * Math.cos(a), y + 96 + d * Math.sin(a)]);
      if (Math.abs(run[1][0] - x - 96) < 88 && Math.abs(run[1][1] - y - 96) < 88) P.line(run, 5, "#0d0b0a", 0.25, 0.95);
    }
  }
  P.disc(x + 96, y + 96, 27, "#2c2017", 0.35, 0.98);
  P.speckle(x + 70, y + 70, 52, 52, 300, ["#5b4632", "#1a130d", "#7a5c33"], 0.7, 3);

  const m = new THREE.MeshStandardMaterial({ ...P.textures(0.9), roughness: 1, transparent: true, depthWrite: false });
  Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  Object.assign(m.userData, { ground: true, castShadow: false });
  return pave(m, { pave: "SHEET" });
}
// Lay one cell flat, its top pointing along (dx, dz).
function stamper(B, material) {
  return (cell, x, z, w, l, dx, dz, y = -0.124, part) => {
    let [u, v, a, b] = CELLS[cell];
    if (part) [u, a] = [u + rand() * (a - part), part];
    const g = new THREE.PlaneGeometry(w, l),
      uv = g.attributes.uv,
      tall = cell === "band" || cell === "trench";
    for (let i = 0; i < 4; i++) {
      const [s, t] = tall ? [uv.getY(i), uv.getX(i)] : [uv.getX(i), uv.getY(i)];
      uv.setXY(i, (u + 2 + s * (a - 4)) / 1024, 1 - (v + 2 + (1 - t) * (b - 4)) / 1024);
    }
    B.add(g, material, x, y, z, -PI / 2, 0, Math.atan2(-dx, -dz), 1, 1, 1, true);
  };
}
function markings(stamp) {
  // Zebras: bars half a metre wide, the wheel tracks worn thinner.
  for (const [x, z, a] of crossings) {
    const c = Math.cos(a),
      s = Math.sin(a);
    for (let d = -17; d <= 17; d += 1.02) {
      const u = x - d * s,
        v = z + d * c;
      if ([-1.75, 0, 1.75].every((t) => [-0.42, 0.42].every((k) => carriageway(u + t * c - k * s, v + t * s + k * c))))
        stamp("band", u, v, 0.5, 3.3, c, s, -0.124, 300);
    }
  }
  const dash = (lane, side, off, s, len, w = 0.12, part = 260) => {
    const [ax, az] = spot(lane, s, side, off),
      [bx, bz] = spot(lane, s + len, side, off);
    if (!Number.isFinite(ax + bx) || zebraDistance((ax + bx) / 2, (az + bz) / 2) < 2.4 + len / 2) return;
    stamp("band", (ax + bx) / 2, (az + bz) / 2, w, Math.hypot(bx - ax, bz - az), bx - ax, bz - az, -0.124, part);
  };
  const symbol = (cell, lane, side, off, s, w, l, heading, y = -0.123) => {
    const [x, z] = spot(lane, s, side, off),
      a = avenues[lane.a];
    if (Number.isFinite(x) && zebraDistance(x, z) > l / 2 + 3) stamp(cell, x, z, w, l, a.dx * heading, a.dz * heading, y);
  };
  for (const lane of lanes) {
    const { from, to } = lane;
    if (lane.line) for (let s = from; s < to; s += 5) dash(lane, "r", lane.line, s, 3);
    if (lane.dash) for (let s = from; s < to; s += 5) dash(lane, "r", lane.dash, s, 1.5);
    if (lane.bus) {
      const { kerb, off, heading } = lane.bus;
      for (let s = from; s < to; s += 2.5) dash(lane, kerb, off + 1.7, s, 2.5, 0.2, 300);
      for (let s = from + 12; s < to; s += 44) symbol("bus", lane, kerb, off, s, 1.7, 3.6, heading);
      for (let s = from + 24; s < to; s += 44) symbol("bike", lane, kerb, off, s, 1.1, 1.3, heading);
    }
    for (const side of ["l", "r"]) {
      const cycle = lane[side]?.cycle;
      if (!cycle) continue;
      for (let s = from; s < to; s += 2) if (straight(lane, s, side)) dash(lane, side, cycle, s, 2, 0.14, 300);
      if (lane[side].twoWay) for (let s = from; s < to; s += 2.6) dash(lane, side, cycle / 2, s, 1.2, 0.09, 120);
      for (let s = from + 8, i = 0; s < to; s += 27, i++) {
        const back = lane[side].twoWay ? (i % 2 ? 1 : -1) : lane[side].heading;
        symbol("bike", lane, side, lane[side].twoWay ? cycle * (back > 0 ? 0.76 : 0.25) : cycle / 2, s, 0.95, 1.15, back);
      }
    }
    // Arrows before the far junction and before the square.
    const [l, r] = between(lane, to - 8);
    if (lane.line || lane.dash) {
      symbol("arrow", lane, "r", (lane.line ?? lane.dash) - 1.7, to - 14, 0.95, 3.2, lane.heading ?? 1);
      symbol("fork", lane, "r", (lane.line ?? lane.dash) + (r - l > 9 ? 1.6 : 1.4), from + 12, 1.3, 3.2, -1);
    }
  }
  for (const { lane, side, s, first } of bays) {
    const corner = (v) => {
      const [ax, az] = spot(lane, v, side, 0.42),
        [bx, bz] = spot(lane, v, side, 2.08);
      stamp("band", (ax + bx) / 2, (az + bz) / 2, 0.1, Math.hypot(bx - ax, bz - az), bx - ax, bz - az, -0.123, 200);
      dash(lane, side, 2.04, v - 0.35, 0.7, 0.1, 90);
    };
    if (first) corner(s);
    corner(s + 5.3);
  }
}
function repairs(stamp) {
  // Trenches, square patches, sealed cracks and the lids over the networks.
  for (const lane of lanes) {
    const a = avenues[lane.a];
    for (let s = lane.from; s < lane.to; s += 4 + rand() * 7) {
      const [l, r] = between(lane, s);
      if (!(r - l > 4)) continue;
      const t = l + 1 + rand() * (r - l - 2),
        [x, z] = at(a, s, t),
        turn = (rand() - 0.5) * 0.06,
        dx = a.dx + turn * a.dz,
        dz = a.dz - turn * a.dx;
      const k = rand();
      // The road itself already carries its patches and cracks; only dug trenches are added.
      if (k < 0.06 && t - l > 2 && r - t > 2) stamp("trench", x, z, 0.75 + rand() * 0.4, 9 + rand() * 12, dx, dz, -0.127, 700);
      else if (k < 0.12) {
        const mid = at(a, s, (l + r) / 2);
        stamp("trench", ...mid, 0.7, r - l - 0.8, -a.dz, a.dx, -0.127, 600);
      } else if (k < 0.4) continue;
      else if (k < 0.7) stamp("cover", x, z, 0.82, 0.82, dx, dz, -0.121);
      else if (k < 0.86) stamp("chamber", x, z, 0.76, 0.76, dx, dz, -0.121);
      else stamp("valve", x, z, 0.24, 0.24, dx, dz, -0.121);
    }
  }
  // Gullies sit in the channel, tight against the kerb, every thirty metres.
  let run = 0;
  for (const polygon of map.roads)
    for (const ring of polygon)
      ring.forEach(([x, z], i) => {
        const [u, v] = ring[(i + 1) % ring.length],
          L = Math.hypot(u - x, v - z);
        run += L;
        if (run < 27 || L < 1.2 || cut(x, z, u, v)) return;
        const nx = (v - z) / L,
          nz = -(u - x) / L,
          X = (x + u) / 2,
          Z = (z + v) / 2;
        for (const s of [-1, 1]) {
          const [a, b] = [X + s * 0.24 * nx, Z + s * 0.24 * nz];
          if (!carriageway(a, b) || carriageway(X - s * 0.4 * nx, Z - s * 0.4 * nz) || zebraDistance(a, b) < 3) continue;
          stamp("gully", a, b, 0.72, 0.37, nx, nz, -0.121);
          if (carriageway(a + s * 2.3 * nx, b + s * 2.3 * nz)) stamp("cover", a + s * 2.3 * nx, b + s * 2.3 * nz, 0.82, 0.82, nx, nz, -0.121);
          run = 0;
          return;
        }
      });
}
const inside = (ring, x, z) => {
  let on = false;
  ring.forEach(([a, b], i) => {
    const [c, d] = ring[(i + 1) % ring.length];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) on = !on;
  });
  return on;
};
// Tree-lined central reservations are packed sand, not asphalt.
const walks = [["wilson", 60], ["wilson", 140], ["mandel", 60], ["mandel", 118]].map(([a, s]) =>
  at(avenues[a], s, a === "wilson" ? 0.5 : -1.2)
);
export function roadway(B, M, trees) {
  const kerb = kerbMaterial(),
    stamp = stamper(B, markingMaterial());
  // The roadbed runs under everything, except where a stair goes down through it.
  const bed = [[-246, 45], [246, 45], [246, 326], [-246, 326]];
  B.add(shape([bed, ...openings()]), M.asphalt, 0, -0.13, 0, -PI / 2, 0, 0, 1, 1, 1, true);
  for (const [a, b] of [[-246, -74], [74, 246]]) B.span(a, b, -0.34, -0.13, 12, 45, M.asphalt);
  for (const polygon of map.paving) {
    const near = ramps.filter((r) => polygon[0].some(([x, z]) => Math.hypot(x - r.x, z - r.z) < 200));
    const cutOut = polygon.map((ring) => near.reduce(notch, ring));
    const sand = walks.some(([x, z]) => inside(polygon[0], x, z));
    B.add(shape([...cutOut, ...openings(polygon[0])]), sand ? M.gravel : M.sidewalk, 0, 0, 0, -PI / 2, 0, 0, 1, 1, 1, true);
  }
  for (const r of ramps) slope(B, M.sidewalk, r);
  kerbs(B, kerb);
  markings(stamp);
  repairs(stamp);
  // The dashed ring round the square and the lane under the esplanade.
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * 2 * PI,
      x = 56 * Math.sin(a),
      z = 130 + 56 * Math.cos(a);
    if (z > 108 && carriageway(x, z) && clearOfZebra(x, z, 3)) stamp("band", x, z, 0.12, 1.6, Math.cos(a), -Math.sin(a), -0.124, 200);
  }
  for (let x = -42; x < 44; x += 5) if (clearOfZebra(x, 94, 3)) stamp("band", x, 94, 0.12, 1.7, 1, 0, -0.124, 200);
  for (const [x, z] of trees)
    if (z > 50 && Math.hypot(x, z - 115) >= 95 && !carriageway(x, z)) stamp("grate", x, z, 1.5, 1.5, 1, 0, 0.008);
}
