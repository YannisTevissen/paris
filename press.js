// The print shop: tools for drawing posters in code. Everything is laid out on
// a 900 × 1200 sheet and drawn at whatever size the canvas has.
export const W = 900,
  H = 1200;
export const SANS = '"Helvetica Neue",Helvetica,Arial,"Liberation Sans",Roboto,sans-serif';
export const NARROW = '"Avenir Next Condensed","Roboto Condensed","Arial Narrow","Liberation Sans Narrow",Arial,sans-serif';
export const DIDONE = 'Didot,"Bodoni 72","Bodoni MT","Playfair Display","Noto Serif Display",Georgia,"Times New Roman",serif';
export const HEAVY = 'Impact,Haettenschweiler,Anton,"Arial Narrow Bold","Roboto Condensed","Arial Black",sans-serif';
export const SLAB = 'Rockwell,"Roboto Slab","Bookman Old Style",Georgia,"Times New Roman",serif';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (t) => Math.max(0, Math.min(1, t));
export const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function dice(seed) {
  let s = seed >>> 0;
  return (a = 1, b = 0) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return b + ((a - b) * s) / 4294967296;
  };
}

// One sheet of film grain feeds every stipple, screen and speckle below.
const N = 512,
  grain = new Float32Array(N * N);
{
  const r = dice(4021);
  for (let i = 0; i < N * N; i++) grain[i] = (r() + r()) / 2;
}
export const speck = (x, y, scale = 1.35) =>
  grain[(((x / scale) | 0) & (N - 1)) + (((y / scale) | 0) & (N - 1)) * N];
const lattice = (x, y) => grain[(x & (N - 1)) + (y & (N - 1)) * N];
export function cloud(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return lerp(
    lerp(lattice(i, j), lattice(i + 1, j), a),
    lerp(lattice(i, j + 1), lattice(i + 1, j + 1), a),
    b
  );
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const plate = document.createElement("canvas");
// Ink laid down pixel by pixel: density(x, y) from 0 to 1 in sheet units.
export function ink(g, color, [x, y, w, h], density, mode = "source-over") {
  const k = g.getTransform().a,
    pw = Math.ceil(w * k),
    ph = Math.ceil(h * k),
    image = new ImageData(pw, ph),
    d = image.data,
    [r, v, b] = rgb(color);
  for (let j = 0, i = 0; j < ph; j++)
    for (let n = 0; n < pw; n++, i += 4) {
      const a = density(x + n / k, y + j / k);
      if (a <= 0) continue;
      d[i] = r;
      d[i + 1] = v;
      d[i + 2] = b;
      d[i + 3] = a >= 1 ? 255 : a * 255;
    }
  plate.width = pw;
  plate.height = ph;
  plate.getContext("2d").putImageData(image, 0, 0);
  g.save();
  g.globalCompositeOperation = mode;
  g.drawImage(plate, x, y, pw / k, ph / k);
  g.restore();
}
const sheet = [0, 0, W, H];
// Emulsion grain, tiled from a small swatch kept per colour and size.
const swatches = new Map();
export function film(g, amount = 0.2, color = "#ffffff", mode = "overlay", size = 1) {
  if (!swatches.has(color)) {
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const image = new ImageData(N, N),
      [r, v, b] = rgb(color);
    for (let i = 0; i < N * N; i++) image.data.set([r, v, b, 255 * step(0.4, 0.95, grain[i])], i * 4);
    c.getContext("2d").putImageData(image, 0, 0);
    swatches.set(color, c);
  }
  g.save();
  g.globalCompositeOperation = mode;
  g.globalAlpha = amount;
  g.fillStyle = g.createPattern(swatches.get(color), "repeat");
  g.scale(size, size);
  g.fillRect(0, 0, W / size, H / size);
  g.restore();
}
// Lithographic crayon: tone becomes grain, never a smooth grey.
export const crayon = (g, color, box, tone, mode) =>
  ink(g, color, box, (x, y) => step(-0.07, 0.07, tone(x, y) - 0.18 - 0.64 * speck(x, y, 1.7)), mode);
export function screen(g, color, box, tone, { pitch = 10, angle = 0.4, mode } = {}) {
  const c = Math.cos(angle) / pitch,
    s = Math.sin(angle) / pitch;
  ink(
    g,
    color,
    box,
    (x, y) => {
      const u = x * c + y * s,
        v = y * c - x * s,
        d = Math.hypot(u - Math.round(u), v - Math.round(v));
      return clamp((Math.sqrt(clamp(tone(x, y))) * 0.76 - d) * pitch * 0.9 + 0.5);
    },
    mode
  );
}

export function flat(g, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
}
export function fade(g, from, to, stops) {
  const grad =
    from.length === 3 ? g.createRadialGradient(...from, ...to) : g.createLinearGradient(...from, ...to);
  for (const [t, c] of stops) grad.addColorStop(t, c);
  return grad;
}
export function glow(g, x, y, r, color, power = 1, squash = 1) {
  g.save();
  g.translate(x, y);
  g.scale(1, squash);
  g.globalAlpha = power;
  g.fillStyle = fade(g, [0, 0, 0], [0, 0, r], [
    [0, color],
    [0.35, color + "70"],
    [0.68, color + "1f"],
    [1, color + "00"],
  ]);
  g.fillRect(-r, -r, 2 * r, 2 * r);
  g.restore();
}
export const shape = (g, color, d, rule = "nonzero") => {
  g.fillStyle = color;
  g.fill(d instanceof Path2D ? d : new Path2D(d), rule);
};
export function line(g, color, width, d, cap = "round") {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = cap;
  g.lineJoin = "round";
  g.stroke(d instanceof Path2D ? d : new Path2D(d));
}

// A stroke whose width swells and tapers like a loaded brush.
export function brush(points, width, n = 14) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))],
    left = [],
    right = [],
    total = (points.length - 1) * n;
  for (let k = 0; k <= total; k++) {
    const i = Math.min(points.length - 2, Math.floor(k / n)),
      t = k / n - i;
    const p = [0, 1].map((a) => {
      const [p0, p1, p2, p3] = [at(i - 1)[a], at(i)[a], at(i + 1)[a], at(i + 2)[a]];
      return [
        p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))),
        0.5 * (p2 - p0 + t * (2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) + 3 * t * (3 * (p1 - p2) + p3 - p0))),
      ];
    });
    const l = Math.hypot(p[0][1], p[1][1]) || 1,
      w = width(k / total) / 2;
    left.push([p[0][0] - (p[1][1] / l) * w, p[1][0] + (p[0][1] / l) * w]);
    right.push([p[0][0] + (p[1][1] / l) * w, p[1][0] - (p[0][1] / l) * w]);
  }
  const path = new Path2D();
  left.concat(right.reverse()).forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}

// System type. `width` squeezes or stretches a line to an exact measure, so
// the layout holds whichever font of the stack is installed.
export function type(g, text, x, y, size, o = {}) {
  const { font = SANS, weight = 400, style = "", align = "left", width, color, track = 0 } = o;
  g.save();
  g.font = `${style} ${weight} ${size}px ${font}`;
  if (color) g.fillStyle = color;
  g.textBaseline = "alphabetic";
  const glyphs = track ? [...text] : [text],
    sizes = glyphs.map((c) => g.measureText(c).width),
    long = sizes.reduce((a, b) => a + b, 0) + track * (glyphs.length - 1),
    k = width ? width / long : 1;
  g.translate(x - (align === "center" ? (long * k) / 2 : align === "right" ? long * k : 0), y);
  g.scale(k, 1);
  let at = 0;
  glyphs.forEach((c, i) => {
    if (o.outline) {
      g.lineWidth = o.outline;
      g.strokeText(c, at, 0);
    } else g.fillText(c, at, 0);
    at += sizes[i] + track;
  });
  g.restore();
  return long * k;
}
export function lines(g, list, x, y, size, lead, o) {
  list.forEach((t, i) => type(g, t, x, y + i * lead, size, o));
}

// Drawn capitals, 100 units tall, for titles that must not depend on a font.
const O = "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0";
const CAPS = {
  A: [80, "M2 100 40 0 78 100M15 70H65"],
  B: [54, "M4 0V100H28A26 26 0 0 0 28 46H4M4 0H25A23 23 0 0 1 25 46"],
  C: [88, "M88 17A50 50 0 1 0 88 83"],
  D: [80, "M4 0V100H28A50 50 0 0 0 28 0Z"],
  E: [44, "M46 0H4V100H46M4 48H38"],
  F: [42, "M46 0H4V100M4 48H38"],
  G: [94, "M88 17A50 50 0 1 0 96 58H56"],
  H: [70, "M4 0V100M66 0V100M4 48H66"],
  I: [8, "M4 0V100"],
  J: [36, "M32 0V74A20 26 0 0 1 0 88"],
  L: [42, "M4 0V100H44"],
  M: [96, "M4 100 14 0 48 78 82 0 92 100"],
  N: [76, "M4 100V0L72 100V0"],
  O: [100, O],
  P: [52, "M4 100V0H26A27 27 0 0 1 26 54H4"],
  Q: [100, O + "M58 66 98 104"],
  R: [56, "M4 100V0H26A26 26 0 0 1 26 52H4M26 52 56 100"],
  S: [50, "M48 14C38-4 6-4 6 24C6 52 50 44 50 74C50 106 10 106 2 82"],
  T: [60, "M0 0H60M30 0V100"],
  U: [66, "M4 0V67A29 33 0 0 0 62 67V0"],
  V: [76, "M2 0 38 100 74 0"],
  " ": [18, ""],
  "'": [10, "M6 0 2 22"],
};
export function capitals(g, text, x, y, size, { width, color = "#000", weight = 12, gap = 20, cap = "butt", join = "miter", caps = CAPS } = {}) {
  const set = [...text].map((c) => caps[c]),
    long = set.reduce((a, [w]) => a + w + gap, -gap),
    k = size / 100,
    s = width ? width / long : k;
  let at = 0;
  g.save();
  g.translate(x, y - size);
  g.strokeStyle = color;
  g.lineWidth = weight * k;
  g.lineCap = cap;
  g.lineJoin = join;
  g.miterLimit = 1.5;
  for (const [w, d] of set) {
    const p = new Path2D();
    p.addPath(new Path2D(d), new DOMMatrix([s, 0, 0, k, at * s, 0]));
    g.stroke(p);
    at += w + gap;
  }
  g.restore();
  return long * s;
}
