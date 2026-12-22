import * as THREE from "./vendor/three.module.js";

// Ground textures grown stone by stone instead of scanned, so they tile, stay
// free of one-off cracks and keep the true size of every grain.
const N = 512;
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Rounded stones pressed into a bed. Taller stones cover lower ones.
// Every texel gets a height, a brightness and an index into the palette.
function bed({ seed, count, size, relief, squash = 0.6, swell = 0.035, grain = 0.16, floor = [0.8, 0.16], tone, tints }) {
  const rnd = dice(seed),
    height = new Float32Array(N * N),
    shade = new Float32Array(N * N),
    kind = new Uint8Array(N * N);
  // Slow swell from footsteps, wheels and rain.
  const waves = Array.from({ length: 9 }, () => [1 + ((rnd() * 5) | 0), ((rnd() * 9) | 0) - 4, rnd() * 6.28, 0.4 + rnd()]);
  const row = new Float32Array(N);
  for (let y = 0; y < N; y++) {
    row.fill(0);
    for (const [u, v, p, a] of waves) {
      const step = (u / N) * 6.2832,
        start = ((v * y) / N) * 6.2832 + p;
      for (let x = 0; x < N; x++) row[x] += a * Math.sin(start + step * x);
    }
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      height[i] = row[x] * swell + rnd() * grain;
      shade[i] = floor[0] + rnd() * floor[1] + row[x] * 0.008;
    }
  }
  for (let n = 0; n < count; n++) {
    const r = size(rnd),
      cx = rnd() * N,
      cy = rnd() * N,
      a = rnd() * 3.14,
      q = squash + rnd() * (1 - squash),
      bright = tone(rnd),
      tint = 1 + ((rnd() * tints) | 0),
      sink = relief * (0.55 + rnd() * 0.45),
      c = Math.cos(a),
      s = Math.sin(a),
      k = Math.ceil(r);
    for (let j = -k; j <= k; j++)
      for (let i = -k; i <= k; i++) {
        const u = (i * c + j * s) / r,
          v = (j * c - i * s) / (r * q),
          d = u * u + v * v;
        if (d > 1) continue;
        const at = ((((cy + j) | 0) + N) % N) * N + ((((cx + i) | 0) + N) % N),
          dome = Math.sqrt(1 - d),
          top = 0.12 + dome * (0.16 + r * 0.1) * sink;
        if (top < height[at] - 0.02) continue;
        height[at] = top;
        shade[at] = bright * (0.82 + 0.18 * dome);
        kind[at] = tint;
      }
  }
  return { height, shade, kind, rnd };
}

function paint(fill, srgb) {
  const data = new Uint8Array(N * N * 4);
  for (let y = 0, i = 0; y < N; y++)
    for (let x = 0; x < N; x++, i++) {
      const [r, g, b, a = 255] = fill(i, x, y);
      data[i * 4] = Math.max(0, Math.min(255, r));
      data[i * 4 + 1] = Math.max(0, Math.min(255, g));
      data[i * 4 + 2] = Math.max(0, Math.min(255, b));
      data[i * 4 + 3] = Math.max(0, Math.min(255, a));
    }
  return tiled(data, N, srgb);
}
function tiled(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const slopes = (height, strength) => {
  const at = (x, y) => height[((y + N) % N) * N + ((x + N) % N)];
  return paint((i, x, y) => {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength,
      dy = (at(x, y - 1) - at(x, y + 1)) * strength,
      l = 127 / Math.hypot(dx, dy, 1);
    return [128 + dx * l, 128 + dy * l, 128 + l];
  });
};
// Colour with the height in its alpha, slopes, roughness.
function maps(b, palette, { bright, slope, rough }) {
  let top = 0;
  for (const h of b.height) top = Math.max(top, h);
  return [
    paint((i) => {
      const [r, g, bl] = palette[b.kind[i]],
        v = bright * b.shade[i];
      return [v * r, v * g, v * bl, (255 * b.height[i]) / top];
    }, true),
    slopes(b.height, slope),
    paint((i) => {
      const v = rough(b, i) + (b.rnd() - 0.5) * 30;
      return [v, v, v];
    }),
  ];
}

// Fine stabilised grit, as on the garden walks.
export const gritMaps = () =>
  maps(
    bed({
      seed: 7,
      count: 21000,
      size: (r) => 0.9 + r() * 1.3 + r() ** 7 * 3.4,
      relief: 1.3,
      tone: (r) => 0.68 + r() * 0.5,
      tints: 6,
    }),
    [[1.04, 0.955, 0.8], [1.08, 0.955, 0.76], [1, 0.955, 0.85], [1.05, 0.93, 0.78], [0.96, 0.93, 0.86], [1.1, 0.98, 0.8], [0.9, 0.86, 0.78]],
    { bright: 176, slope: 1.5, rough: () => 226 }
  );
// Road asphalt: crushed stone up to a centimetre, worn flush, in black binder.
export const asphaltMaps = () =>
  maps(
    bed({
      seed: 91,
      count: 15500,
      size: (r) => 0.8 + r() * 1.1 + r() ** 4 * 2.5,
      relief: 0.62,
      squash: 0.5,
      swell: 0.03,
      grain: 0.2,
      floor: [0.43, 0.2],
      tone: (r) => 0.66 + r() * 0.36 + r() ** 9 * 0.42,
      tints: 5,
    }),
    [[1, 0.99, 0.97], [1, 1, 1], [1.05, 0.99, 0.91], [0.95, 0.99, 1.04], [1.03, 1, 0.95], [0.92, 0.93, 0.95]],
    { bright: 118, slope: 1.25, rough: (b, i) => (b.kind[i] ? 196 : 232) }
  );
// Mastic asphalt of a Paris pavement: smooth, grey, with pale grit rolled in.
export const footwayMaps = () =>
  maps(
    bed({
      seed: 433,
      count: 6200,
      size: (r) => 0.7 + r() * 0.9 + r() ** 5 * 1.1,
      relief: 0.4,
      swell: 0.05,
      grain: 0.12,
      floor: [0.72, 0.16],
      tone: (r) => 0.8 + r() * 0.34 + r() ** 8 * 0.4,
      tints: 4,
    }),
    [[1, 0.985, 0.955], [1.02, 1, 0.96], [1.04, 0.985, 0.91], [0.97, 0.99, 1], [1, 0.97, 0.92]],
    { bright: 133, slope: 0.95, rough: (b, i) => (b.kind[i] ? 200 : 224) }
  );
// Kerb granite: interlocked crystals of white feldspar, grey quartz, black mica.
export const graniteMaps = () => {
  const b = bed({
    seed: 1709,
    count: 16500,
    size: (r) => 1.6 + r() * 2.6 + r() ** 5 * 3,
    relief: 0.12,
    squash: 0.45,
    swell: 0.02,
    grain: 0.05,
    floor: [0.8, 0.1],
    tone: (r) => 0.86 + r() * 0.24,
    tints: 9,
  });
  const white = [1.03, 1.01, 0.97],
    quartz = [0.85, 0.85, 0.85],
    rose = [1, 0.93, 0.87],
    mica = [0.5, 0.5, 0.52];
  return maps(b, [quartz, white, quartz, white, rose, mica, white, quartz, white, mica], {
    bright: 168,
    slope: 1.6,
    rough: (_, i) => (b.kind[i] === 5 || b.kind[i] === 9 ? 128 : 178),
  });
};

// Four independent layers of tiling cloud noise. The shaders read it as a
// texture and the tyres read the very same bytes, so both see the same puddle.
export const NOISE = 256;
export const noiseBytes = (() => {
  const rnd = dice(5501),
    out = new Uint8Array(NOISE * NOISE * 4),
    sum = new Float32Array(NOISE * NOISE);
  const base = [4, 4, 6, 10];
  for (let ch = 0; ch < 4; ch++) {
    sum.fill(0);
    let amp = 1,
      total = 0;
    for (let cells = base[ch]; cells <= 128; cells *= 2, amp *= 0.52) {
      total += amp;
      const grid = Float32Array.from({ length: cells * cells }, rnd),
        k = cells / NOISE;
      for (let y = 0, i = 0; y < NOISE; y++) {
        const v = y * k,
          b = Math.floor(v),
          t = v - b,
          fv = t * t * (3 - 2 * t),
          r0 = b * cells,
          r1 = ((b + 1) % cells) * cells;
        for (let x = 0; x < NOISE; x++, i++) {
          const u = x * k,
            a = Math.floor(u),
            s = u - a,
            fu = s * s * (3 - 2 * s),
            a1 = (a + 1) % cells,
            p = grid[r0 + a] + (grid[r0 + a1] - grid[r0 + a]) * fu,
            q = grid[r1 + a] + (grid[r1 + a1] - grid[r1 + a]) * fu;
          sum[i] += amp * (p + (q - p) * fv);
        }
      }
    }
    // Stretch the sum, which crowds around one half, over the whole byte.
    for (let i = 0; i < sum.length; i++)
      out[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + (sum[i] / total - 0.5) * 1.9))));
  }
  return out;
})();
export const noiseTexture = () => tiled(noiseBytes, NOISE, false);
// What texture2D() returns for one layer at the finest level.
export function noiseAt(layer, u, v) {
  u = u * NOISE - 0.5;
  v = v * NOISE - 0.5;
  const a = Math.floor(u),
    b = Math.floor(v),
    s = u - a,
    t = v - b,
    x0 = a & 255,
    x1 = (a + 1) & 255,
    y0 = (b & 255) * NOISE,
    y1 = ((b + 1) & 255) * NOISE;
  const n = (i) => noiseBytes[i * 4 + layer];
  return ((n(y0 + x0) * (1 - s) + n(y0 + x1) * s) * (1 - t) + (n(y1 + x0) * (1 - s) + n(y1 + x1) * s) * t) / 255;
}
