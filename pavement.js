// One 25 cm grid for tyres, spray and the wetness shader. The second channel
// holds the stationary lanterns' falloff, even outside the dynamic light budget.
import * as THREE from "./vendor/three.module.js";

const N = 1024,
  SIZE = 256,
  SCALE = N / SIZE;
const pixels = new Uint8Array(N * N * 2);
const map = new THREE.DataTexture(pixels, N, N, THREE.RGFormat);
map.minFilter = map.magFilter = THREE.LinearFilter;
map.needsUpdate = true;
export const pavement = { weatherFilm: { value: new THREE.Vector3(1,0,0) }, streetMap: { value: map }, nightLight: { value: 0 }, waterClock: { value: 0 } };
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const clamp = (t) => Math.max(0, Math.min(1, t));
function hash(x, y) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x05491333);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z) {
  const a = Math.floor(x),
    b = Math.floor(z),
    u = ease(x - a),
    v = ease(z - b);
  return mix(mix(hash(a, b), hash(a + 1, b), u), mix(hash(a, b + 1), hash(a + 1, b + 1), u), v);
}
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / SCALE - 128,
      z = (j + 0.5) / SCALE - 128;
    const u = x + 3.1,
      v = z - 12;
    const basin =
      0.54 * noise(u * 0.11 + 1.6, v * 0.16 + 10) +
      0.25 * noise(u * 0.32, v * 0.42) +
      0.14 * noise(u * 0.84, v * 0.92) +
      0.07 * hash(i, j);
    const gutter = Math.abs(Math.abs(z) - 72);
    const low = gutter > 6.85 && gutter < 7.5 ? 0.14 : gutter < 7 ? 0.045 : 0;
    pixels[2 * (i + j * N)] = Math.round(255 * clamp(basin + low));
  }
export function bakeLights(lamps) {
  for (let i = 1; i < pixels.length; i += 2) pixels[i] = 0;
  for (const { x, z, r = 11, power = 1 } of lamps) {
    const u = (x + 128) * SCALE - 0.5,
      v = (z + 128) * SCALE - 0.5,
      rad = r * SCALE;
    for (let j = Math.max(0, Math.ceil(v - rad)); j < Math.min(N, v + rad); j++)
      for (let i = Math.max(0, Math.ceil(u - rad)); i < Math.min(N, u + rad); i++) {
        const d2 = ((i - u) ** 2 + (j - v) ** 2) / (rad * rad),
          k = 2 * (j * N + i) + 1;
        if (d2 < 1) pixels[k] = Math.min(255, pixels[k] + Math.round((255 * power * (1 - d2) ** 2) / (1 + d2 * 5)));
      }
  }
  map.needsUpdate = true;
}
export function wetness(x, z) {
  const u = clamp(x / SIZE + 0.5) * N - 0.5,
    v = clamp(z / SIZE + 0.5) * N - 0.5;
  const i = Math.max(0, Math.min(N - 2, Math.floor(u))),
    j = Math.max(0, Math.min(N - 2, Math.floor(v)));
  const k = 2 * (j * N + i),
    b = k + 2 * N;
  const w =
    mix(mix(pixels[k], pixels[k + 2], clamp(u - i)), mix(pixels[b], pixels[b + 2], clamp(u - i)), clamp(v - j)) / 255;
  const {x: fill, y: film} = pavement.weatherFilm.value;
  return mix(film, fill, ease(clamp((w - 0.555) / 0.115)));
}
// Read every physics tick. No puddles on raised ramps or loose gravel.
export function surfaceAt(x, z, basin, ground, feature) {
  const ax = Math.abs(x),
    az = Math.abs(z);
  if (basin) return { grip: 0.62, rolling: 1.05, wet: 1, rough: 0.12 };
  if (feature > ground + 0.015 && feature > 0) return { grip: 1, rolling: 0, wet: 0, rough: 0.08 };
  if (ax > 60 && ax < 80.5 && az < 64.2) return { grip: 0.74, rolling: 0.45, wet: 0, rough: 0.8 };
  const cobble = (az > 64.5 && az < 65.1) || (az > 78.9 && az < 79.5);
  const wet = wetness(x, z);
  return {
    grip: (cobble ? 0.88 : 1) * (1 - 0.24 * wet - 0.31 * pavement.weatherFilm.value.z),
    rolling: (cobble ? 0.15 : 0) + 0.16 * wet,
    wet,
    rough: cobble ? 1 : 0.12,
  };
}
