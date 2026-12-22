import * as THREE from "./vendor/three.module.js";
import { Faces } from "./faces.js";
import { pavement } from "./pavement.js";

// Everything lettered, woven or planted on the street front: shop signs, awnings,
// street plaques, house numbers, bills, window boxes. Painted once into two
// sheets. Every shop name is invented.
let seed = 4711;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const DIDOT = '"Didot","Bodoni 72","Playfair Display",Georgia,serif';
const SANS = '"Avenir Next Condensed","Arial Narrow",Arial,sans-serif';

// kind of shop, name, ground, letters, style
export const SHOPS = [
  [0, "Boulangerie Orvelle", "#1d2a22", "#d9b46a", "gilt"],
  [1, "Café du Vieux Cadran", "#5a1519", "#e9cf94", "gilt"],
  [2, "Librairie des Pages Lentes", "#1b2438", "#e8dfc8", "paint"],
  [3, "Fromagerie Trévane", "#e3d9c0", "#3a4730", "paint"],
  [4, "Le Pavot Bleu", "#26392c", "#eee3cd", "script"],
  [5, "Cave du Cerisier Noir", "#2a0f16", "#d3a862", "gilt"],
  [6, "Atelier Lissande", "#d8d2c6", "#22211f", "sans"],
  [7, "Herboristerie Mauvelin", "#22352f", "#cfd9b4", "paint"],
  [0, "Fournil Saint-Avel", "#6a4424", "#f1e2bd", "paint"],
  [1, "Brasserie l’Aubépin", "#14221c", "#e2bf74", "gilt"],
  [2, "Livres et Marées", "#3d4a4c", "#efe8d8", "sans"],
  [3, "Épicerie Malaucourt", "#7b2f1d", "#f0dcb4", "script"],
  [4, "Fleurs Rameau d’Avril", "#c9c4b0", "#30472f", "script"],
  [5, "Vins Perdreau et Fils", "#1f1c19", "#c99c55", "gilt"],
  [6, "Chapeaux Dorvigny", "#191a1c", "#dcd6ca", "sans"],
  [7, "Optique Clairval", "#ece7dc", "#1f3142", "sans"],
];
export const WOOD = SHOPS.map((s) => s[2]);
// What each of them puts on the pavement, as streets.js numbers it: 0 and 2 a menu board,
// 1 and 5 crates of fruit, 3 a terrace, 4 a card rack, 6 a book trolley, 7 flowers.
export const OUTSIDE = [0, 3, 6, 2, 7, 2, 4, 0, 0, 3, 6, 1, 7, 2, 4, 0];

const S = 2048;
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
// Cells are [x, y, w, h] in pixels from the top left.
const cell = {
  sign: (i) => [(i % 2) * 1024, (i >> 1) * 80, 1024, 80],
  awning: (i) => [(i % 4) * 512, 640 + (i >> 2) * 168, 512, 160],
  plaque: (i) => [i * 256, 980, 256, 106],
  number: (i) => [(i % 32) * 64, 1090, 64, 48],
  bill: (i) => [i * 170, 1144, 164, 236],
  tag: (i) => [i * 340, 1386, 336, 120],
  plant: (i) => [i * 512, 1510, 512, 150],
  plate: (i) => [i * 100, 1668, 96, 180],
  blade: (i) => [800 + i * 184, 1668, 180, 180],
};
export const COUNT = { awning: 7, plaque: 8, number: 32, bill: 12, tag: 6, plant: 4, plate: 7, blade: 6 };

function grime(g, x, y, w, h, n, dark = 0.06) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd() > 0.45 ? `rgba(20,16,10,${rnd() * dark})` : `rgba(255,248,230,${rnd() * dark * 0.8})`;
    g.fillRect(x + rnd() * w, y + rnd() * h, 1 + rnd() * 5, 1 + rnd() * rnd() * 26);
  }
}
function sign(g, i) {
  const [x, y, w, h] = cell.sign(i),
    [, name, ground, ink, style] = SHOPS[i];
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const back = g.createLinearGradient(0, y, 0, y + h);
  back.addColorStop(0, "rgba(0,0,0,.28)");
  back.addColorStop(0.25, "rgba(255,255,255,.05)");
  back.addColorStop(1, "rgba(0,0,0,.12)");
  g.fillStyle = ground;
  g.fillRect(x, y, w, h);
  g.fillStyle = back;
  g.fillRect(x, y, w, h);
  const text = style === "gilt" || style === "sans" ? name.toUpperCase() : name;
  g.font = {
    gilt: `600 46px ${DIDOT}`,
    paint: `600 50px ${DIDOT}`,
    script: `italic 600 52px "Snell Roundhand","Didot",Georgia,serif`,
    sans: `500 44px ${SANS}`,
  }[style];
  g.letterSpacing = style === "sans" ? "9px" : style === "gilt" ? "4px" : "1px";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const fit = Math.min(1, 940 / g.measureText(text).width);
  g.translate(x + w / 2, y + h / 2 + 3);
  g.scale(fit, 1);
  if (style === "gilt") {
    g.fillStyle = "rgba(0,0,0,.6)";
    g.fillText(text, 2.5, 3);
    const gold = g.createLinearGradient(0, -22, 0, 22);
    gold.addColorStop(0, "#fff0bd");
    gold.addColorStop(0.45, ink);
    gold.addColorStop(0.55, "#8a6126");
    gold.addColorStop(1, "#e6c37c");
    g.fillStyle = gold;
  } else g.fillStyle = ink;
  g.fillText(text, 0, 0);
  g.restore();
  g.letterSpacing = "0px";
  grime(g, x, y, w, h, 130, 0.09);
}
// Slope above, scalloped valance below. The canvas has faded where the sun falls.
const CLOTH = [
  ["#6e1a1e", "#e6dac2"],
  ["#1f4334", "#1f4334"],
  ["#22385a", "#e4dcc8"],
  ["#5c1a1b", "#5c1a1b"],
  ["#c9b58d", "#c9b58d"],
  ["#2b2d2f", "#d8d0be"],
  ["#8a4a24", "#efe4cc"],
];
function awning(g, i) {
  const [x, y, w, h] = cell.awning(i),
    [a, b] = CLOTH[i];
  for (let k = 0; k < 16; k++) {
    g.fillStyle = k % 2 ? b : a;
    g.fillRect(x + k * 32, y, 32, 112);
    g.beginPath();
    g.rect(x + k * 32, y + 112, 32, 30);
    g.arc(x + k * 32 + 16, y + 141, 15.5, 0, Math.PI);
    g.fill();
  }
  const fade = g.createLinearGradient(0, y, 0, y + 112);
  fade.addColorStop(0, "rgba(40,30,20,.35)");
  fade.addColorStop(0.3, "rgba(255,240,210,.10)");
  fade.addColorStop(1, "rgba(255,240,210,.18)");
  g.fillStyle = fade;
  g.fillRect(x, y, w, 112);
  g.fillStyle = "rgba(0,0,0,.35)";
  g.fillRect(x, y + 111, w, 2);
  g.strokeStyle = "rgba(255,250,235,.55)";
  g.lineWidth = 2;
  for (let k = 0; k < 16; k++) {
    g.beginPath();
    g.arc(x + k * 32 + 16, y + 141, 13, 0.1, Math.PI - 0.1);
    g.stroke();
  }
  grime(g, x, y, w, 140, 260, 0.08);
}
// Blue enamel, green rim, white letters: the street plaques of the 16th.
const STREETS = [
  ["PLACE DU", "TROCADÉRO"],
  ["AVENUE", "KLÉBER"],
  ["AVENUE", "D’EYLAU"],
  ["AVENUE", "PAUL DOUMER"],
  ["RUE", "BENJAMIN FRANKLIN"],
  ["AVENUE DU", "PRÉSIDENT WILSON"],
  ["AVENUE", "GEORGES MANDEL"],
  ["RUE", "DE LUBECK"],
];
function plaque(g, i) {
  const [x, y, w, h] = cell.plaque(i);
  g.fillStyle = "#2b6b4c";
  g.fillRect(x, y, w, h);
  g.fillStyle = "#1a3a78";
  g.fillRect(x + 6, y + 6, w - 12, h - 12);
  g.strokeStyle = g.fillStyle = "#f2f0e6";
  g.lineWidth = 2;
  g.strokeRect(x + 10, y + 10, w - 20, h - 20);
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const [text, size, dy] of [["16e Arrt", 12, 22], [STREETS[i][0], 17, 44], [STREETS[i][1], 25, 74]]) {
    g.font = `600 ${size}px ${SANS}`;
    g.save();
    g.translate(x + w / 2, y + dy);
    g.scale(Math.min(1, 216 / g.measureText(text).width), 1);
    g.fillText(text, 0, 0);
    g.restore();
  }
}
function number(g, i) {
  const [x, y, w, h] = cell.number(i);
  g.fillStyle = "#2b6b4c";
  g.fillRect(x, y, w, h);
  g.fillStyle = "#17356f";
  g.fillRect(x + 3, y + 3, w - 6, h - 6);
  g.fillStyle = "#f2f0e6";
  g.font = `700 32px ${SANS}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(1 + i * 2 - (i > 15 ? 31 : 0)), x + w / 2, y + h / 2 + 2);
}
// Bills pasted on doors and boards: colour, shape and torn corners, no words to read.
function bill(g, i) {
  const [x, y, w, h] = cell.bill(i),
    ground = ["#d8c9a4", "#b4402c", "#20405c", "#e3dfd3", "#d99a2b", "#3f5c46"][i % 6],
    ink = ["#1f2a36", "#f0e3c6", "#e8b04a", "#a02d22", "#23201c", "#efe7d2"][i % 6];
  g.save();
  g.beginPath();
  g.moveTo(x + rnd() * 14, y + rnd() * 6);
  g.lineTo(x + w - rnd() * 4, y + rnd() * 10);
  g.lineTo(x + w - rnd() * 12, y + h - rnd() * 22);
  g.lineTo(x + w * 0.6, y + h - rnd() * 5);
  g.lineTo(x + rnd() * 5, y + h - rnd() * 9);
  g.closePath();
  g.clip();
  g.fillStyle = ground;
  g.fillRect(x, y, w, h);
  g.fillStyle = ink;
  if (i % 3 === 0) {
    g.beginPath();
    g.arc(x + w * 0.5, y + h * 0.4, w * 0.3, 0, 7);
    g.fill();
    g.fillStyle = ground;
    g.beginPath();
    g.arc(x + w * 0.62, y + h * 0.34, w * 0.24, 0, 7);
    g.fill();
  } else if (i % 3 === 1) for (let k = 0; k < 5; k++) g.fillRect(x + 14 + k * 28, y + 24 + k * 14, 18, h * 0.55 - k * 14);
  else
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      g.ellipse(x + w / 2, y + h * 0.42, w * 0.36, 9, (k / 7) * Math.PI, 0, 7);
      g.fill();
    }
  g.fillStyle = ink;
  for (let k = 0; k < 4; k++) g.fillRect(x + 14, y + h * 0.76 + k * 12, (w - 28) * (0.9 - 0.5 * rnd()), k ? 4 : 8);
  grime(g, x, y, w, h, 160, 0.14);
  g.restore();
}
function tag(g, i) {
  const [x, y, w, h] = cell.tag(i);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = ["#1b1b1d", "#23366e", "#8c1f2a", "#dcdcd8", "#1f5a44", "#141416"][i];
  g.lineCap = g.lineJoin = "round";
  // One quick unbroken scrawl, thinning as the hand speeds up.
  let px = x + 24,
    py = y + h * 0.6;
  for (let k = 0; k < 13; k++) {
    const nx = px + 12 + rnd() * 20 - (k % 3 === 2 ? 14 : 0),
      ny = y + h * (0.5 + (k % 2 ? -1 : 1) * (0.14 + rnd() * 0.22));
    g.lineWidth = 3 + rnd() * 5;
    g.beginPath();
    g.moveTo(px, py);
    g.bezierCurveTo(px + rnd() * 30 - 6, py - 26 * rnd(), nx - 26 * rnd(), ny + 22 * rnd(), nx, ny);
    g.stroke();
    px = nx;
    py = ny;
  }
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + 20, y + h * 0.86);
  g.quadraticCurveTo(px, y + h * 0.74, px + 40, y + h * 0.9);
  g.stroke();
  g.restore();
}
// Planting for boxes and roof terraces: geranium, box, lavender, trailing ivy.
function plant(g, i) {
  const [x, y, w, h] = cell.plant(i),
    leaf = [[104, 32, 24], [96, 30, 17], [88, 14, 34], [112, 34, 19]][i];
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let k = 0; k < 1500; k++) {
    const t = k / 1500,
      px = x + rnd() * w,
      crown = i === 1 ? 0.2 : 0.18 + 0.26 * Math.abs(Math.sin(px * 0.021 + i) * Math.sin(px * 0.05)),
      py = y + h * (crown + (1 - crown) * Math.pow(rnd(), i === 3 ? 0.75 : 1.2));
    g.fillStyle = `hsl(${leaf[0] - 24 * rnd()},${leaf[1] + 16 * rnd()}%,${leaf[2] * (0.45 + 0.8 * t * rnd() + 0.3 * (1 - (py - y) / h))}%)`;
    g.save();
    g.translate(px, py);
    g.rotate(i === 2 ? (rnd() - 0.5) * 0.7 : rnd() * 7);
    g.beginPath();
    g.ellipse(0, 0, i === 2 ? 1.6 : 4 + 4 * rnd(), i === 2 ? 15 : 3 + 3 * rnd(), 0, 0, 7);
    g.fill();
    g.restore();
  }
  if (i === 0 || i === 2)
    for (let k = 0; k < 90; k++) {
      const px = x + rnd() * w,
        py = y + h * (0.14 + 0.4 * rnd());
      g.fillStyle = i ? `hsl(${262 + 14 * rnd()},38%,${46 + 18 * rnd()}%)` : pick(["#b3202a", "#c43a30", "#d86a62", "#a31425"]);
      for (let q = 0; q < 6; q++) {
        g.beginPath();
        g.arc(px + (rnd() - 0.5) * (i ? 4 : 13), py + (rnd() - 0.5) * (i ? 22 : 11), 2.6, 0, 7);
        g.fill();
      }
    }
  g.restore();
}
// Intercoms, letter plates, a menu in its frame, a brass name plate.
function plate(g, i) {
  const [x, y, w, h] = cell.plate(i);
  if (i < 3) {
    g.fillStyle = ["#9a7a3e", "#8f9294", "#3a3a3a"][i];
    g.fillRect(x, y, w, h);
    g.fillStyle = "rgba(0,0,0,.55)";
    for (let k = 0; k < 5; k++) g.fillRect(x + 26, y + 16 + k * 7, 44, 3);
    for (let k = 0; k < 10; k++) {
      g.fillStyle = "#e8e4d8";
      g.fillRect(x + (k % 2 ? 52 : 10), y + 62 + (k >> 1) * 20, 24, 10);
      g.fillStyle = "#26221c";
      g.beginPath();
      g.arc(x + (k % 2 ? 83 : 41), y + 67 + (k >> 1) * 20, 4, 0, 7);
      g.fill();
    }
    return;
  }
  g.fillStyle = ["", "", "", "#2a1c12", "#1d2320", "#a98545", "#2a2a2a"][i];
  g.fillRect(x, y, w, h);
  g.fillStyle = i === 5 ? "#c09a55" : i === 4 ? "#23302a" : "#eee6d2";
  g.fillRect(x + 7, y + 7, w - 14, h - 14);
  g.fillStyle = i === 4 ? "#e9e3d2" : "#3a3128";
  g.fillRect(x + 26, y + 16, 44, 6);
  for (let k = 0; k < 13; k++) g.fillRect(x + 14, y + 34 + k * 10, 34 + 20 * rnd(), 2);
}
// Hanging signs seen from both sides of the pavement.
function blade(g, i) {
  const [x, y, w, h] = cell.blade(i),
    cx = x + w / 2,
    cy = y + h / 2;
  const [ground, ink] = [["#4a1216", "#e2bf74"], ["#1d2a22", "#d9b46a"], ["#1b2438", "#e8dfc8"], ["#24382b", "#eee3cd"], ["#e8e4da", "#1f7a48"], ["#2a0f16", "#d3a862"]][i];
  g.fillStyle = ink;
  g.beginPath();
  g.arc(cx, cy, 86, 0, 7);
  g.fill();
  g.fillStyle = ground;
  g.beginPath();
  g.arc(cx, cy, 79, 0, 7);
  g.fill();
  g.fillStyle = g.strokeStyle = ink;
  g.lineWidth = 9;
  g.lineCap = "round";
  const line = (...p) => {
    g.beginPath();
    p.forEach(([a, b], k) => g[k ? "lineTo" : "moveTo"](cx + a, cy + b));
    g.stroke();
  };
  if (i === 0) {
    g.fillRect(cx - 34, cy - 12, 56, 40);
    g.beginPath();
    g.arc(cx + 24, cy + 6, 14, 0, 7);
    g.stroke();
    line([-10, -30], [-4, -42], [-12, -52]);
  } else if (i === 1)
    for (let k = -3; k < 4; k++) {
      g.beginPath();
      g.ellipse(cx + (k % 2 ? 15 : -15), cy + k * 14, 17, 7, k % 2 ? -0.6 : 0.6, 0, 7);
      g.fill();
    }
  else if (i === 2) {
    line([0, 40], [0, -30], [-48, -40], [-48, 30], [0, 40], [48, 30], [48, -40], [0, -30]);
  } else if (i === 3)
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.ellipse(cx + Math.cos(k * 1.047) * 28, cy + Math.sin(k * 1.047) * 28, 22, 13, k * 1.047, 0, 7);
      g.fill();
    }
  else if (i === 4) {
    g.fillRect(cx - 15, cy - 48, 30, 96);
    g.fillRect(cx - 48, cy - 15, 96, 30);
  } else
    for (let row = 0; row < 4; row++)
      for (let col = 0; col <= row; col++) {
        g.beginPath();
        g.arc(cx + (col - row / 2) * 25, cy + 36 - row * 22, 12, 0, 7);
        g.fill();
      }
}
let cards = null;
export function streetCards() {
  if (cards) return cards;
  const c = canvas(S, S),
    g = c.getContext("2d");
  SHOPS.forEach((_, i) => sign(g, i));
  for (const [name, draw] of Object.entries({ awning, plaque, number, bill, tag, plant, plate, blade })) for (let i = 0; i < COUNT[name]; i++) draw(g, i);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62 });
  m.name = "street cards";
  // Signs are lit by their own small lamps after dark.
  m.onBeforeCompile = (s) => {
    s.uniforms.nightLight = pavement.nightLight;
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float nightLight;")
      .replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance+=diffuseColor.rgb*(nightLight*(vMapUv.y>.52?1.1:vMapUv.y>.47?.25:.06)+(vMapUv.y>.69?.12:0.));"
      );
  };
  m.customProgramCacheKey = () => "street-cards-1";
  return (cards = m);
}
export class Cards extends Faces {
  constructor() {
    super({}, 512);
  }
  // [u0, v0, u1, v1] of a cell, inset so mipmaps do not bleed.
  patch(name, i) {
    const [x, y, w, h] = cell[name](i);
    return [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S];
  }
  card(name, i, x0, x1, y0, y1, z, tip = 0) {
    const [u0, v0, u1, v1] = this.patch(name, i);
    this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z + tip], [x0, y1, z + tip], [0, 0, 1], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
  }
  // Hangs across the pavement: seen edge-on from the front.
  blade(name, i, x, y0, y1, z0, z1) {
    const [u0, v0, u1, v1] = this.patch(name, i);
    this.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], [1, 0, 0], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
  }
  // Canvas on two arms: it bellies between them, ripples along the front bar and
  // the valance stirs in folds.
  awning(i, x0, x1, y, drop, reach, z0) {
    const [u0, v0, u1, v1] = this.patch("awning", i),
      n = Math.max(4, Math.round((x1 - x0) / 0.42)),
      vm = v1 - (112 / 160) * (v1 - v0),
      span = Math.min(1, (x1 - x0) / 4.2),
      row = [0, 0.33, 0.68, 1];
    const at = (s, t) => {
      const belly = Math.sin(Math.PI * t) * (0.05 + 0.07 * Math.sin(Math.PI * s)),
        ripple = 0.018 * Math.sin(s * n * 2.1) * t;
      return [x0 + (x1 - x0) * s, y - drop * t - belly + ripple, z0 + reach * t];
    };
    const slant = [0, reach / Math.hypot(reach, drop), drop / Math.hypot(reach, drop)];
    for (let k = 0; k < n; k++) {
      const s0 = k / n,
        s1 = (k + 1) / n,
        a = u0 + (u1 - u0) * s0 * span,
        b = u0 + (u1 - u0) * s1 * span;
      for (let j = 0; j < 3; j++) {
        const lo = row[j + 1],
          hi = row[j],
          va = v1 - (v1 - vm) * lo,
          vb = v1 - (v1 - vm) * hi,
          tilt = Math.cos(s0 * n * 2.1) * 0.12 * lo;
        this.quad(at(s0, lo), at(s1, lo), at(s1, hi), at(s0, hi), [tilt, slant[1], slant[2] + (0.5 - hi) * 0.25], [a, va], [b, va], [b, vb], [a, vb]);
      }
      const p = at(s0, 1),
        q = at(s1, 1),
        f = Math.sin(k * 1.9) * 0.03,
        e = Math.sin((k + 1) * 1.9) * 0.03;
      this.quad([p[0], p[1] - 0.27, p[2] + f], [q[0], q[1] - 0.27, q[2] + e], q, p, [(f - e) * 2.2, 0, 1], [a, v0], [b, v0], [b, vm], [a, vm]);
    }
  }
}

// --- Behind the shop windows ---------------------------------------------------
// Four by four cells: each kind of shop has its back wall and, below it, the
// window display on a clear ground.
const CW = 512,
  CH = 512;
function shelves(g, x, y, w, h, rows, wood, item) {
  g.fillStyle = "rgba(20,12,6,.55)";
  g.fillRect(x, y, w, h);
  for (let r = 0; r < rows; r++) {
    const top = y + (r * h) / rows,
      base = top + h / rows - 9;
    const glow = g.createLinearGradient(0, top, 0, base);
    glow.addColorStop(0, "rgba(255,214,150,.38)");
    glow.addColorStop(1, "rgba(255,200,130,.04)");
    g.fillStyle = glow;
    g.fillRect(x, top, w, base - top);
    let px = x + 5;
    while (px < x + w - 12) px += item(px, base, h / rows - 16, r);
    g.fillStyle = wood;
    g.fillRect(x, base, w, 9);
    g.fillStyle = "rgba(0,0,0,.4)";
    g.fillRect(x, base + 7, w, 4);
  }
  g.fillStyle = wood;
  for (const k of [0, 0.5, 1]) g.fillRect(x + k * w - 4, y, 8, h);
}
const loaf = (g, x, y, w, h, tone = 0) => {
  const c = g.createRadialGradient(x + w * 0.4, y - h * 0.7, 1, x + w / 2, y - h / 2, w * 0.6);
  c.addColorStop(0, `hsl(${34 + tone},72%,66%)`);
  c.addColorStop(1, `hsl(${24 + tone},66%,29%)`);
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(x + w / 2, y - h / 2, w / 2, h / 2, 0, 0, 7);
  g.fill();
  g.strokeStyle = "rgba(255,226,170,.6)";
  g.lineWidth = 2;
  for (let k = 1; k < 4; k++) {
    g.beginPath();
    g.moveTo(x + (w * k) / 4 - 3, y - h * 0.82);
    g.lineTo(x + (w * k) / 4 + 4, y - h * 0.4);
    g.stroke();
  }
};
const bottle = (g, x, y, h, hue, light = 20) => {
  const w = h * 0.24;
  g.fillStyle = `hsl(${hue},40%,${light}%)`;
  g.fillRect(x, y - h * 0.66, w, h * 0.66);
  g.fillRect(x + w * 0.33, y - h, w * 0.34, h * 0.4);
  g.fillStyle = `hsla(${hue},50%,72%,.5)`;
  g.fillRect(x + w * 0.12, y - h * 0.62, w * 0.12, h * 0.55);
  g.fillStyle = rnd() > 0.5 ? "#e7dcc0" : "#c9b489";
  g.fillRect(x + 1, y - h * 0.42, w - 2, h * 0.22);
  return w + 3;
};
const book = (g, x, y, h) => {
  const w = 5 + rnd() * 9,
    t = h * (0.66 + 0.32 * rnd());
  g.fillStyle = `hsl(${pick([8, 28, 42, 150, 205, 220, 350])},${20 + rnd() * 40}%,${18 + rnd() * 50}%)`;
  g.fillRect(x, y - t, w, t);
  g.fillStyle = "rgba(255,240,205,.5)";
  g.fillRect(x + 1, y - t * 0.8, w - 2, 3);
  return w + 0.8;
};
const pot = (g, x, y, h, bloom) => {
  const w = h * 0.36;
  for (let k = 0; k < 60; k++) {
    const a = rnd() * 6.3,
      r = Math.sqrt(rnd()) * h * 0.36;
    g.fillStyle = k < 38 ? `hsl(${90 + rnd() * 40},${28 + rnd() * 20}%,${12 + rnd() * 24}%)` : `hsl(${bloom},${60 + rnd() * 25}%,${48 + rnd() * 30}%)`;
    g.beginPath();
    g.arc(x + w / 2 + Math.cos(a) * r, y - h * 0.62 + Math.sin(a) * r * 0.85, 3 + rnd() * 5, 0, 7);
    g.fill();
  }
  g.fillStyle = pick(["#8a4a30", "#767268", "#c8bfa8", "#39443c"]);
  g.beginPath();
  g.moveTo(x, y - h * 0.32);
  g.lineTo(x + w, y - h * 0.32);
  g.lineTo(x + w * 0.84, y);
  g.lineTo(x + w * 0.16, y);
  g.fill();
  return w + 6;
};
function lampRow(g, x, y, n) {
  for (let i = 0; i < n; i++) {
    const cx = x + (i + 0.5) * (CW / n),
      c = g.createRadialGradient(cx, y + 40, 1, cx, y + 40, 80);
    c.addColorStop(0, "rgba(255,232,180,1)");
    c.addColorStop(0.16, "rgba(255,214,140,.75)");
    c.addColorStop(1, "rgba(255,190,110,0)");
    g.fillStyle = c;
    g.fillRect(cx - 80, y - 40, 160, 160);
    g.fillStyle = "#1c1712";
    g.fillRect(cx - 1, y, 2, 28);
    g.beginPath();
    g.arc(cx, y + 36, 15, Math.PI, 0);
    g.fill();
  }
}
function table(g, x, y, w) {
  g.fillStyle = "#efe8da";
  g.fillRect(x, y - 78, w, 6);
  g.fillStyle = "#1a1613";
  g.fillRect(x + w / 2 - 3, y - 72, 6, 68);
  g.fillRect(x + w / 2 - 20, y - 6, 40, 6);
  g.fillStyle = "#fbf7ee";
  g.fillRect(x + w * 0.3, y - 88, 13, 10);
  g.fillStyle = "#8d2020";
  g.fillRect(x + w * 0.66, y - 100, 5, 22);
}
function chair(g, x, y, flip) {
  g.strokeStyle = "#6b3f1f";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + flip * 6, y - 50);
  g.lineTo(x + flip * 38, y - 50);
  g.lineTo(x + flip * 40, y);
  g.moveTo(x + flip * 6, y - 50);
  g.quadraticCurveTo(x - flip * 4, y - 90, x + flip * 2, y - 112);
  g.stroke();
}
function mannequin(g, x, y, h, hue, light) {
  g.fillStyle = "#cdbfa8";
  g.beginPath();
  g.ellipse(x, y - h * 0.94, h * 0.045, h * 0.06, 0, 0, 7);
  g.fill();
  const c = g.createLinearGradient(x - h * 0.14, 0, x + h * 0.14, 0);
  c.addColorStop(0, `hsl(${hue},30%,${light * 0.6}%)`);
  c.addColorStop(0.45, `hsl(${hue},34%,${light}%)`);
  c.addColorStop(1, `hsl(${hue},30%,${light * 0.5}%)`);
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x - h * 0.03, y - h * 0.86);
  g.lineTo(x + h * 0.03, y - h * 0.86);
  g.lineTo(x + h * 0.12, y - h * 0.8);
  g.quadraticCurveTo(x + h * 0.05, y - h * 0.62, x + h * 0.06, y - h * 0.55);
  g.lineTo(x + h * 0.17, y - h * 0.16);
  g.lineTo(x - h * 0.17, y - h * 0.16);
  g.lineTo(x - h * 0.06, y - h * 0.55);
  g.quadraticCurveTo(x - h * 0.05, y - h * 0.62, x - h * 0.12, y - h * 0.8);
  g.fill();
  g.fillStyle = "#2a2622";
  g.fillRect(x - 2, y - h * 0.16, 4, h * 0.16);
  g.fillRect(x - 18, y - 4, 36, 4);
}
const WALLS = ["#a87a48", "#6e2620", "#4c3a28", "#cbbf9f", "#5b6a55", "#3b2018", "#cfc8bb", "#c3cbb9"];
function room(g, kind) {
  g.fillStyle = WALLS[kind];
  g.fillRect(0, 0, CW, CH);
  const fall = g.createLinearGradient(0, 0, 0, CH);
  fall.addColorStop(0, "rgba(255,226,170,.28)");
  fall.addColorStop(1, "rgba(15,8,4,.45)");
  g.fillStyle = fall;
  g.fillRect(0, 0, CW, CH);
  const items = [
    (x, y, h) => {
      const w = 40 + rnd() * 34;
      loaf(g, x, y, w, Math.min(h * 0.6, 20 + rnd() * 16), rnd() * 8);
      return w + 3;
    },
    (x, y, h) => bottle(g, x, y, h * (0.72 + 0.25 * rnd()), pick([28, 100, 350, 45]), 22 + rnd() * 26),
    (x, y, h) => book(g, x, y, h),
    (x, y, h, r) => {
      const w = 34 + rnd() * 20;
      if (r > 1) loaf(g, x, y, w, 22, 14);
      else {
        g.fillStyle = `hsl(${36 + rnd() * 16},${46 + rnd() * 30}%,${54 + rnd() * 26}%)`;
        g.fillRect(x, y - h * 0.5, w, h * 0.5);
      }
      return w + 4;
    },
    (x, y, h) => pot(g, x, y, h * 0.95, pick([340, 8, 48, 280, 20])),
    (x, y, h) => bottle(g, x, y, h * 0.94, pick([350, 110, 90, 352]), 12 + rnd() * 12),
    (x, y, h) => {
      const w = 16 + rnd() * 10;
      g.fillStyle = `hsl(${pick([30, 210, 0, 350, 45])},${8 + rnd() * 24}%,${20 + rnd() * 56}%)`;
      g.fillRect(x, y - h * 0.8, w, h * 0.8);
      return w + 1;
    },
    (x, y, h) => bottle(g, x, y, h * (0.55 + 0.3 * rnd()), pick([28, 130, 200, 45]), 34 + rnd() * 26),
  ];
  const rows = kind === 2 ? 6 : kind === 6 ? 2 : 4;
  shelves(g, 22, 96, CW - 44, kind === 1 ? 170 : 290, rows, kind === 3 || kind > 5 ? "#e9e1cf" : "#5a3a20", items[kind]);
  // Counter.
  g.fillStyle = kind === 1 ? "#4a2414" : "#6f5a40";
  g.fillRect(0, CH - 128, CW, 128);
  g.fillStyle = kind === 1 ? "#b78a4a" : "#e8e0d0";
  g.fillRect(0, CH - 136, CW, 11);
  for (let k = 0; k < 8; k++) {
    g.strokeStyle = "rgba(0,0,0,.35)";
    g.lineWidth = 3;
    g.strokeRect(k * 64 + 9, CH - 112, 46, 88);
  }
  if (kind === 1) {
    // The long mirror over the bar.
    g.fillStyle = "#8b6a34";
    g.fillRect(40, 280, CW - 80, 74);
    g.fillStyle = "rgba(240,214,170,.55)";
    g.fillRect(47, 287, CW - 94, 60);
  }
  lampRow(g, 0, 6, kind === 1 ? 4 : 3);
}
function display(g, kind) {
  const y = CH - 78;
  if (kind === 1) {
    // Café: two tables against the glass, half curtains on a brass rail.
    for (const x of [40, 292]) {
      table(g, x, CH - 24, 150);
      chair(g, x - 16, CH - 24, 1);
      chair(g, x + 168, CH - 24, -1);
    }
    lampRow(g, 0, 30, 2);
    return;
  }
  g.fillStyle = kind === 6 || kind === 7 ? "#d6cfc0" : "#6b4a2c";
  g.fillRect(0, y, CW, CH - y);
  g.fillStyle = "rgba(255,226,176,.32)";
  g.fillRect(0, y, CW, 9);
  if (kind === 0) {
    for (let x = 10; x < CW - 60; ) {
      const w = 46 + rnd() * 40;
      loaf(g, x, y + 2, w, 26 + rnd() * 12, rnd() * 10);
      if (rnd() > 0.4) loaf(g, x + 10, y - 20, w * 0.8, 24, rnd() * 10);
      x += w + 4;
    }
    for (let k = 0; k < 7; k++) {
      g.save();
      g.translate(350 + k * 17, y - 4);
      g.rotate(-1.35 + 0.09 * k);
      loaf(g, 0, 0, 170, 17, 2);
      g.restore();
    }
  } else if (kind === 2) {
    for (let x = 16; x < CW - 50; x += 62) {
      const h = 70 + rnd() * 26;
      g.save();
      g.translate(x, y);
      g.rotate((rnd() - 0.5) * 0.08);
      g.fillStyle = `hsl(${pick([5, 40, 200, 150, 30])},${25 + rnd() * 35}%,${26 + rnd() * 50}%)`;
      g.fillRect(0, -h, 48, h);
      g.fillStyle = "rgba(255,250,235,.75)";
      g.fillRect(8, -h + 12, 32, 5);
      g.fillRect(12, -h + 22, 24, 3);
      g.beginPath();
      g.arc(24, -h * 0.4, 11, 0, 7);
      g.fill();
      g.restore();
    }
  } else if (kind === 3) {
    for (let x = 12; x < CW - 60; ) {
      const w = 58 + rnd() * 30,
        h = 26 + rnd() * 30;
      g.fillStyle = `hsl(${38 + rnd() * 12},${55 + rnd() * 20}%,${58 + rnd() * 24}%)`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w, y);
      g.lineTo(x + w, y - h);
      g.lineTo(x + w * 0.1, y - h * 1.15);
      g.fill();
      g.fillStyle = "rgba(120,72,24,.55)";
      g.fillRect(x, y - 5, w, 5);
      x += w + 6;
    }
  } else if (kind === 4) for (let x = 4; x < CW - 60; ) x += pot(g, x, y + 8 + rnd() * 20, 130 + rnd() * 150, pick([340, 355, 48, 285, 12]));
  else if (kind === 5) for (let x = 14; x < CW - 30; ) x += rnd() > 0.3 ? bottle(g, x, y, 112 + rnd() * 30, pick([350, 105, 80]), 12 + rnd() * 14) + 7 : 26;
  else if (kind === 6) [80, 214, 352, 456].forEach((x, k) => mannequin(g, x, y + 4, 330 + 26 * (k % 2), pick([350, 215, 38, 20]), 26 + rnd() * 44));
  else for (let x = 14; x < CW - 40; ) x += bottle(g, x, y, 54 + rnd() * 74, pick([28, 130, 45, 190]), 40 + rnd() * 26) + 12;
}
export function shopRooms() {
  const c = canvas(CW * 4, CH * 4),
    g = c.getContext("2d");
  for (let k = 0; k < 8; k++)
    for (const [row, draw] of [[0, room], [1, display]]) {
      g.save();
      g.translate((k % 4) * CW, (Math.floor(k / 4) * 2 + row) * CH);
      g.beginPath();
      g.rect(0, 0, CW, CH);
      g.clip();
      draw(g, k);
      g.restore();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
