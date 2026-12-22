import * as THREE from "./vendor/three.module.js";
// A painted sheet: colour, relief and roughness drawn together on three
// canvases, so a joint is dark, sunken and matt all at once.
let seed = 90210;
export const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true });
};
const grey = (v) => {
  const k = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${k},${k},${k})`;
};
export function sheet(w, h = w) {
  const colour = canvas(w, h),
    height = canvas(w, h),
    rough = canvas(w, h),
    all = [colour, height, rough];
  height.fillStyle = grey(0.5);
  rough.fillStyle = grey(0.8);
  height.fillRect(0, 0, w, h);
  rough.fillRect(0, 0, w, h);
  const P = {
    w,
    h,
    colour,
    height,
    rough,
    // The same path on all three canvases; undefined leaves a channel alone.
    draw(path, c, up, matt) {
      [c, up === undefined ? null : grey(up), matt === undefined ? null : grey(matt)].forEach((style, i) => {
        if (style === null || style === undefined) return;
        const g = all[i];
        g.fillStyle = g.strokeStyle = style;
        path(g);
      });
      return P;
    },
    fill: (x, y, a, b, c, up, matt) => P.draw((g) => g.fillRect(x, y, a, b), c, up, matt),
    disc: (x, y, r, c, up, matt) =>
      P.draw((g) => (g.beginPath(), g.arc(x, y, r, 0, 7), g.fill()), c, up, matt),
    line(points, width, c, up, matt) {
      return P.draw(
        (g) => {
          g.lineWidth = width;
          g.lineCap = g.lineJoin = "round";
          g.beginPath();
          points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.stroke();
        },
        c,
        up,
        matt
      );
    },
    // Fine grain, wrapping round the borders so the sheet still tiles.
    speckle(x, y, a, b, n, colours, alpha = 0.3, size = 2) {
      for (let i = 0; i < n; i++) {
        colour.globalAlpha = alpha * rand();
        colour.fillStyle = colours[Math.floor(rand() * colours.length)];
        const u = x + rand() * a,
          v = y + rand() * b,
          s = 0.6 + rand() * size;
        colour.fillRect(u, v, s, s);
        height.globalAlpha = 0.16 * alpha;
        height.fillStyle = rand() < 0.5 ? "#000" : "#fff";
        height.fillRect(u, v, s, s);
      }
      colour.globalAlpha = height.globalAlpha = 1;
      return P;
    },
    // A soft stain.
    smear(x, y, a, b, c, alpha = 0.2) {
      colour.save();
      colour.translate(x, y);
      colour.scale(a, b);
      const fade = colour.createRadialGradient(0, 0, 0, 0, 0, 1);
      fade.addColorStop(0, c);
      fade.addColorStop(1, c + "00");
      colour.globalAlpha = alpha;
      colour.fillStyle = fade;
      colour.fillRect(-1, -1, 2, 2);
      colour.restore();
      return P;
    },
    text(words, x, y, size, c, { font = "sans-serif", weight = 600, width, up, matt } = {}) {
      return P.draw(
        (g) => {
          g.font = `${weight} ${size}px ${font}`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(words, x, y, width);
        },
        c,
        up,
        matt
      );
    },
    // Normal in red and green, roughness in blue, and a free mask in alpha.
    surface(strength, size = [w, h], mask) {
      const [a, b] = size,
        read = (from) => {
          const g = canvas(a, b);
          g.drawImage(from.canvas, 0, 0, a, b);
          return g.getImageData(0, 0, a, b).data;
        };
      const H = read(height),
        R = read(rough),
        out = new Uint8Array(a * b * 4);
      for (let y = 0; y < b; y++)
        for (let x = 0; x < a; x++) {
          const i = (y * a + x) * 4;
          const l = H[(y * a + ((x + a - 1) % a)) * 4],
            r = H[(y * a + ((x + 1) % a)) * 4],
            u = H[(((y + b - 1) % b) * a + x) * 4],
            d = H[(((y + 1) % b) * a + x) * 4];
          out[i] = Math.max(0, Math.min(255, 128 + (l - r) * strength));
          out[i + 1] = Math.max(0, Math.min(255, 128 + (d - u) * strength));
          out[i + 2] = R[i];
          out[i + 3] = mask ? mask(x / a, y / b) : 255;
        }
      return out;
    },
    // The same drawing as three ordinary repeating textures.
    textures(strength = 1) {
      const s = P.surface(strength),
        normal = new Uint8Array(s.length),
        matt = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i += 4) {
        normal.set([s[i], s[i + 1], 255, 255], i);
        matt.set([255, s[i + 2], 0, 255], i);
      }
      const data = (px) => {
        const t = new THREE.DataTexture(px, w, h);
        t.flipY = true;
        return t;
      };
      const set = { map: new THREE.CanvasTexture(colour.canvas), normalMap: data(normal), roughnessMap: data(matt) };
      set.map.colorSpace = THREE.SRGBColorSpace;
      for (const t of Object.values(set)) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = 8;
        t.needsUpdate = true;
      }
      return set;
    },
  };
  return P;
}
