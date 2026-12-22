import { carriageway, groundHeight, flights } from "./terrain.js";
import { shelter } from "./district.js";
import { map as city } from "./geodata.js";
import { bedAt, turfAt, wearAt } from "./park-plan.js";
import { courtPaved } from "./court-plan.js";
import { noiseAt, noiseTexture } from "./grit.js";
// One ground field for the tyres, the spray and the shaders in paving.js.
import * as THREE from "./vendor/three.module.js";

// Channels, in metres unless said otherwise:
//  r  how deep a downpour would fill this spot, in millimetres
//  g  the stationary lanterns' falloff, even outside the dynamic light budget
//  b  beyond the square: distance to the kerb, positive on the carriageway.
//     On the square: how much the stone is walked on, 0 to 1
//  a  distance to the edge of the nearest repair, positive inside it
export const FIELD = { x: -224, z: -236, w: 896, h: 1088, cell: 0.5 };
const { w: W, h: H, cell: CELL } = FIELD;
const X = (i) => FIELD.x + (i + 0.5) * CELL,
  Z = (j) => FIELD.z + (j + 0.5) * CELL;
const half = THREE.DataUtils.toHalfFloat;
const clamp = (t) => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(x, y) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x05491333);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The square is laid in slabs of 2.52 by 1.26 m, every other course shifted by
// half. Each slab has its own shade, settlement and tilt.
export const SLAB = [2.52, 1.26];
const DICE = 64;
export const slabBytes = Uint8Array.from({ length: DICE * DICE * 4 }, (_, i) => 255 * hash(i % 251, 17 + ((i / 251) | 0)));
export const paved = (x, z) => z < 45 && z > -35.35 && (Math.abs(x) < 72 || z > 12);

// Exact distance to the kerbs near them, so gutters and wheel tracks stay crisp.
const REACH = 11;
function kerbs() {
  const d = new Float32Array(W * H).fill(REACH);
  for (const region of city.roads)
    for (const path of region)
      path.forEach(([x, z], n) => {
        const [u, v] = path[(n + 1) % path.length],
          dx = u - x,
          dz = v - z,
          l2 = dx * dx + dz * dz || 1;
        // The outline is cut off at the edge of the map, not by a kerb.
        if ((x === u && Math.abs(x) > 240) || (z === v && z > 320)) return;
        const col = (t) => Math.max(0, Math.min(W, Math.round((t - FIELD.x) / CELL))),
          row = (t) => Math.max(0, Math.min(H, Math.round((t - FIELD.z) / CELL)));
        for (let j = row(Math.min(z, v) - REACH); j < row(Math.max(z, v) + REACH); j++)
          for (let i = col(Math.min(x, u) - REACH); i < col(Math.max(x, u) + REACH); i++) {
            const px = X(i) - x,
              pz = Z(j) - z,
              t = clamp((px * dx + pz * dz) / l2),
              e = (px - t * dx) ** 2 + (pz - t * dz) ** 2,
              k = j * W + i;
            if (e < d[k] * d[k]) d[k] = Math.sqrt(e);
          }
      });
  for (let j = 0; j < H; j++) if (Z(j) > 45) for (let i = 0; i < W; i++) if (!carriageway(X(i), Z(j))) d[j * W + i] *= -1;
  return d;
}

// Where people walk: from the place to the terrace, and across to both wings.
const WALKS = [
  [0, 70, 0, -20, 5],
  [-20, 66, -3, 20, 2.6],
  [20, 66, 4, 18, 2.6],
  [-60, -13, 60, -13, 3.2],
  [-27, 35, 27, 35, 2.2],
  [-3, 8, -48, -16, 2.4],
  [3, 8, 48, -16, 2.4],
];
function trodden(x, z) {
  if (!paved(x, z)) return 0;
  let most = 0;
  for (const [a, b, c, d, r] of WALKS) {
    const t = clamp(((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2));
    const e = ((x - a - t * (c - a)) ** 2 + (z - b - t * (d - b)) ** 2) / (r * r);
    if (e < 5) most = Math.max(most, Math.exp(-e));
  }
  return most;
}

// Trenches dug for pipes and cables, filled in with whatever asphalt was at hand.
function repairs(kerb) {
  const d = new Float32Array(W * H).fill(-1);
  for (let n = 0; n < 620; n++) {
    const i = 4 + ((hash(n, 1) * (W - 8)) | 0),
      j = ((45 - FIELD.z) / CELL + 6 + hash(n, 2) * (H - 10 - (45 - FIELD.z) / CELL)) | 0,
      k = j * W + i,
      road = kerb[k] > 0;
    const wide = 0.55 + hash(n, 3) * (road ? 0.6 : 0.35),
      long = (road ? 1.1 : 0.8) + hash(n, 4) ** 3 * 4.5;
    if (Math.abs(kerb[k]) < wide + 0.35 || Math.abs(kerb[k]) > 8) continue;
    // Along the street most of the time, sometimes straight across it.
    let ax = kerb[k + W] - kerb[k - W],
      az = kerb[k - 1] - kerb[k + 1];
    const l = Math.hypot(ax, az) || 1;
    [ax, az] = hash(n, 5) < 0.25 && Math.abs(kerb[k]) > long + 0.4 ? [az / l, -ax / l] : [ax / l, az / l];
    const r = Math.ceil((long + 1.6) / CELL);
    for (let v = Math.max(0, j - r); v < Math.min(H, j + r); v++)
      for (let u = Math.max(0, i - r); u < Math.min(W, i + r); u++) {
        const px = X(u) - X(i),
          pz = Z(v) - Z(j),
          e = Math.min(long - Math.abs(px * ax + pz * az), wide - Math.abs(px * az - pz * ax)),
          q = v * W + u;
        if (e > d[q] && kerb[q] > 0 === road) d[q] = Math.min(e, 1);
      }
  }
  return d;
}

// The relief too shallow to model: hollows worn into the stone, wheel ruts,
// cambered roads and dished gutters. Millimetres on top of the real terrain.
const HOLLOWS = [
  [2.6, 15.5, 2.9, 1.7, 40],
  [-5.2, 5.5, 2.4, 1.5, 34],
  [-1.2, -9, 3.2, 1.6, 40],
];
const STEPS = flights.map(([start, end]) => [end - 0.1, start + 0.1]);
function relief(x, z, kerb) {
  const u = 0.8 * x + 0.6 * z,
    v = 0.8 * z - 0.6 * x;
  let h = 66 * (noiseAt(2, u / 53, v / 53) - 0.5) + 52 * (noiseAt(3, v / 41, u / 41) - 0.5);
  if (z > 45) {
    h *= 1.25;
    if (kerb > 0) {
      const lane = Math.abs((((kerb - 2.1) / 3.1) % 1) * 3.1 - 1.55);
      h += 14 * Math.min(4, kerb) - 62 * (1 - ease(0.1, 1.2, kerb));
      if (kerb > 2.3) h -= 18 * (1 - ease(0.1, 0.55, Math.abs(lane - 0.8)));
    } else h += 11 * Math.min(4, -kerb);
    return h;
  }
  for (const [a, b, rx, rz, deep] of HOLLOWS) h -= deep * Math.exp(-(((x - a) / rx) ** 2) - ((z - b) / rz) ** 2);
  // Rain runs off the treads and gathers at the foot of each flight.
  for (const [end] of STEPS) if (z < end) h -= 26 * Math.exp((z - end) * 2.6);
  return h - 14 * trodden(x, z);
}

const DEEPEST = 24;
// Fill every hollow to its lowest rim: a priority flood from the edge of the
// map inwards, over buckets one half millimetre high.
function flood(kerb) {
  const first = Math.round((-36 - FIELD.z) / CELL),
    rows = H - first,
    n = W * rows,
    ground = new Int32Array(n);
  let low = Infinity,
    high = -Infinity;
  for (let j = 0, k = 0; j < rows; j++)
    for (let i = 0; i < W; i++, k++) {
      const x = X(i),
        z = Z(j + first),
        h = Math.round(2 * (1000 * groundHeight(x, z) + relief(x, z, kerb[k + first * W])));
      ground[k] = h;
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  const water = Int32Array.from(ground),
    head = new Int32Array(high - low + 1).fill(-1),
    next = new Int32Array(n),
    seen = new Uint8Array(n);
  const push = (k, level) => {
    seen[k] = 1;
    water[k] = level;
    next[k] = head[level - low];
    head[level - low] = k;
  };
  for (let k = 0; k < n; k++) if (k < W || k >= n - W || k % W === 0 || k % W === W - 1) push(k, ground[k]);
  // A drain in every stretch of ground, or whole streets would become lakes.
  const span = 11 / CELL;
  for (let j = 0; j < rows / span - 1; j++)
    for (let i = 0; i < W / span - 1; i++) {
      const k = Math.floor((j + 0.15 + 0.7 * hash(i, j + 71)) * span) * W + Math.floor((i + 0.15 + 0.7 * hash(i + 37, j)) * span);
      if (!seen[k]) push(k, ground[k]);
    }
  for (let b = 0; b < head.length; b++)
    while (head[b] >= 0) {
      const k = head[b];
      head[b] = next[k];
      for (const q of [k - 1, k + 1, k - W, k + W]) if (q >= 0 && q < n && !seen[q]) push(q, Math.max(ground[q], b + low));
    }
  const deep = new Float32Array(W * H);
  for (let k = 0; k < n; k++) {
    const z = Z(((k / W) | 0) + first);
    if (shelter(X(k % W), z)) deep[k + first * W] = -DEEPEST;
    // Treads are laid to shed water.
    // Even the deepest hollow dries out within a sunny day.
    else if (!STEPS.some(([a, b]) => z > a && z < b)) deep[k + first * W] = DEEPEST * (1 - Math.exp((ground[k] - water[k]) / (2 * DEEPEST)));
  }
  return deep;
}

// Kerbs run at every angle through a half-metre grid. Average the gutter along
// them, and carry it under the kerb so the waterline meets the stone cleanly.
function alongKerbs(deep, kerb) {
  const near = [];
  for (let k = W + 1; k < W * H - W - 1; k++) if (kerb[k] > -0.95 && kerb[k] < 1 && Z((k / W) | 0) > 45) near.push(k);
  for (let pass = 0; pass < 3; pass++) {
    const from = deep.slice();
    for (const k of near) {
      let sum = 0,
        n = 0;
      for (const row of [k - W, k, k + W])
        for (let q = row - 1; q <= row + 1; q++)
          if (kerb[q] > 0 || pass) {
            sum += from[q];
            n++;
          }
      if (n) deep[k] = sum / n;
    }
  }
  return deep;
}

const kerb = kerbs(),
  pools = alongKerbs(flood(kerb), kerb),
  patches = repairs(kerb),
  texels = new Uint16Array(W * H * 4);
for (let j = 0, k = 0; j < H; j++)
  for (let i = 0; i < W; i++, k++) {
    texels[4 * k] = half(pools[k]);
    texels[4 * k + 2] = half(Z(j) > 45 ? kerb[k] : trodden(X(i), Z(j)));
    texels[4 * k + 3] = half(patches[k]);
  }
const field = new THREE.DataTexture(texels, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
field.minFilter = field.magFilter = THREE.LinearFilter;
field.needsUpdate = true;
const dice = new THREE.DataTexture(slabBytes, DICE, DICE);
dice.needsUpdate = true;

// weatherFilm: how full the puddles are, how wet everything else is, snow.
export const pavement = {
  weatherFilm: { value: new THREE.Vector3(1, 0, 0) },
  rainfall: { value: 0 },
  breeze: { value: 0.3 },
  streetMap: { value: field },
  groundNoise: { value: noiseTexture() },
  slabDice: { value: dice },
  nightLight: { value: 0 },
  waterClock: { value: 0 },
};

export function bakeLights(lamps) {
  const light = new Float32Array(W * H);
  for (const { x, z, r = 11, power = 1 } of lamps) {
    const u = (x - FIELD.x) / CELL - 0.5,
      v = (z - FIELD.z) / CELL - 0.5,
      rad = r / CELL;
    for (let j = Math.max(0, Math.ceil(v - rad)); j < Math.min(H, v + rad); j++)
      for (let i = Math.max(0, Math.ceil(u - rad)); i < Math.min(W, u + rad); i++) {
        const d2 = ((i - u) ** 2 + (j - v) ** 2) / (rad * rad);
        if (d2 < 1) light[j * W + i] += (power * (1 - d2) ** 2) / (1 + d2 * 5);
      }
  }
  for (let k = 0; k < light.length; k++) texels[4 * k + 1] = half(Math.min(1, light[k]));
  field.needsUpdate = true;
}

// Depth of standing water in millimetres; negative above the waterline. The
// shader evaluates the same sum, so spray starts where the reflection does.
const DRY_OUT = 21,
  BRIM = 3,
  SHED = 30;
export const WATER_GLSL = `
float waterDepth(float pool,float kerb,vec2 p,vec2 cell,vec4 stone){
 float h=pool+7.*(texture2D(groundNoise,p/3.1).r-.5)-${BRIM.toFixed(1)}-${DRY_OUT.toFixed(1)}*(1.-weatherFilm.x);
#ifdef PAVE_STONE
 vec2 dish=1.-pow(abs(cell*2.-1.),vec2(3.));
 h+=(stone.g-.5)*7.+3.*dish.x*dish.y-1.5;
#endif
#ifdef PAVE_WALK
 // Kerbstones shed their water into the gutter.
 h-=${SHED.toFixed(1)}*smoothstep(-1.3,-.85,kerb);
#endif
 return h;
}`;
export function waterDepth(x, z) {
  const u = clamp((x - FIELD.x) / (W * CELL)) * W - 0.5,
    v = clamp((z - FIELD.z) / (H * CELL)) * H - 0.5;
  const i = Math.max(0, Math.min(W - 2, Math.floor(u))),
    j = Math.max(0, Math.min(H - 2, Math.floor(v)));
  const k = j * W + i,
    s = clamp(u - i);
  const pool = mix(mix(pools[k], pools[k + 1], s), mix(pools[k + W], pools[k + W + 1], s), clamp(v - j));
  let h = pool + 7 * (noiseAt(0, x / 3.1, z / 3.1) - 0.5) - BRIM - DRY_OUT * (1 - pavement.weatherFilm.value.x);
  if (z > 45 && !carriageway(x, z)) {
    const edge = mix(mix(kerb[k], kerb[k + 1], s), mix(kerb[k + W], kerb[k + W + 1], s), clamp(v - j));
    h -= SHED * ease(-1.3, -0.85, edge);
  }
  if (paved(x, z)) {
    const b = z / SLAB[1],
      row = Math.floor(b),
      a = x / SLAB[0] + (row & 1) / 2,
      col = Math.floor(a);
    const dish = (1 - Math.abs((a - col) * 2 - 1) ** 3) * (1 - Math.abs((b - row) * 2 - 1) ** 3);
    h += (slabBytes[4 * ((row & 63) * DICE + (col & 63)) + 1] / 255 - 0.5) * 7 + 3 * dish - 1.5;
  }
  return h;
}
export const wetness = (x, z) => mix(pavement.weatherFilm.value.y, 1, ease(-0.4, 1.6, waterDepth(x, z)));

// How much standing water there is in each 8 m block and where it is deepest,
// for the mirror render.
const BLOCK = 16;
export const ponds = [];
for (let j = 0; j < H; j += BLOCK)
  for (let i = 0; i < W; i += BLOCK) {
    const deep = [];
    for (let v = 0; v < BLOCK; v++) for (let u = 0; u < BLOCK; u++) deep.push(pools[(j + v) * W + i + u]);
    const most = Math.max(...deep),
      k = deep.indexOf(most);
    if (most > BRIM - 3) ponds.push({ x: X(i + (k % BLOCK)), z: Z(j + ((k / BLOCK) | 0)), deep: deep.sort((a, b) => b - a) });
  }
export function pondArea(pond) {
  const edge = BRIM + DRY_OUT * (1 - pavement.weatherFilm.value.x);
  let n = 0;
  while (n < pond.deep.length && pond.deep[n] > edge) n++;
  return n * CELL * CELL;
}

// Read every physics tick. No puddles on raised ramps or loose gravel.
export function surfaceAt(x, z, basin, ground, feature) {
  const ax = Math.abs(x);
  if (basin) return { kind: "water", grip: 0.62, rolling: 1.05, wet: 1, rough: 0.12, loose: 0 };
  if (feature > ground + 0.015) return { kind: "ledge", grip: 1, rolling: 0, wet: 0, rough: 0.08, loose: 0 };
  // Turf is softer and slower than gravel, and bare earth lies in between.
  if (turfAt(x, z) > 0.05) return { kind: "grass", grip: 0.85, rolling: 0.5, wet: wetness(x, z) * 0.3, rough: 0.45, loose: 0.03 + 0.6 * wearAt(x, z) };
  if (bedAt(x, z) < 0) return { kind: "grass", bed: true, grip: 0.8, rolling: 0.6, wet: wetness(x, z) * 0.3, rough: 0.5, loose: 0.6 };
  if (z < -35.4 && (ax > 72 || z < -50 || ax < 36) && !courtPaved(x, z)) return { kind: "gravel", grip: 0.8, rolling: 0.35, wet: wetness(x, z) * 0.3, rough: 0.7, loose: 1 };
  const cobble = carriageway(x, z);
  const wet = wetness(x, z);
  return {
    kind: cobble ? "road" : "stone",
    grip: (cobble ? 0.88 : 1) * (1 - 0.24 * wet - 0.31 * pavement.weatherFilm.value.z),
    rolling: (cobble ? 0.15 : 0) + 0.16 * wet,
    wet,
    rough: cobble ? 1 : 0.12,
    loose: 0,
    open: true,
  };
}
// The same under one tyre: each wheel finds its own puddle.
export const wetUnder = (surface, x, z) => (surface.open ? wetness(x, z) : surface.wet);
