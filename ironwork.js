import * as THREE from "./vendor/three.module.js";
import { Faces } from "./faces.js";

// Balconies, window guards and grilles: eight cast and wrought patterns on one
// sheet. Each bar is drawn as a rounded ridge, and the ridge becomes a normal map,
// so the sun picks out the relief although every panel is a single quad.
const W = 1024,
  ROW = 256,
  ROWS = 8;
const METRES = 3.2;
export const PATTERN = { scrolls: 0, lyre: 1, guard: 2, deco: 3, door: 4, cellar: 5, cresting: 6, bars: 7 };

function strokes(g) {
  // One stroke, laid three times and narrower each time: a half-round section.
  const ridge = (w, path) => {
    for (const [k, v] of [[1, 95], [0.66, 165], [0.3, 255]]) {
      g.lineWidth = Math.max(1, w * k);
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      path();
      g.stroke();
    }
  };
  const line = (w, ...p) => ridge(w, () => p.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y)));
  const ring = (w, x, y, r, s = r, a = 0, b = 7) => ridge(w, () => g.ellipse(x, y, r, s, 0, a, b));
  const boss = (x, y, r) => {
    for (const [k, v] of [[1, 95], [0.75, 170], [0.45, 255]]) {
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.arc(x, y, r * k, 0, 7);
      g.fill();
    }
  };
  // A C-scroll with curled ends.
  const scroll = (w, x, y, s, fx = 1, fy = 1) =>
    ridge(w, () => {
      for (let i = 0; i <= 30; i++) {
        const a = i * 0.26,
          r = s * (1 - i / 34);
        g[i ? "lineTo" : "moveTo"](x + fx * Math.cos(a) * r, y + fy * (Math.sin(a) * r + s * 0.2));
      }
    });
  const leaf = (x, y, s, fx, fy) => {
    for (let k = 0; k < 4; k++) ridge(4, () => (g.moveTo(x, y), g.quadraticCurveTo(x + fx * s * (0.4 + k * 0.2), y + fy * s * 0.1, x + fx * s * (0.95 - k * 0.16), y + fy * s * (0.25 + k * 0.25))));
  };
  const rails = (top, second, third, low) => {
    line(13, [-9, top], [W + 9, top]);
    line(8, [-9, second], [W + 9, second]);
    if (third) line(8, [-9, third], [W + 9, third]);
    line(11, [-9, low], [W + 9, low]);
  };
  const rows = [
    // Running balcony: scrolls back to back between balusters.
    () => {
      for (let x = 0; x <= W; x += 128) {
        line(9, [x, 40], [x, 240]);
        boss(x, 140, 11);
        for (const f of [-1, 1]) {
          scroll(7, x + 64 + f * 26, 100, 22, f, 1);
          scroll(7, x + 64 + f * 26, 180, 22, f, -1);
          leaf(x + 64, 140, 40, f, -1);
          leaf(x + 64, 140, 40, f, 1);
        }
        ring(6, x + 64, 140, 9, 22);
        boss(x + 64, 140, 9);
        for (let k = 0; k < 4; k++) ring(5, x + 16 + k * 32, 48, 11, 9);
      }
      rails(18, 62, 0, 238);
    },
    // Lyres and lozenges.
    () => {
      for (let x = 0; x <= W; x += 102.4) {
        line(8, [x, 40], [x, 240]);
        for (const f of [-1, 1]) {
          ridge(7, () => (g.moveTo(x + 51 + f * 5, 226), g.bezierCurveTo(x + 51 + f * 52, 196, x + 51 + f * 14, 130, x + 51 + f * 34, 82)));
          scroll(5, x + 51 + f * 26, 84, 11, f, 1);
          line(5, [x + 51, 100], [x + 51 + f * 18, 146], [x + 51, 196]);
        }
        line(5, [x + 51, 74], [x + 51, 230]);
        boss(x + 51, 148, 9);
        ring(5, x + 26, 50, 9);
        ring(5, x + 77, 50, 9);
      }
      rails(18, 64, 0, 236);
    },
    // Window guard, cast in one piece round a medallion.
    () => {
      for (let x = 0; x <= W; x += 341.33) {
        const c = x + 170;
        ring(9, c, 138, 44, 56);
        ring(5, c, 138, 32, 43);
        for (let a = 0; a < 8; a++) line(5, [c, 138], [c + Math.cos(a * 0.785) * 30, 138 + Math.sin(a * 0.785) * 40]);
        boss(c, 138, 13);
        for (const f of [-1, 1]) {
          scroll(8, c + f * 84, 104, 34, f, 1);
          scroll(8, c + f * 84, 176, 30, f, -1);
          scroll(6, c + f * 136, 140, 26, -f, 1);
          leaf(c + f * 48, 100, 58, f, -0.6);
          leaf(c + f * 48, 180, 58, f, 0.6);
          line(7, [c + f * 170, 30], [c + f * 170, 244]);
        }
      }
      rails(20, 52, 0, 236);
    },
    // Between the wars: tight verticals, a sunburst, hammered flats.
    () => {
      for (let x = 0; x <= W; x += 32) line(7, [x, 40], [x, 240]);
      for (let x = 128; x < W; x += 256) {
        for (let k = 0; k < 9; k++) line(5, [x, 236], [x + Math.cos(Math.PI * (k / 8)) * 92, 236 - Math.sin(Math.PI * (k / 8)) * 150]);
        ring(9, x, 236, 92, 150, Math.PI, 2 * Math.PI);
        ring(6, x, 236, 40, 62, Math.PI, 2 * Math.PI);
      }
      rails(16, 44, 0, 238);
    },
    // Street door: dense scrollwork over glass.
    () => {
      for (let x = 0; x <= W; x += 64) line(8, [x, 6], [x, 250]);
      for (let x = 32; x < W; x += 64)
        for (let y = 40; y < 250; y += 58) {
          for (const f of [-1, 1]) scroll(5, x + f * 12, y, 12, f, y % 2 ? 1 : -1);
          boss(x, y + 26, 5);
        }
      rails(10, 0, 128, 246);
    },
    // Cellar light: a pierced plate.
    () => {
      g.fillStyle = "rgb(120,120,120)";
      g.fillRect(0, 8, W, 240);
      g.globalCompositeOperation = "destination-out";
      for (let x = 26; x < W; x += 52)
        for (let y = 38; y < 240; y += 45) {
          g.beginPath();
          g.ellipse(x, y, 17, 14, 0, 0, 7);
          g.fill();
        }
      g.globalCompositeOperation = "source-over";
      line(12, [0, 12], [W, 12]);
      line(12, [0, 244], [W, 244]);
    },
    // Ridge cresting, a palmette every hand's breadth.
    () => {
      for (let x = 64; x < W; x += 128) {
        for (let k = -2; k < 3; k++) ridge(8, () => (g.moveTo(x, 232), g.quadraticCurveTo(x + k * 26, 180, x + k * 16, 96 + Math.abs(k) * 28)));
        line(9, [x, 236], [x, 44]);
        boss(x, 40, 11);
        ring(6, x + 64, 206, 24, 24, Math.PI, 2 * Math.PI);
      }
      line(16, [-9, 240], [W + 9, 240]);
    },
    // Plain bars with a ring course.
    () => {
      for (let x = 0; x <= W; x += 36.57) {
        line(7, [x, 30], [x, 244]);
        ring(6, x + 18, 62, 13);
      }
      rails(16, 44, 80, 238);
    },
  ];
  rows.forEach((draw, i) => {
    g.save();
    g.beginPath();
    g.rect(0, i * ROW + 3, W, ROW - 6);
    g.clip();
    g.translate(0, i * ROW);
    g.lineCap = g.lineJoin = "round";
    draw();
    g.restore();
  });
}
function sheets() {
  const c = Object.assign(document.createElement("canvas"), { width: W, height: ROW * ROWS }),
    g = c.getContext("2d", { willReadFrequently: true });
  strokes(g);
  const src = g.getImageData(0, 0, W, ROW * ROWS).data,
    H = ROW * ROWS,
    cover = new Uint8Array(W * H * 4),
    slope = new Uint8Array(W * H * 4);
  const at = (x, y) => (src[(Math.min(H - 1, Math.max(0, y)) * W + ((x + W) % W)) * 4 + 3] / 255) * src[(Math.min(H - 1, Math.max(0, y)) * W + ((x + W) % W)) * 4];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = ((H - 1 - y) * W + x) * 4;
      cover[i] = cover[i + 1] = cover[i + 2] = src[(y * W + x) * 4 + 3];
      cover[i + 3] = 255;
      slope[i] = 128 - Math.max(-110, Math.min(110, (at(x + 1, y) - at(x - 1, y)) * 0.62));
      slope[i + 1] = 128 + Math.max(-110, Math.min(110, (at(x, y + 1) - at(x, y - 1)) * 0.62));
      slope[i + 2] = 215;
      slope[i + 3] = 255;
    }
  return [cover, slope].map((data) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  });
}
let shared = null;
export function ironwork() {
  if (shared) return shared;
  const [alphaMap, normalMap] = sheets();
  const m = new THREE.MeshStandardMaterial({
    color: "#17191a",
    roughness: 0.46,
    metalness: 0.35,
    alphaMap,
    normalMap,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  m.forceSinglePass = true;
  m.name = "ironwork";
  // The shadow of a balcony on the wall below is half of its charm.
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    alphaMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });
  return (shared = { material: m, depth });
}
export class Smith extends Faces {
  constructor() {
    super({}, 512);
  }
  // A panel standing on y. k0 and k1 mitre it round a corner.
  panel(row, x0, x1, y, h, z, { k0 = 0, k1 = 0, start = 0 } = {}) {
    const v0 = 1 - (row + 1) / ROWS + 0.002,
      v1 = 1 - row / ROWS - 0.002,
      a = x0 - k0 * z,
      b = x1 + k1 * z,
      u = (x) => (x + start) / METRES;
    this.quad([a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z], [0, 0, 1], [u(a), v0], [u(b), v0], [u(b), v1], [u(a), v1]);
  }
  // The return of a balcony against the wall.
  end(row, x, y, h, z0, z1, dir) {
    const v0 = 1 - (row + 1) / ROWS + 0.002,
      v1 = 1 - row / ROWS - 0.002,
      u = (z1 - z0) / METRES,
      [a, b] = dir > 0 ? [z1, z0] : [z0, z1];
    this.quad([x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a], [dir, 0, 0], [0, v0], [u, v0], [u, v1], [0, v1]);
  }
}
